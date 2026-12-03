/*
 * MAGICSTORE CAPTURE v5 — diagnosi + cattura + autoverifica hook
 * -----------------------------------------------------------------------------
 * Sostituisce magicstore-capture-v4.js.
 *
 * Perché serve la v5:
 *  - se l'app ha già salvato un riferimento a `fetch` prima dell'incollaggio,
 *    l'hook su `window.fetch` non intercetta nulla: serve l'estensione a
 *    document_start (content_script con run_at: document_start).
 *  - msCap.verify() fa due richieste vere e read-only (GET /D/api/enum/locales
 *    via XHR, GET /D/api/enum/weekdays via fetch) e ti dice se gli hook le
 *    catturano. Se XHR va e fetch no ? l'app ha tenuto fetch salvato prima
 *    dell'incollaggio.
 *
 * Cosa fa questa versione:
 *  - DIAGNOSI: legge performance.getEntriesByType('resource') e confronta ciò
 *    che il browser ha chiamato con ciò che gli hook hanno visto.
 *  - Aggancia fetch e XHR senza rallentare le risposte.
 *  - Gestisce Request, FormData, Blob, URLSearchParams, ArrayBuffer.
 *  - Salva gli eventi in localStorage mentre lavori: un refresh non cancella
 *    la cattura. Al re-incolla gli eventi precedenti vengono ripresi.
 *  - Produce i contratti pronti per data/endpoints.json.
 *  - Autoverifica hook con msCap.verify().
 *
 * USO
 *   1. Apri https://app.magicstore.cloud/D/app/ e premi F12 -> Console.
 *   2. Controlla in alto il selettore di contesto: deve essere "top".
 *   3. Incolla tutto questo file, Invio.
 *   4. Leggi il report di diagnosi che stampa subito.
 *   5. Esegui msCap.verify() per testare che gli hook catturino davvero.
 *   6. Lavora su UNA operazione, poi: msCap.table()
 *   7. Al termine: msCap.export()  (JSON con payload e risposte)
 *
 * COMANDI
 *   msCap.env()          diagnosi: contesto, framework, trasporti, host API
 *   msCap.missed()       chiamate viste dalla rete ma NON dagli hook
 *   msCap.verify()       autoverifica hook (XHR + fetch read-only)
 *   msCap.table()        tabella aggregata per endpoint
 *   msCap.contracts()    array pronto per data/endpoints.json
 *   msCap.export()       scarica magicstore-capture-v5.json
 *   msCap.md()           tabella Markdown da incollare nella documentazione
 *   msCap.mark("...")    etichetta il flusso corrente
 *   msCap.reset()        azzera memoria e localStorage
 *   msCap.stop()         stacca gli hook e scarica il report
 *
 * Non legge né salva header Authorization/Cookie: non li intercetta proprio.
 */

