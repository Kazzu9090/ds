/*
 * MAGICSTORE CAPTURE v2
 * -----------------------------------------------------------------------------
 * Cattura le chiamate API di MagicStore (fetch + XHR) direttamente dalla Console
 * di Chrome DevTools, le aggrega per endpoint e le esporta in JSON / CSV / MD.
 *
 * Novità rispetto alla v1:
 *  - normalizzazione del path (/sale/1234 -> /sale/{id}) per aggregare gli endpoint
 *  - statistiche per endpoint: chiamate, status, durata min/media/max, byte
 *  - deduplicazione delle richieste GET identiche ravvicinate
 *  - dimensione reale di richiesta e risposta
 *  - export JSON, CSV e tabella Markdown pronta per la documentazione
 *  - diff tra due sessioni di cattura (endpoint nuovi/scomparsi)
 *  - non legge né salva header Authorization/Cookie: non li intercetta proprio
 *
 * USO
 *   1. Apri https://app.magicstore.cloud/D/app/ e premi F12 -> Console
 *   2. Incolla tutto questo file e premi Invio
 *   3. Naviga nelle sezioni da analizzare (una operazione alla volta)
 *   4. Alla fine:  magicCapture2.stop()
 *
 * COMANDI
 *   magicCapture2.report()          report completo (oggetto)
 *   magicCapture2.table()           tabella aggregata in console
 *   magicCapture2.endpoints()       elenco endpoint aggregati
 *   magicCapture2.exportJSON()      scarica magicstore-capture.json
 *   magicCapture2.exportCSV()       scarica magicstore-endpoints.csv
 *   magicCapture2.exportMarkdown()  scarica magicstore-endpoints.md
 *   magicCapture2.diff(altroReport) confronta due sessioni
 *   magicCapture2.reset()           azzera i dati mantenendo l'hook attivo
 *   magicCapture2.stop()            stacca gli hook e scarica i report
 *   magicCapture2.setConfig({...})  cambia la configurazione a caldo
 */

