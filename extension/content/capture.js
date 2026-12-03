/**
 * MAGICSTORE OBSERVER — capture v3 (extension / standalone)
 * -----------------------------------------------------------------------------
 * Osservazione passiva di tutte le chiamate /D/api/ dell'app MagicStore.
 *
 * Cosa raccoglie
 *  - metodo, path normalizzato, query, status, durata, byte
 *  - "forma" (schema) delle risposte JSON: nomi dei campi e tipi, NON i valori
 *  - chiavi dei payload di richiesta, NON i valori
 *  - link a PDF/etichette presenti nelle risposte (se individuabili)
 *  - flusso corrente impostato con msObserver.mark("...")
 *  - (opzionale) il token di sessione, inoltrato UNA volta al proxy locale che lo
 *    tiene solo in memoria. Non viene mai salvato su disco né loggato.
 *
 * Cosa NON raccoglie
 *  - valori delle risposte, cookie, dati personali
 *  - il token non entra mai nel file delle osservazioni (data/sessions/)
 *
 * Uso in Console (senza estensione):
 *   incolla questo file -> msObserver.mark("ricerca prodotti") -> ... -> msObserver.stop()
 *   msObserver.grabToken()  per un aggancio manuale dal localStorage
 */

(() => {
  if (window.msObserver?.active) return;

  const CONFIG = {
    apiFilter: /\/D\/api\//,
    dedupeWindowMs: 0,
    maxDepth: 5,
    maxKeys: 60,
    maxSchemaBytes: 20000,
    maxParseBytes: 6_000_000,
    log: false,
    captureToken: true,
  };

  let active = true;
  let flow = "non classificato";
  let lastToken = null;
  const dedupe = new Map();
  const stats = { sent: 0, skipped: 0, tokens: 0 };

  const originals = {
    fetch: window.fetch,
    open: XMLHttpRequest.prototype.open,
    send: XMLHttpRequest.prototype.send,
    setRequestHeader: XMLHttpRequest.prototype.setRequestHeader,
  };

  /* ------------------------------------------------------- aggancio token */

  function headersToObject(headers) {
    const out = {};
    if (!headers) return out;
    try {
      if (typeof headers.forEach === "function" && typeof headers.get === "function") {
        headers.forEach((value, key) => {
          out[String(key).toLowerCase()] = value;
        });
      } else if (Array.isArray(headers)) {
        for (const [key, value] of headers) out[String(key).toLowerCase()] = value;
      } else {
        for (const [key, value] of Object.entries(headers)) out[String(key).toLowerCase()] = value;
      }
    } catch {
      // formato non riconosciuto
    }
    return out;
  }

  function offerToken(headers) {
    if (!CONFIG.captureToken || !headers) return;
    const raw = headers.authorization;
    if (!raw) return;

    const token = String(raw).replace(/^bearer\s+/i, "").trim();
    if (token.length < 20 || token.length > 4096 || token === lastToken) return;

    lastToken = token;
    stats.tokens += 1;
    console.log("%c[observer] Token di sessione rilevato e inviato al proxy locale", "color:#0b6b47;font-weight:bold;");

    window.postMessage(
      {
        source: "ms-observer",
        kind: "token",
        token,
        env: headers["msj-env"],
        tenantId: headers["msj-tenant-id"],
      },
      "*"
    );

    if (CONFIG.log) console.log("[observer] token di sessione agganciato");
  }

  /** Fallback manuale: cerca un JWT o authid negli storage della pagina. */
  function grabToken() {
    const patterns = [
      /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/,
      /authid:[A-Za-z0-9_=,\-]+/
    ];
    for (const store of [window.localStorage, window.sessionStorage]) {
      try {
        for (let index = 0; index < store.length; index += 1) {
          const key = store.key(index);
          if (!key) continue;
          const value = store.getItem(key) || "";
          for (const pattern of patterns) {
            const match = value.match(pattern);
            if (match) {
              offerToken({ authorization: `Bearer ${match[0]}` });
              console.log(`[observer] token trovato nello storage (chiave: ${key})`);
              return true;
            }
          }
        }
      } catch {
        // storage non accessibile
      }
    }
    console.warn("[observer] nessun token nello storage. Muovi un'azione in MagicStore per agganciarlo dagli header.");
    return false;
  }

  /* ----------------------------------------------------------------- utils */

  function normalizePath(url) {
    let pathname;
    try {
      pathname = new URL(url, location.origin).pathname;
    } catch {
      pathname = String(url).split("?")[0];
    }
    return pathname
      .replace(/\/\d+(?=\/|$)/g, "/{id}")
      .replace(
        /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi,
        "/{uuid}"
      );
  }

  function parseQuery(url) {
    try {
      const params = new URL(url, location.origin).searchParams;
      if (![...params.keys()].length) return undefined;
      const out = {};
      for (const [key, value] of params) out[key] = value.slice(0, 200);
      return out;
    } catch {
      return undefined;
    }
  }

  function shape(value, depth = 0) {
    if (depth > CONFIG.maxDepth) return "…";
    if (value === null) return "null";
    if (Array.isArray(value)) {
      return value.length ? [shape(value[0], depth + 1)] : ["empty"];
    }
    if (typeof value === "object") {
      const out = {};
      const keys = Object.keys(value).slice(0, CONFIG.maxKeys);
      for (const key of keys) out[key] = shape(value[key], depth + 1);
      if (Object.keys(value).length > CONFIG.maxKeys) out["…"] = "+altri";
      return out;
    }
    if (typeof value === "string") {
      if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return "date";
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return "uuid";
      if (/^\d+$/.test(value)) return "string:number";
      return "string";
    }
    return typeof value;
  }

  function extractDocs(value, out = [], depth = 0, budget = { n: 400 }) {
    if (depth > 6 || budget.n <= 0 || out.length >= 5) return out;
    budget.n -= 1;
    if (typeof value === "string") {
      if (/^https?:\/\/.+/i.test(value) && /\.pdf(\?|$)/i.test(value) && !out.some((d) => d.url === value)) {
        out.push({ url: value.slice(0, 500), type: "pdf" });
      }
      return out;
    }
    if (Array.isArray(value)) {
      for (const item of value.slice(0, 20)) extractDocs(item, out, depth + 1, budget);
      return out;
    }
    if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value).slice(0, 60)) {
        if (/url|link|href|download|document|label/i.test(key)) extractDocs(item, out, depth + 1, budget);
        else if (typeof item === "object") extractDocs(item, out, depth + 1, budget);
      }
    }
    return out;
  }

  function contentTypeIsJson(type) {
    return /json|\+json/i.test(type);
  }

  function analyze(text, contentType, maxBytes) {
    if (!text || text.length > maxBytes) return { schema: undefined, docs: undefined };
    if (!contentTypeIsJson(contentType)) return { schema: undefined, docs: undefined };
    try {
      const parsed = JSON.parse(text);
      const schema = shape(parsed);
      const encoded = JSON.stringify(schema);
      return {
        schema: encoded.length > CONFIG.maxSchemaBytes
          ? { _truncated: true, preview: encoded.slice(0, CONFIG.maxSchemaBytes) }
          : schema,
        docs: extractDocs(parsed),
      };
    } catch {
      return { schema: undefined, docs: undefined };
    }
  }

  function analyseRequestBody(body) {
    if (typeof body !== "string" || !body.trim()) return undefined;
    try {
      const parsed = JSON.parse(body);
      if (Array.isArray(parsed)) return ["[array]"];
      if (parsed && typeof parsed === "object") return Object.keys(parsed).slice(0, CONFIG.maxKeys);
      return ["[primitive]"];
    } catch {
      return undefined;
    }
  }

  function byteLength(value) {
    if (value == null) return 0;
    try {
      return new Blob([typeof value === "string" ? value : JSON.stringify(value)]).size;
    } catch {
      return 0;
    }
  }

  function shouldSkip(method, url, query) {
    if (method !== "GET") return false;
    const key = `${normalizePath(url)}?${JSON.stringify(query ?? {})}`;
    const last = dedupe.get(key) ?? 0;
    const now = Date.now();
    if (now - last < CONFIG.dedupeWindowMs) {
      stats.skipped += 1;
      return true;
    }
    dedupe.set(key, now);
    if (dedupe.size > 500) dedupe.clear();
    return false;
  }

  function emit(event) {
    if (!active) return;
    const payload = {
      ...event,
      ts: new Date().toISOString(),
      flow,
      page: location.pathname,
    };
    stats.sent += 1;
    if (CONFIG.log) console.log("[observer]", event.method, event.path, event.status, `${event.ms}ms`);
    try {
      window.postMessage({ source: "ms-observer", kind: "event", event: payload }, "*");
    } catch {
      // nulla da fare
    }
  }

  /* ------------------------------------------------------------------ fetch */

  window.fetch = async function (input, init) {
    const url = typeof input === "string" ? input : input?.url ?? "";
    const method = (init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();

    if (!CONFIG.apiFilter.test(url)) return originals.fetch.apply(this, arguments);

    try {
      const requestHeaders = {
        ...headersToObject(typeof input === "object" && input ? input.headers : undefined),
        ...headersToObject(init?.headers),
      };
      offerToken(requestHeaders);
    } catch {
      // headers non leggibili: si prosegue comunque
    }

    let body = init?.body ?? null;
    if (body == null && typeof input === "object" && input instanceof Request) {
      try { body = await input.clone().text(); } catch { body = null; }
    }
    const query = parseQuery(url);
    const started = performance.now();

    try {
      const response = await originals.fetch.apply(this, arguments);
      const ms = Math.round(performance.now() - started);

      let resBytes = 0;
      let schema;
      let docs;

      try {
        const type = response.headers.get("content-type") || "";
        const clone = response.clone();
        if (contentTypeIsJson(type) || /text|xml/.test(type)) {
          const text = await clone.text();
          resBytes = byteLength(text);
          ({ schema, docs } = analyze(text, type, CONFIG.maxParseBytes));
        } else if (type.includes("pdf")) {
          const blob = await clone.blob();
          resBytes = blob.size;
          docs = [{ url: `${location.origin}${normalizePath(url)}`, type: "pdf", size: blob.size }];
        } else {
          const blob = await clone.blob();
          resBytes = blob.size;
        }
      } catch {
        resBytes = Number(response.headers.get("content-length")) || 0;
      }

      if (!shouldSkip(method, url, query)) {
        emit({
          transport: "fetch",
          method,
          path: normalizePath(url),
          query,
          status: response.status,
          ok: response.ok,
          ms,
          reqBytes: byteLength(typeof body === "string" ? body : null),
          resBytes,
          requestKeys: analyseRequestBody(body),
          schema,
          docs,
        });
      }

      return response;
    } catch (error) {
      emit({
        transport: "fetch",
        method,
        path: normalizePath(url),
        query,
        status: 0,
        ok: false,
        ms: Math.round(performance.now() - started),
        error: String(error).slice(0, 200),
      });
      throw error;
    }
  };

  /* -------------------------------------------------------------------- XHR */

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ms = { method: String(method).toUpperCase(), url: String(url) };
    return originals.open.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      const key = String(name).toLowerCase();
      if (this.__ms && (key === "authorization" || key === "msj-env" || key === "msj-tenant-id")) {
        this.__ms.headers = { ...(this.__ms.headers || {}), [key]: String(value) };
      }
    } catch {
      // nessun impatto sulla richiesta
    }
    return originals.setRequestHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const info = this.__ms;
    if (!info || !CONFIG.apiFilter.test(info.url)) return originals.send.call(this, body);

    try {
      if (info.headers) offerToken(info.headers);
    } catch {
      // nessun impatto sulla richiesta
    }

    const started = performance.now();
    const query = parseQuery(info.url);

    this.addEventListener(
      "loadend",
      () => {
        let resBytes = 0;
        let schema;
        let docs;

        try {
          if (this.responseType === "json") {
            resBytes = byteLength(this.response);
            if (this.response) {
              const encoded = JSON.stringify(shape(this.response));
              schema = encoded.length > CONFIG.maxSchemaBytes
                ? { _truncated: true, preview: encoded.slice(0, CONFIG.maxSchemaBytes) }
                : shape(this.response);
              docs = extractDocs(this.response);
            }
          } else if (!this.responseType || this.responseType === "text") {
            const text = this.responseText || "";
            resBytes = byteLength(text);
            const type = this.getResponseHeader("content-type") || "";
            ({ schema, docs } = analyze(text, type, CONFIG.maxParseBytes));
          } else {
            docs = this.response instanceof Blob
              ? [{ url: `${location.origin}${normalizePath(info.url)}`, type: this.response.type }]
              : undefined;
          }
        } catch {
          resBytes = Number(this.getResponseHeader("content-length")) || 0;
        }

        if (!shouldSkip(info.method, info.url, query)) {
          emit({
            transport: "XHR",
            method: info.method,
            path: normalizePath(info.url),
            query,
            status: this.status,
            ok: this.status >= 200 && this.status < 300,
            ms: Math.round(performance.now() - started),
            reqBytes: byteLength(typeof body === "string" ? body : null),
            resBytes,
            requestKeys: analyseRequestBody(body),
            schema,
            docs,
          });
        }
      },
      { once: true }
    );

    return originals.send.call(this, body);
  };

  /* -------------------------------------------------------------------- API */

  function mark(name) {
    flow = String(name || "non classificato").slice(0, 80);
    console.log(`%c[observer] flusso: ${flow}`, "color:#0f766e;font-weight:700");
    return flow;
  }

  function stop() {
    active = false;
    window.fetch = originals.fetch;
    XMLHttpRequest.prototype.open = originals.open;
    XMLHttpRequest.prototype.send = originals.send;
    XMLHttpRequest.prototype.setRequestHeader = originals.setRequestHeader;
    console.log(
      `[observer] fermato. Eventi inviati: ${stats.sent}, duplicati ignorati: ${stats.skipped}, token agganciati: ${stats.tokens}`
    );
  }

  function status() {
    return { active, flow, ...stats };
  }

  window.msObserver = {
    get active() {
      return active;
    },
    get flow() {
      return flow;
    },
    mark,
    stop,
    status,
    grabToken,
    setConfig(partial) {
      Object.assign(CONFIG, partial ?? {});
      return CONFIG;
    },
  };

  if (CONFIG.log) console.log("[observer] attivo");
})();