(() => {
  if (window.msCap?.active) {
    console.warn("[MSCAP] già attivo. Usa msCap.reset() per ripartire o msCap.export() per esportare.");
    return;
  }

  const CFG = {
    apiFilter: /\/D\/api(\/|\?|$)/,
    captureBodies: true,
    maxBodyChars: 20000,
    persist: true,
    maxStored: 400,
    maxStoreChars: 4_500_000,
    log: true,
    dedupeWindowMs: 0,
  };

  const STORE_KEY = "mscap:v5:store";
  const SENSITIVE = /authorization|cookie|token|password|secret|signature|api[-_]?key|session/i;

  const state = {
    active: true,
    startedAt: new Date().toISOString(),
    events: [],
    flow: "non classificato",
    dedupe: new Map(),
    hookedPaths: new Map(),
    attachedAtMs: performance.now(),
    stats: { hooked: 0, persisted: 0, missed: 0 },
    originals: {
      fetch: window.fetch,
      open: XMLHttpRequest.prototype.open,
      send: XMLHttpRequest.prototype.send,
      setRequestHeader: XMLHttpRequest.prototype.setRequestHeader,
    },
  };

  const now = () => performance.now();
  const clock = () => new Date().toISOString();
  const round = (n) => Math.round(n);

  function bytes(value) {
    if (value == null) return 0;
    try {
      if (typeof value === "string") return new Blob([value]).size;
      if (value instanceof Blob) return value.size;
      return new Blob([JSON.stringify(value)]).size;
    } catch {
      return 0;
    }
  }

  function clip(value, max = CFG.maxBodyChars) {
    if (value == null) return value;
    const text = typeof value === "string" ? value : JSON.stringify(value);
    if (text.length <= max) return value;
    return { _truncated: true, chars: text.length, preview: text.slice(0, max) };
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
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, "/{uuid}");
  }

  function parseQuery(url) {
    try {
      const params = new URL(url, location.origin).searchParams;
      const out = {};
      let any = false;
      for (const [key, value] of params) {
        out[key] = SENSITIVE.test(key) ? "[REDACTED]" : value.slice(0, 300);
        any = true;
      }
      return any ? out : undefined;
    } catch {
      return undefined;
    }
  }


  function redact(value, depth = 0) {
    if (depth > 10) return "[DEPTH]";
    if (value == null) return value;
    if (typeof value === "string") {
      return value
        .replace(/(bearer\s+)[A-Za-z0-9._~+/=-]+/gi, "$1[REDACTED]")
        .replace(/((?:authorization|cookie|token|password|secret|api[-_]?key)["']?\s*[:=]\s*["']?)[^"',\s}]+/gi, "$1[REDACTED]");
    }
    if (typeof value !== "object") return value;
    if (Array.isArray(value)) return value.slice(0, 200).map((item) => redact(item, depth + 1));
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      out[key] = SENSITIVE.test(key) ? "[REDACTED]" : redact(val, depth + 1);
    }
    return out;
  }

  function parseBody(body) {
    if (body == null) return null;
    if (typeof body === "string") {
      const text = body.slice(0, CFG.maxBodyChars);
      try {
        return { kind: "json", value: redact(JSON.parse(text)) };
      } catch {
        return { kind: "text", value: redact(text) };
      }
    }
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      return {
        kind: "formdata",
        value: [...body.entries()].map(([key, value]) =>
          typeof File !== "undefined" && value instanceof File
            ? { key, file: { name: value.name, type: value.type, size: value.size } }
            : { key, value: SENSITIVE.test(key) ? "[REDACTED]" : String(value).slice(0, 500) }
        ),
      };
    }
    if (typeof Blob !== "undefined" && body instanceof Blob) {
      return { kind: "blob", value: { type: body.type, size: body.size } };
    }
    if (typeof URLSearchParams !== "undefined" && body instanceof URLSearchParams) {
      return { kind: "urlencoded", value: redact(body.toString()) };
    }
    if (body instanceof ArrayBuffer) return { kind: "binary", value: { bytes: body.byteLength } };
    return { kind: typeof body, value: null };
  }

  async function requestBodyOf(input, init) {
    try {
      if (init && "body" in init && init.body != null) return parseBody(init.body);
      if (typeof Request !== "undefined" && input instanceof Request) {
        const text = await input.clone().text();
        return text ? parseBody(text) : null;
      }
    } catch {
      // body non leggibile (stream già consumato): pazienza
    }
    return null;
  }

  function shape(value, depth = 0) {
    if (depth > 6) return "…";
    if (value === null) return "null";
    if (Array.isArray(value)) return value.length ? [shape(value[0], depth + 1)] : ["empty"];
    if (typeof value === "object") {
      const out = {};
      let keys = Object.keys(value);
      const truncated = keys.length > 60;
      keys = keys.slice(0, 60);
      for (const key of keys) out[key] = shape(value[key], depth + 1);
      if (truncated) out["…"] = "+altri";
      return out;
    }
    if (typeof value === "string") {
      if (/^\d{4}-\d{2}-\d{2}T/.test(value)) return "date";
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return "uuid";
      if (/^-?\d+$/.test(value)) return "string:number";
      return "string";
    }
    return typeof value;
  }

  function jsonBody(text, contentType) {
    if (!text) return undefined;
    if (contentType && !/json|\+json/i.test(contentType)) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }


  let persistTimer = null;

  function storedEvents() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.events) ? parsed.events : [];
    } catch {
      return [];
    }
  }

  function flushStore() {
    if (!CFG.persist) return;
    persistTimer = null;
    try {
      const slim = state.events.slice(-CFG.maxStored).map((event) => ({
        ...event,
        resBody: undefined,
        reqBody: event.reqBody ? clip(event.reqBody, 1200) : undefined,
      }));
      let payload = JSON.stringify({ v: 5, savedAt: clock(), events: slim });
      while (payload.length > CFG.maxStoreChars && slim.length > 20) {
        slim.splice(0, Math.ceil(slim.length / 4));
        payload = JSON.stringify({ v: 5, savedAt: clock(), events: slim });
      }
      localStorage.setItem(STORE_KEY, payload);
      state.stats.persisted = slim.length;
    } catch {
      // quota piena o storage bloccato: la cattura in memoria continua
    }
  }

  function scheduleStore() {
    if (!CFG.persist || persistTimer) return;
    persistTimer = setTimeout(flushStore, 800);
  }

  function restore() {
    const previous = storedEvents();
    if (!previous.length) return 0;
    const known = new Set(state.events.map((event) => event.id));
    for (const event of previous) {
      if (!known.has(event.id)) state.events.push(event);
    }
    return previous.length;
  }

  function record(event) {
    event.id = event.id || (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
    event.ts = event.ts || clock();
    event.flow = event.flow || state.flow;
    event.page = location.pathname;
    event.atMs = event.atMs ?? now();

    if (CFG.dedupeWindowMs > 0 && event.method === "GET") {
      const key = `${event.path}?${JSON.stringify(event.query || {})}`;
      const last = state.dedupe.get(key) || 0;
      if (Date.now() - last < CFG.dedupeWindowMs) return;
      state.dedupe.set(key, Date.now());
    }

    state.events.push(event);
    state.stats.hooked += 1;
    state.hookedPaths.set(`${event.method} ${event.path}`, Date.now());

    if (CFG.log) {
      const flag = event.error ? "ERR" : event.status;
      console.log(
        `%c[MSCAP]%c ${event.method} ${event.path} ${flag} ${event.ms}ms ${Math.round((event.resBytes || 0) / 1024)}KB`,
        "color:#0b6b47;font-weight:700",
        "color:inherit"
      );
    }
    scheduleStore();
  }


  /* -------------------------------------------------------------- diagnosi */

  function detectFramework() {
    const found = [];
    if (window.angular?.version?.full) found.push(`AngularJS ${window.angular.version.full}`);
    if (window.ng) found.push("Angular");
    if (window.React) found.push("React");
    if (window.Vue) found.push("Vue");
    if (window.jQuery) found.push(`jQuery ${window.jQuery.fn?.jquery || ""}`.trim());
    if (window.axios) found.push("axios");
    return found.length ? found.join(", ") : "non riconosciuto";
  }

  function apiResources() {
    try {
      return performance
        .getEntriesByType("resource")
        .filter((entry) => CFG.apiFilter.test(entry.name));
    } catch {
      return [];
    }
  }

  function env() {
    const resources = apiResources();
    const hosts = {};
    for (const entry of resources) {
      try {
        const host = new URL(entry.name).host;
        hosts[host] = (hosts[host] || 0) + 1;
      } catch {
        hosts["?"] = (hosts["?"] || 0) + 1;
      }
    }
    const hookInstallati = {
      fetch: window.fetch !== state.originals.fetch,
      XHR:
        XMLHttpRequest.prototype.open !== state.originals.open ||
        XMLHttpRequest.prototype.send !== state.originals.send,
    };
    const perTrasporto = { fetch: 0, XHR: 0 };
    for (const event of state.events) {
      if (event.transport === "fetch") perTrasporto.fetch += 1;
      if (event.transport === "XHR") perTrasporto.XHR += 1;
    }
    const tuttiHookati = hookInstallati.fetch && hookInstallati.XHR;
    const verde = tuttiHookati && state.events.length > 0;
    const giallo = tuttiHookati && state.events.length === 0 && resources.length > 0;
    const rosso = !tuttiHookati;
    const verdetto =
      rosso
        ? "HOOK ROTTI: fetch o XHR non agganciati"
        : giallo
        ? "HOOK ATTIVI ma nessuna chiamata catturata ancora"
        : verde
        ? "HOOK OK: chiamate catturate"
        : "in attesa";
    const report = {
      url: location.href,
      contesto: window.top === window ? "top" : "IFRAME",
      frameNellaPagina: window.length,
      framework: detectFramework(),
      serviceWorker: "serviceWorker" in navigator ? "presente" : "assente",
      chiamateApiVisteDallaRete: resources.length,
      hostApi: hosts,
      eventiAgliHook: state.events.length,
      eventiRipresiDaLocalStorage: storedEvents().length,
      hookInstallati,
      perTrasporto,
      attachedAtMs: round(state.attachedAtMs),
      verdetto,
      primissimiPath: resources.slice(0, 12).map((entry) => {
        try {
          return new URL(entry.name).pathname;
        } catch {
          return entry.name;
        }
      }),
    };
    console.log("%c[MSCAP] DIAGNOSI", "color:#0b6b47;font-weight:700;font-size:13px", report);
    if (report.contesto === "IFRAME") {
      console.warn("[MSCAP] Sei dentro un iframe: controlla il selettore di contesto della Console (deve essere 'top').");
    }
    if (!resources.length) {
      console.warn(
        "[MSCAP] Nessuna risorsa /D/api/ nella timeline di questa pagina. " +
          "O le API stanno su un altro host, o sono chiamate da un altro frame/service worker. " +
          "Apri la scheda Rete e filtra 'api': se vedi chiamate che qui non compaiono, riporta l'host esatto."
      );
    }
    if (resources.length > 0 && state.events.length === 0) {
      console.warn(
        "[MSCAP] ATTENZIONE: la rete vede chiamate /D/api/ ma gli hook ne hanno viste zero. " +
          "Possibile causa: l'app aveva già salvato un riferimento a fetch prima dell'incollaggio. " +
          "Esegui msCap.verify() per confermare."
      );
    }
    return report;
  }

  /** Chiamate che il browser ha fatto ma che gli hook non hanno registrato. */
  function missed() {
    const rows = [];
    for (const entry of apiResources()) {
      let path;
      let host;
      try {
        const url = new URL(entry.name);
        path = normalizePath(entry.name);
        host = url.host;
      } catch {
        path = entry.name;
        host = "?";
      }
      const methods = [...state.hookedPaths.keys()].filter((key) => key.endsWith(` ${path}`));
      if (!methods.length) {
        rows.push({
          path,
          host,
          trasferimentoKB: Math.round((entry.transferSize || entry.encodedBodySize || 0) / 1024),
          inizioMs: Math.round(entry.startTime),
          nota:
            entry.startTime < state.attachedAtMs
              ? "PRIMA dell'incollaggio (normale: gli hook non esistevano)"
              : "DOPO l'incollaggio ma NON catturata ? hook rotti o app con fetch salvato",
        });
      }
    }
    const unique = [];
    const seen = new Set();
    for (const row of rows) {
      if (seen.has(row.path)) continue;
      seen.add(row.path);
      unique.push(row);
    }
    state.stats.missed = unique.length;
    if (unique.length) console.table(unique);
    else console.log("[MSCAP] Nessuna chiamata sfuggita: tutti gli endpoint visti dalla rete sono agganciati.");
    return unique;
  }


  /* ------------------------------------------------------------------ fetch */

  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input?.url || "";
    const method = String(init?.method || (typeof input === "object" && input?.method) || "GET").toUpperCase();

    if (!CFG.apiFilter.test(url)) return state.originals.fetch.apply(this, arguments);

    const bodyPromise = CFG.captureBodies ? requestBodyOf(input, init) : Promise.resolve(null);
    const started = now();
    const promise = state.originals.fetch.apply(this, arguments);

    promise.then(
      async (response) => {
        const ms = round(now() - started);
        const contentType = response.headers.get("content-type") || "";
        let resBytes = Number(response.headers.get("content-length")) || 0;
        let resBody;
        try {
          const text = await response.clone().text();
          resBytes = bytes(text);
          if (CFG.captureBodies) {
            const parsed = jsonBody(text, contentType);
            resBody = parsed !== undefined ? redact(parsed) : text.slice(0, 4000);
          }
        } catch {
          // corpo non leggibile
        }
        record({
          transport: "fetch",
          method,
          path: normalizePath(url),
          query: parseQuery(url),
          status: response.status,
          ok: response.ok,
          contentType,
          ms,
          reqBytes: 0,
          resBytes,
          failedBytes: Number(response.headers.get("content-length")) || 0,
          reqBody: await bodyPromise,
          resBody: clip(resBody),
        });
      },
      async (error) => {
        record({
          transport: "fetch",
          method,
          path: normalizePath(url),
          query: parseQuery(url),
          status: 0,
          ok: false,
          ms: round(now() - started),
          error: String(error).slice(0, 300),
          reqBody: await bodyPromise,
        });
      }
    );

    return promise;
  };

  /* -------------------------------------------------------------------- XHR */

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__mscap = { method: String(method).toUpperCase(), url: String(url), headers: {} };
    return state.originals.open.call(this, method, url, ...rest);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    try {
      if (this.__mscap && !SENSITIVE.test(name)) this.__mscap.headers[name] = value;
    } catch {
      // nessun impatto
    }
    return state.originals.setRequestHeader.call(this, name, value);
  };

  XMLHttpRequest.prototype.send = function (body) {
    const info = this.__mscap;
    const url = info?.url || this.responseURL || "";
    if (!url || !CFG.apiFilter.test(url)) return state.originals.send.call(this, body);

    const method = info?.method || "GET";
    const started = now();
    const reqBody = CFG.captureBodies ? parseBody(body) : null;

    this.addEventListener(
      "loadend",
      () => {
        let resBytes = Number(this.getResponseHeader("content-length")) || 0;
        let resBody;
        let contentType = "";
        try {
          contentType = this.getResponseHeader("content-type") || "";
          if (this.responseType === "json" && this.response) {
            resBytes = bytes(this.response);
            if (CFG.captureBodies) resBody = clip(redact(this.response));
          } else if (!this.responseType || this.responseType === "text") {
            const text = this.responseText || "";
            resBytes = bytes(text);
            if (CFG.captureBodies) {
              const parsed = jsonBody(text, contentType);
              resBody = parsed !== undefined ? redact(parsed) : text.slice(0, 4000);
            }
          } else if (this.response instanceof Blob) {
            resBytes = this.response.size;
            resBody = { _binary: true, type: this.response.type, size: this.response.size };
          }
        } catch {
          // risposta non leggibile
        }

        record({
          transport: "XHR",
          method,
          path: normalizePath(url),
          query: parseQuery(url),
          status: this.status,
          ok: this.status >= 200 && this.status < 300,
          contentType,
          ms: round(now() - started),
          reqBytes: bytes(typeof body === "string" ? body : null),
          resBytes,
          reqBody,
          resBody,
        });
      },
      { once: true }
    );

    return state.originals.send.call(this, body);
  };


  /* -------------------------------------------------------------- aggregato */

  function aggregate() {
    const groups = new Map();

    for (const event of state.events) {
      const key = `${event.method} ${event.path}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          method: event.method,
          path: event.path,
          calls: 0,
          ok: 0,
          errors: 0,
          statuses: new Set(),
          durations: [],
          reqBytes: 0,
          resBytes: 0,
          queryKeys: new Set(),
          contentTypes: new Set(),
          reqSample: null,
          resSchema: null,
          firstSeen: event.ts,
          lastSeen: event.ts,
        };
        groups.set(key, group);
      }
      group.calls += 1;
      if (event.ok) group.ok += 1;
      if (event.error || (event.status && event.status >= 400)) group.errors += 1;
      if (event.status) group.statuses.add(event.status);
      if (typeof event.ms === "number") group.durations.push(event.ms);
      group.reqBytes += event.reqBytes || 0;
      group.resBytes += event.resBytes || 0;
      if (event.query) for (const name of Object.keys(event.query)) group.queryKeys.add(name);
      if (event.contentType) group.contentTypes.add(String(event.contentType).split(";")[0]);
      if (!group.reqSample && event.reqBody) group.reqSample = event.reqBody;
      if (!group.resSchema && event.resBody && typeof event.resBody === "object") {
        group.resSchema = shape(event.resBody);
      }
      if (event.ts > group.lastSeen) group.lastSeen = event.ts;
      if (event.ts < group.firstSeen) group.firstSeen = event.ts;
    }

    return [...groups.values()]
      .map((group) => ({
        method: group.method,
        path: group.path,
        calls: group.calls,
        ok: group.ok,
        errors: group.errors,
        statuses: [...group.statuses].sort().join(","),
        avgMs: group.durations.length ? round(group.durations.reduce((a, b) => a + b, 0) / group.durations.length) : null,
        minMs: group.durations.length ? Math.min(...group.durations) : null,
        maxMs: group.durations.length ? Math.max(...group.durations) : null,
        resKB: Math.round(group.resBytes / 102.4) / 10,
        reqKB: Math.round(group.reqBytes / 102.4) / 10,
        queryKeys: [...group.queryKeys].join(","),
        contentType: [...group.contentTypes].join(" | "),
        reqSample: group.reqSample,
        resSchema: group.resSchema,
        firstSeen: group.firstSeen,
        lastSeen: group.lastSeen,
      }))
      .sort((a, b) => b.resKB - a.resKB || b.calls - a.calls);
  }

  /* --------------------------------------------------------------- catalogo */

  const RULES = [
    [/\/D\/api\/(v2\/)?search/i, "Ricerca"],
    [/warehouse|stock|inventory|moviment|giacenz|deposit|transfer(?!variant)/i, "Magazzino"],
    [/shipment|shipping|carrier|tracking|poste|waybill|delivery|vettur/i, "Spedizioni"],
    [/invoice|invoicing|fattur|receipt/i, "Fatturazione"],
    [/storepreparation|picking|order|sale|return|cart|checkout|evasion/i, "Ordini"],
    [/photo|image|media|picture|foto|gallery|asset|upload/i, "Fotografie"],
    [/price|promo|listin|discount/i, "Prezzi"],
    [/publish|channel|marketplace|catalog/i, "Canali web"],
    [/product|variant|sku|ean|barcode|identifier|brand|attribute/i, "Prodotti"],
    [/auth|user|permission|employee|role|tenanthierarchy|businessunit|company/i, "Organizzazione"],
    [/license|contract|subscription/i, "Licenze"],
    [/zendesk|basecamp|ticket|assist/i, "Integrazioni"],
    [/comm\/|integration|webhook|sync|external|connector/i, "Integrazioni"],
    [/dashboard|home|stats|analytic/i, "Integrazioni"],
    [/enum|conf|config|labels?|frontend|msj|timezone|currenc|country|locale/i, "Configurazione"],
  ];

  function groupFor(path) {
    for (const [pattern, name] of RULES) if (pattern.test(path)) return name;
    return "Da classificare";
  }

  function idFor(method, path) {
    const base = path
      .replace(/^\/D\/api\//, "")
      .replace(/\{id\}|\{uuid\}/g, "id")
      .replace(/[^a-zA-Z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "")
      .toLowerCase();
    return `${base || "root"}.${method.toLowerCase()}`;
  }

  function contracts() {
    return aggregate().map((row) => {
      const notes = [
        `${row.calls} chiamate osservate (${row.statuses || "nessuno status"})`,
        row.avgMs != null ? `media ${row.avgMs} ms (min ${row.minMs}, max ${row.maxMs})` : null,
        `risposta ${row.resKB} KB`,
        row.queryKeys ? `query: ${row.queryKeys}` : null,
        row.reqSample ? `payload: ${JSON.stringify(row.reqSample.value ?? row.reqSample).slice(0, 300)}` : "nessun payload",
        row.resSchema ? "risposta JSON analizzata" : null,
      ]
        .filter(Boolean)
        .join(". ");
      return {
        id: idFor(row.method, row.path),
        method: row.method,
        path: row.path,
        group: groupFor(row.path),
        status: "INDIVIDUATO",
        notes,
        source: ["magicstore-capture-v5.js"],
      };
    });
  }

  /* ----------------------------------------------------------------- export */

  function download(filename, content, type) {
    try {
      const blob = new Blob([content], { type });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    } catch (error) {
      console.warn("[MSCAP] download non riuscito:", error);
    }
  }

  function report() {
    return {
      tool: "magicstore-capture v5",
      startedAt: state.startedAt,
      finishedAt: clock(),
      flow: state.flow,
      totalRequests: state.events.length,
      uniqueEndpoints: aggregate().length,
      config: { ...CFG, apiFilter: String(CFG.apiFilter) },
      endpoints: aggregate(),
      requests: state.events,
    };
  }

  function table() {
    console.table(
      aggregate().map(({ resSchema, reqSample, ...row }) => ({
        ...row,
        payload: reqSample ? Object.keys(reqSample.value || reqSample).slice(0, 8).join(",") : "",
      }))
    );
    return aggregate();
  }

  function markdown() {
    const rows = aggregate();
    const lines = [
      "| Metodo | Endpoint | Chiamate | Status | Media ms | Risposta KB | Query |",
      "| --- | ---: | --- | --- | ---: | ---: | --- |",
      ...rows.map(
        (row) =>
          `| ${row.method} | \`${row.path}\` | ${row.calls} | ${row.statuses} | ${row.avgMs ?? "-"} | ${row.resKB} | ${row.queryKeys || "-"} |`
      ),
    ];
    const md = lines.join("\n");
    console.log(md);
    return md;
  }

  function exportReport() {
    const data = report();
    download("magicstore-capture-v5.json", JSON.stringify(data, null, 2), "application/json");
    return data;
  }

  function mark(name) {
    state.flow = String(name || "non classificato").slice(0, 80);
    console.log(`%c[MSCAP] flusso: ${state.flow}`, "color:#0f766e;font-weight:700");
    return state.flow;
  }

  function reset() {
    state.events = [];
    state.dedupe.clear();
    state.hookedPaths.clear();
    state.startedAt = clock();
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // storage non disponibile
    }
    console.log("[MSCAP] azzerato (memoria + localStorage). Hook ancora attivi.");
  }

  function stop() {
    state.active = false;
    window.fetch = state.originals.fetch;
    XMLHttpRequest.prototype.open = state.originals.open;
    XMLHttpRequest.prototype.send = state.originals.send;
    XMLHttpRequest.prototype.setRequestHeader = state.originals.setRequestHeader;
    flushStore();
    const data = exportReport();
    table();
    console.log(
      `%c[MSCAP] fermato: ${state.events.length} richieste, ${data.uniqueEndpoints} endpoint.`,
      "font-weight:bold;color:#4ade80"
    );
    return data;
  }

  /* ----------------------------------------------------------------- verify */

  async function verify() {
    const esiti = {};
    const conTimeout = (promise, ms = 4000) =>
      Promise.race([promise, new Promise((resolve) => setTimeout(resolve, ms))]);
    const attesa = (method, path, atMs) => {
      const deadline = Date.now() + 3000;
      return new Promise((resolve) => {
        const check = () => {
          const found = state.events.find(
            (event) => event.method === method && event.path === path && event.atMs >= atMs
          );
          if (found) return resolve(true);
          if (Date.now() > deadline) return resolve(false);
          setTimeout(check, 50);
        };
        check();
      });
    };
    try {
      const xhrMs = Math.round(now());
      await conTimeout(
        new Promise((resolve) => {
          const xhr = new XMLHttpRequest();
          xhr.open("GET", "/D/api/enum/locales");
          xhr.addEventListener("loadend", resolve, { once: true });
          xhr.onloadend = resolve;
          xhr.onerror = resolve;
          xhr.send();
        })
      );
      esiti.XHR = (await attesa("GET", "/D/api/enum/locales", xhrMs)) ? "catturata" : "NON catturata";
    } catch (error) {
      esiti.XHR = `errore: ${String(error).slice(0, 120)}`;
    }
    try {
      const fetchMs = Math.round(now());
      await conTimeout(window.fetch.call(window, "/D/api/enum/weekdays", { credentials: "same-origin" }));
      esiti.fetch = (await attesa("GET", "/D/api/enum/weekdays", fetchMs)) ? "catturata" : "NON catturata";
    } catch (error) {
      esiti.fetch = `errore: ${String(error).slice(0, 120)}`;
    }
    esiti.conclusione = [
      esiti.XHR === "catturata" ? "XHR: hook ok" : "XHR: hook ROTTI",
      esiti.fetch === "catturata" ? "fetch: hook ok" : "fetch: hook ROTTI (serve l'estensione a document_start)",
    ].join(" | ");
    console.log("%c[MSCAP] AUTOTEST", "color:#0b6b47;font-weight:700;font-size:13px", esiti);
    return esiti;
  }

  /* -------------------------------------------------------------- avvio */

  try {
    window.addEventListener("pagehide", flushStore);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushStore();
    });
  } catch {
    // ambiente senza eventi (es. test)
  }

  const restored = restore();
  const diagnostics = env();
  if (restored) {
    console.log(
      `%c[MSCAP] ripresi ${restored} eventi dalla sessione precedente (${state.events.length} totali).`,
      "color:#0b6b47;font-weight:700"
    );
  }
  console.log(
    "%c[MAGICSTORE CAPTURE v5] ATTIVO",
    "font-weight:bold;color:#4ade80;font-size:14px",
    `| ${diagnostics.chiamateApiVisteDallaRete} chiamate /D/api/ già nella timeline`
  );
  console.log("Comandi: msCap.env() • msCap.missed() • msCap.verify() • msCap.table() • msCap.contracts() • msCap.export() • msCap.stop()");
  missed();

  window.msCap = {
    get active() {
      return state.active;
    },
    config: CFG,
    env,
    missed,
    verify,
    table,
    endpoints: aggregate,
    contracts,
    markdown,
    report,
    export: exportReport,
    mark,
    reset,
    stop,
    setConfig(partial) {
      Object.assign(CFG, partial || {});
      return CFG;
    },
  };

})();