(() => {
  if (window.magicCapture2?.active) {
    console.warn("[MAGIC CAPTURE 2] Monitoraggio già attivo. Usa magicCapture2.reset() per ripartire.");
    return;
  }

  const DEFAULTS = {
    apiFilter: /\/D\/api\//,
    maxBodyChars: 20000,        // tronca i body troppo grandi (0 = nessun limite)
    captureResponses: true,     // false = solo metadati, report molto più leggero
    dedupeWindowMs: 400,        // ignora GET identiche entro questa finestra
    logEachRequest: true,
  };

  const SENSITIVE_KEY = /authorization|cookie|token|password|secret|signature|api[-_]?key|session/i;

  const capture = {
    active: true,
    startedAt: new Date().toISOString(),
    raw: [],
    dedupe: new Map(),
    config: { ...DEFAULTS },
    originals: {
      fetch: window.fetch,
      open: XMLHttpRequest.prototype.open,
      send: XMLHttpRequest.prototype.send,
      headers: XMLHttpRequest.prototype.setRequestHeader,
    },
  };

  /* ------------------------------------------------------------------ utils */

  function redact(value, depth = 0) {
    if (depth > 12) return "[DEPTH LIMIT]";
    if (value == null) return value;
    if (typeof value === "string") {
      return value
        .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]")
        .replace(
          /(authorization|cookie|token|password|secret|api[-_]?key)(["']?\s*[:=]\s*["']?)[^"',\s}]+/gi,
          "$1$2[REDACTED]"
        );
    }
    if (typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));

    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[REDACTED]" : redact(val, depth + 1);
    }
    return out;
  }

  function parseBody(body) {
    if (body == null) return null;
    if (typeof body === "string") {
      const text = body.slice(0, capture.config.maxBodyChars);
      try {
        return { kind: "json", value: redact(JSON.parse(text)) };
      } catch {
        return { kind: "text", value: redact(text) };
      }
    }
    if (body instanceof FormData) {
      return {
        kind: "formdata",
        value: [...body.entries()].map(([key, value]) =>
          value instanceof File
            ? { key, file: { name: value.name, type: value.type, size: value.size } }
            : { key, value: SENSITIVE_KEY.test(key) ? "[REDACTED]" : redact(String(value)) }
        ),
      };
    }
    if (body instanceof Blob) return { kind: "blob", value: { type: body.type, size: body.size } };
    if (body instanceof URLSearchParams) return { kind: "urlencoded", value: redact(body.toString()) };
    if (body instanceof ArrayBuffer) return { kind: "binary", value: { bytes: body.byteLength } };
    return { kind: typeof body, value: null };
  }

  function normalizePath(url) {
    let pathname;
    try {
      pathname = new URL(url, location.origin).pathname;
    } catch {
      pathname = String(url).split("?")[0];
    }
    return pathname
      .replace(/\/\d+(?=\/|$)/g, "/{id}")
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, "/{uuid}")
      .replace(/\/+$/, "/");
  }

  function parseQuery(url) {
    try {
      const u = new URL(url, location.origin);
      const out = {};
      for (const [k, v] of u.searchParams.entries()) {
        out[k] = SENSITIVE_KEY.test(k) ? "[REDACTED]" : v;
      }
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  }

  function sizeOf(value) {
    if (value == null) return 0;
    try {
      return new Blob([typeof value === "string" ? value : JSON.stringify(value)]).size;
    } catch {
      return 0;
    }
  }

  function isApi(url) {
    return capture.config.apiFilter.test(url);
  }

  function truncate(value) {
    if (!capture.config.maxBodyChars || value == null) return value;
    const asString = typeof value === "string" ? value : JSON.stringify(value);
    if (asString.length <= capture.config.maxBodyChars) return value;
    return { _truncated: true, preview: asString.slice(0, capture.config.maxBodyChars) };
  }

  /* ----------------------------------------------------------------- record */

  function record(entry) {
    const path = normalizePath(entry.url);

    // dedupe: stessa GET, stessa query, entro la finestra temporale
    if (entry.method === "GET") {
      const key = `${path}?${JSON.stringify(entry.query || {})}`;
      const last = capture.dedupe.get(key) ?? 0;
      if (Date.now() - last < capture.config.dedupeWindowMs) return;
      capture.dedupe.set(key, Date.now());
    }

    capture.raw.push({
      timestamp: new Date().toISOString(),
      path,
      ...entry,
      requestBody: truncate(entry.requestBody),
      responseBody: capture.config.captureResponses ? truncate(entry.responseBody) : undefined,
    });

    if (capture.config.logEachRequest) {
      const flag = entry.error ? "ERR" : (entry.status ?? "");
      console.log(`[MC2] ${entry.method} ${path} ${flag} ${entry.durationMs}ms ${entry.responseBytes}B`);
    }
  }

  /* ------------------------------------------------------------------ fetch */

  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input?.url ?? "";
    const method = (init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();

    if (!isApi(url)) return capture.originals.fetch.apply(this, arguments);

    const body = init?.body ?? null;
    const start = performance.now();

    try {
      const response = await capture.originals.fetch.apply(this, arguments);
      const durationMs = Math.round(performance.now() - start);

      let responseBody;
      let responseBytes = 0;
      const contentType = response.headers.get("content-type") || "";

      try {
        const clone = response.clone();
        if (contentType.includes("json")) {
          const text = await clone.text();
          responseBytes = sizeOf(text);
          try {
            responseBody = JSON.parse(text);
          } catch {
            responseBody = text.slice(0, capture.config.maxBodyChars);
          }
        } else if (/text|xml|javascript/.test(contentType)) {
          const text = await clone.text();
          responseBytes = sizeOf(text);
          responseBody = text.slice(0, capture.config.maxBodyChars);
        } else {
          const blob = await clone.blob();
          responseBytes = blob.size;
          responseBody = { _binary: true, type: blob.type, size: blob.size };
        }
      } catch {
        responseBytes = Number(response.headers.get("content-length")) || 0;
      }

      record({
        transport: "fetch",
        method,
        url,
        query: parseQuery(url),
        status: response.status,
        ok: response.ok,
        durationMs,
        requestBytes: sizeOf(typeof body === "string" ? body : null),
        responseBytes,
        requestBody: parseBody(body),
        responseBody: redact(responseBody),
        contentLengthHeader: response.headers.get("content-length"),
      });

      return response;
    } catch (error) {
      record({
        transport: "fetch",
        method,
        url,
        query: parseQuery(url),
        durationMs: Math.round(performance.now() - start),
        error: String(error),
        requestBody: parseBody(body),
      });
      throw error;
    }
  };

  /* -------------------------------------------------------------------- XHR */

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__mc2 = { method: String(method).toUpperCase(), url: String(url), headers: {} };
    return capture.originals.open.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (this.__mc2 && !SENSITIVE_KEY.test(name)) this.__mc2.headers[name] = value;
    return capture.originals.headers.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const info = this.__mc2;
    if (!info || !isApi(info.url)) return capture.originals.send.call(this, body);

    const start = performance.now();
    const requestBody = parseBody(body);

    this.addEventListener(
      "loadend",
      () => {
        let responseBody;
        let responseBytes = 0;

        try {
          if (this.responseType === "json") {
            responseBody = this.response;
            responseBytes = sizeOf(responseBody);
          } else if (!this.responseType || this.responseType === "text") {
            const text = this.responseText || "";
            responseBytes = sizeOf(text);
            const type = this.getResponseHeader("content-type") || "";
            if (type.includes("json")) {
              try {
                responseBody = JSON.parse(text);
              } catch {
                responseBody = text.slice(0, capture.config.maxBodyChars);
              }
            } else {
              responseBody = text.slice(0, capture.config.maxBodyChars);
            }
          } else {
            responseBody = { _binary: true, type: this.responseType };
          }
        } catch {
          responseBytes = Number(this.getResponseHeader("content-length")) || 0;
        }

        record({
          transport: "XHR",
          method: info.method,
          url: info.url,
          query: parseQuery(info.url),
          status: this.status,
          ok: this.status >= 200 && this.status < 300,
          durationMs: Math.round(performance.now() - start),
          requestBytes: sizeOf(typeof body === "string" ? body : null),
          responseBytes,
          requestBody,
          responseBody: redact(responseBody),
          contentLengthHeader: this.getResponseHeader("content-length"),
        });
      },
      { once: true }
    );

    return capture.originals.send.call(this, body);
  };

  /* ------------------------------------------------------------- aggregato */

  function aggregate(entries = capture.raw) {
    const groups = new Map();

    for (const entry of entries) {
      const key = `${entry.method} ${entry.path}`;
      let g = groups.get(key);
      if (!g) {
        g = {
          method: entry.method,
          path: entry.path,
          calls: 0,
          ok: 0,
          errors: 0,
          statuses: new Set(),
          durations: [],
          requestBytes: 0,
          responseBytes: 0,
          lastSeen: entry.timestamp,
        };
        groups.set(key, g);
      }
      g.calls += 1;
      if (entry.ok) g.ok += 1;
      if (entry.error || (entry.status && entry.status >= 400)) g.errors += 1;
      if (entry.status) g.statuses.add(entry.status);
      if (typeof entry.durationMs === "number") g.durations.push(entry.durationMs);
      g.requestBytes += entry.requestBytes || 0;
      g.responseBytes += entry.responseBytes || 0;
      g.lastSeen = entry.timestamp;
    }

    return [...groups.values()]
      .map((g) => ({
        method: g.method,
        path: g.path,
        calls: g.calls,
        ok: g.ok,
        errors: g.errors,
        statuses: [...g.statuses].join(","),
        avgMs: g.durations.length ? Math.round(g.durations.reduce((a, b) => a + b, 0) / g.durations.length) : null,
        minMs: g.durations.length ? Math.min(...g.durations) : null,
        maxMs: g.durations.length ? Math.max(...g.durations) : null,
        responseKB: Math.round(g.responseBytes / 102.4) / 10,
        lastSeen: g.lastSeen,
      }))
      .sort((a, b) => b.responseKB - a.responseKB || b.calls - a.calls);
  }

  /* ---------------------------------------------------------------- export */

  function download(filename, content, type) {
    const blob = new Blob([content], { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function report() {
    return {
      tool: "magicstore-capture v2",
      startedAt: capture.startedAt,
      finishedAt: new Date().toISOString(),
      totalRequests: capture.raw.length,
      uniqueEndpoints: aggregate().length,
      config: { ...capture.config, apiFilter: String(capture.config.apiFilter) },
      endpoints: aggregate(),
      requests: capture.raw,
    };
  }

  function table() {
    console.table(aggregate());
    console.log(
      `[MC2] ${capture.raw.length} richieste, ${aggregate().length} endpoint distinti. ` +
        `Export: magicCapture2.exportJSON() / exportCSV() / exportMarkdown()`
    );
    return aggregate();
  }

  function exportJSON() {
    const data = report();
    download("magicstore-capture.json", JSON.stringify(data, null, 2), "application/json");
    return data;
  }

  function toCSV(rows) {
    const cols = ["method", "path", "calls", "ok", "errors", "statuses", "avgMs", "minMs", "maxMs", "responseKB"];
    const escape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    return [cols.join(","), ...rows.map((r) => cols.map((c) => escape(r[c])).join(","))].join("\r\n");
  }

  function exportCSV() {
    const rows = aggregate();
    download("magicstore-endpoints.csv", toCSV(rows), "text/csv;charset=utf-8");
    return rows;
  }

  function exportMarkdown() {
    const rows = aggregate();
    const lines = [
      "| Metodo | Endpoint | Chiamate | Status | Media ms | Min ms | Max ms | Risposta KB |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |",
      ...rows.map(
        (r) =>
          `| ${r.method} | \`${r.path}\` | ${r.calls} | ${r.statuses} | ${r.avgMs ?? "-"} | ${r.minMs ?? "-"} | ${r.maxMs ?? "-"} | ${r.responseKB} |`
      ),
    ];
    const md = lines.join("\n");
    download("magicstore-endpoints.md", md, "text/markdown;charset=utf-8");
    console.log(md);
    return md;
  }

  function diff(otherReport) {
    const before = new Map((otherReport?.endpoints ?? []).map((e) => [`${e.method} ${e.path}`, e]));
    const after = new Map(aggregate().map((e) => [`${e.method} ${e.path}`, e]));
    const added = [...after.keys()].filter((k) => !before.has(k));
    const removed = [...before.keys()].filter((k) => !after.has(k));
    const changed = [...after.keys()]
      .filter((k) => before.has(k))
      .map((k) => ({ key: k, before: before.get(k), after: after.get(k) }))
      .filter((c) => c.after.calls !== c.before.calls || c.after.avgMs !== c.before.avgMs);

    console.table({
      nuoviEndpoint: added.length,
      endpointScomparsi: removed.length,
      endpointVariati: changed.length,
    });
    if (added.length) console.log("[MC2] Nuovi endpoint:", added);
    if (removed.length) console.log("[MC2] Endpoint scomparsi:", removed);
    return { added, removed, changed };
  }

  function reset() {
    capture.raw = [];
    capture.dedupe.clear();
    capture.startedAt = new Date().toISOString();
    console.log("[MC2] Dati azzerati, hook ancora attivi.");
  }

  function setConfig(partial) {
    Object.assign(capture.config, partial ?? {});
    console.log("[MC2] Configurazione aggiornata:", capture.config);
    return capture.config;
  }

  function stop({ download: shouldDownload = true } = {}) {
    capture.active = false;
    window.fetch = capture.originals.fetch;
    XMLHttpRequest.prototype.open = capture.originals.open;
    XMLHttpRequest.prototype.send = capture.originals.send;
    XMLHttpRequest.prototype.setRequestHeader = capture.originals.headers;

    const rows = table();
    if (shouldDownload) {
      exportJSON();
      exportCSV();
      exportMarkdown();
    }

    console.log(
      "%c[MC2] Monitoraggio terminato: " + capture.raw.length + " richieste, " + rows.length + " endpoint.",
      "font-weight:bold;color:#4ade80"
    );
    return report();
  }

  window.magicCapture2 = {
    get active() {
      return capture.active;
    },
    config: capture.config,
    report,
    table,
    endpoints: aggregate,
    exportJSON,
    exportCSV,
    exportMarkdown,
    diff,
    reset,
    setConfig,
    stop,
  };

  console.log(
    "%c[MAGICSTORE CAPTURE v2] ATTIVO",
    "font-weight:bold;color:#4ade80;font-size:14px"
  );
  console.log("Naviga in una sola sezione alla volta. Al termine esegui: magicCapture2.stop()");
  console.log("Export manuale: magicCapture2.exportJSON() | exportCSV() | exportMarkdown()");
})();
