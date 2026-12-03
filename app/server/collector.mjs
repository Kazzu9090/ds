/**
 * Collettore di osservazioni MagicStore.
 *
 * Riceve gli eventi inviati dall'estensione Chrome (o dallo script in Console),
 * li archivia in data/sessions/YYYY-MM-DD.jsonl e calcola la classifica
 * delle operazioni: quante volte, quanto tempo, errori, endpoint nuovi.
 *
 * Non riceve né salva header di autenticazione, cookie o valori delle risposte:
 * solo metadati e "forma" dei JSON (nomi dei campi e tipi).
 */

import { appendFile, mkdir, readFile, readdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SESSIONS_DIR = join(here, "..", "..", "data", "sessions");

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_EVENTS_PER_POST = 500;
const KEEP_DAYS = 60;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type",
};

function json(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS });
  res.end(JSON.stringify(payload));
}

function dayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function fileFor(day) {
  return join(SESSIONS_DIR, `${day}.jsonl`);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("payload troppo grande");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const str = (value, max) => (typeof value === "string" ? value.slice(0, max) : undefined);
const num = (value) => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : undefined);
const bool = (value) => (typeof value === "boolean" ? value : undefined);

function sanitize(event) {
  if (!event || typeof event !== "object") return null;

  const method = str(event.method, 12)?.toUpperCase();
  const path = str(event.path, 400);
  if (!method || !path || !path.startsWith("/D/api/")) return null;

  const clean = {
    ts: str(event.ts, 40) || new Date().toISOString(),
    session: str(event.session, 64),
    page: str(event.page, 200),
    flow: str(event.flow, 80),
    transport: str(event.transport, 10),
    method,
    path,
    query: event.query && typeof event.query === "object" ? event.query : undefined,
    status: num(event.status),
    ok: bool(event.ok),
    ms: num(event.ms),
    reqBytes: num(event.reqBytes),
    resBytes: num(event.resBytes),
    error: str(event.error, 200),
    requestKeys: Array.isArray(event.requestKeys) ? event.requestKeys.slice(0, 80).map((k) => str(k, 100)) : undefined,
    schema: event.schema,
    docs: Array.isArray(event.docs) ? event.docs.slice(0, 5).map((d) => ({
      url: str(d?.url, 500),
      size: num(d?.size),
      type: str(d?.type, 80),
    })) : undefined,
  };

  if (clean.schema) {
    const encoded = JSON.stringify(clean.schema);
    if (encoded.length > 24_000) clean.schema = { _truncated: true, preview: encoded.slice(0, 24_000) };
  }

  return clean;
}

/* ------------------------------------------------------- classificazione */

const CATALOG_PATH = join(here, "..", "..", "data", "endpoints.json");

let catalogCache = null;
let catalogMtime = 0;

const normPath = (path) => path.replace(/\/+$/, "") || "/";

/**
 * Regole di riconoscimento per endpoint non ancora in catalogo.
 * L'ordine conta: la prima regola che combacia vince.
 */
const RULES = [
  { name: "Magazzino", pattern: /warehouse|stock|inventory|moviment|giacenz|deposit|transfer(?!variant)/i },
  { name: "Spedizioni", pattern: /shipment|shipping|carrier|tracking|poste|waybill|delivery|vettur/i },
  { name: "Fatturazione", pattern: /invoice|invoicing|fattur|receipt/i },
  { name: "Ordini", pattern: /storepreparation|picking|order|sale|return|cart|checkout|evasion/i },
  { name: "Fotografie", pattern: /photo|image|media|picture|foto|gallery|asset|upload/i },
  { name: "Prezzi", pattern: /price|promo|listin|discount/i },
  { name: "Pubblicazione", pattern: /publish|channel|marketplace|zalando|amazon|ebay|catalog/i },
  { name: "Prodotti", pattern: /product|variant|sku|ean|barcode|identifier|brand|attribute/i },
  { name: "Utenti e permessi", pattern: /auth|user|permission|employee|role|tenanthierarchy|businessunit|company/i },
  { name: "Licenze", pattern: /license|contract|subscription/i },
  { name: "Supporto", pattern: /zendesk|basecamp|ticket|assist/i },
  { name: "Integrazioni", pattern: /comm\/|integration|webhook|\bsync\b|external|connector/i },
  { name: "Dashboard", pattern: /dashboard|\bhome\b|stats|analytic/i },
  { name: "Configurazione", pattern: /enum|conf|config|labels?|frontend|msj|timezone|currenc|country|locale/i },
];

async function loadCatalog() {
  try {
    const info = await stat(CATALOG_PATH);
    if (catalogCache && info.mtimeMs === catalogMtime) return catalogCache;

    const data = JSON.parse(await readFile(CATALOG_PATH, "utf8"));
    const byKey = new Map();
    const byPath = new Map();

    for (const endpoint of data.endpoints) {
      const path = normPath(endpoint.path);
      byKey.set(`${endpoint.method} ${path}`, endpoint);
      if (!byPath.has(path)) byPath.set(path, endpoint);
    }

    catalogCache = { byKey, byPath, endpoints: data.endpoints, meta: data.meta };
    catalogMtime = info.mtimeMs;
    return catalogCache;
  } catch {
    return { byKey: new Map(), byPath: new Map(), endpoints: [], meta: {} };
  }
}

/**
 * Classificazione: se l'endpoint è nel catalogo uso il gruppo ufficiale,
 * altrimenti provo a dedurlo dal nome (euristica) e segnalo la confidenza.
 */
function classifyEndpoint(method, path, catalog) {
  const normalized = normPath(path);
  const hit = catalog.byKey.get(`${method} ${normalized}`) ?? catalog.byPath.get(normalized);

  if (hit) {
    return { category: hit.group, cataloged: true, catalogId: hit.id, confidence: "catalogo" };
  }

  for (const rule of RULES) {
    if (rule.pattern.test(normalized)) {
      return { category: rule.name, cataloged: false, confidence: "euristica" };
    }
  }

  return { category: "Non classificato", cataloged: false, confidence: "bassa" };
}

function buildCoverage(endpoints, catalog) {
  const categories = new Map();

  const ensure = (name) => {
    if (!categories.has(name)) {
      categories.set(name, {
        name,
        cataloged: 0,
        mapped: 0,
        observed: 0,
        observedMapped: 0,
        unmapped: 0,
      });
    }
    return categories.get(name);
  };

  for (const endpoint of catalog.endpoints) ensure(endpoint.group).cataloged += 1;

  for (const endpoint of endpoints) {
    const { category, cataloged } = classifyEndpoint(endpoint.method, endpoint.path, catalog);
    const row = ensure(category);
    row.observed += 1;
    if (cataloged) {
      row.mapped += 1;
      row.observedMapped += 1;
    } else {
      row.unmapped += 1;
    }
  }

  const list = [...categories.values()]
    .map((row) => ({
      ...row,
      percent: row.cataloged ? Math.round((row.mapped / row.cataloged) * 100) : 0,
    }))
    .filter((row) => row.cataloged > 0 || row.observed > 0)
    .sort((a, b) => b.percent - a.percent || b.cataloged - a.cataloged || a.name.localeCompare(b.name));

  const catalogTotal = catalog.endpoints.length;
  const mappedTotal = list.reduce((sum, row) => sum + row.mapped, 0);
  const observedTotal = endpoints.length;
  const observedMapped = list.reduce((sum, row) => sum + row.observedMapped, 0);

  return {
    percent: catalogTotal ? Math.round((mappedTotal / catalogTotal) * 100) : 0,
    catalogTotal,
    mappedTotal,
    observedTotal,
    observedMapped,
    newEndpoints: observedTotal - observedMapped,
    categories: list,
  };
}

/* ------------------------------------------------------------------ summary */

function aggregate(events) {
  const endpoints = new Map();
  const flows = new Map();
  const hourly = new Array(24).fill(0);

  for (const event of events) {
    const key = `${event.method} ${event.path}`;
    let ep = endpoints.get(key);
    if (!ep) {
      ep = {
        method: event.method,
        path: event.path,
        calls: 0,
        errors: 0,
        durations: [],
        totalMs: 0,
        reqBytes: 0,
        resBytes: 0,
        firstTs: event.ts,
        lastTs: event.ts,
        flows: new Set(),
        schema: null,
        docs: [],
      };
      endpoints.set(key, ep);
    }

    ep.calls += 1;
    const isError = event.error || (event.status && event.status >= 400);
    if (isError) ep.errors += 1;
    if (typeof event.ms === "number") {
      ep.durations.push(event.ms);
      ep.totalMs += event.ms;
    }
    ep.reqBytes += event.reqBytes || 0;
    ep.resBytes += event.resBytes || 0;
    ep.firstTs = event.ts < ep.firstTs ? event.ts : ep.firstTs;
    ep.lastTs = event.ts > ep.lastTs ? event.ts : ep.lastTs;
    if (event.flow) ep.flows.add(event.flow);
    if (event.schema) ep.schema = event.schema;
    if (event.docs?.length) ep.docs = event.docs;

    const hour = new Date(event.ts).getHours();
    if (hour >= 0 && hour < 24) hourly[hour] += 1;

    if (event.flow) {
      let flow = flows.get(event.flow);
      if (!flow) {
        flow = { name: event.flow, calls: 0, totalMs: 0, endpoints: new Set(), firstTs: event.ts, lastTs: event.ts };
        flows.set(event.flow, flow);
      }
      flow.calls += 1;
      flow.totalMs += event.ms || 0;
      flow.endpoints.add(key);
      flow.firstTs = event.ts < flow.firstTs ? event.ts : flow.firstTs;
      flow.lastTs = event.ts > flow.lastTs ? event.ts : flow.lastTs;
    }
  }

  const endpointList = [...endpoints.values()]
    .map((ep) => ({
      method: ep.method,
      path: ep.path,
      calls: ep.calls,
      errors: ep.errors,
      avgMs: ep.durations.length ? Math.round(ep.totalMs / ep.durations.length) : 0,
      maxMs: ep.durations.length ? Math.max(...ep.durations) : 0,
      totalMs: ep.totalMs,
      reqBytes: ep.reqBytes,
      resBytes: ep.resBytes,
      firstTs: ep.firstTs,
      lastTs: ep.lastTs,
      flows: [...ep.flows],
      schema: ep.schema,
      docs: ep.docs,
    }))
    .sort((a, b) => b.totalMs - a.totalMs || b.calls - a.calls);

  const flowList = [...flows.values()]
    .map((flow) => ({
      name: flow.name,
      calls: flow.calls,
      totalMs: flow.totalMs,
      endpoints: flow.endpoints.size,
      firstTs: flow.firstTs,
      lastTs: flow.lastTs,
    }))
    .sort((a, b) => b.totalMs - a.totalMs);

  return {
    totalEvents: events.length,
    totalMs: endpointList.reduce((sum, ep) => sum + ep.totalMs, 0),
    totalBytes: endpointList.reduce((sum, ep) => sum + ep.resBytes, 0),
    endpoints: endpointList,
    flows: flowList,
    hourly,
  };
}

async function loadEvents(days) {
  await mkdir(SESSIONS_DIR, { recursive: true });
  const files = (await readdir(SESSIONS_DIR))
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(name))
    .sort()
    .slice(-Math.max(1, Math.min(days, 31)));

  const events = [];
  for (const file of files) {
    const text = await readFile(join(SESSIONS_DIR, file), "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        events.push(JSON.parse(trimmed));
      } catch {
        // riga corrotta: ignorata
      }
    }
  }
  return { files, events };
}

/* ------------------------------------------------------------------ routes */

export async function handleCollector(req, res) {
  const url = new URL(req.url, "http://127.0.0.1");
  if (!url.pathname.startsWith("/__collector/")) return false;

  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS);
    res.end();
    return true;
  }

  if (url.pathname === "/__collector/health" && req.method === "GET") {
    const { files, events } = await loadEvents(1);
    const catalog = await loadCatalog();
    json(res, 200, {
      ok: true,
      storage: SESSIONS_DIR,
      today: dayKey(),
      filesRead: files.length,
      eventsToday: files.includes(`${dayKey()}.jsonl`)
        ? events.filter((event) => String(event.ts).startsWith(dayKey())).length
        : 0,
      retentionDays: KEEP_DAYS,
      catalogTotal: catalog.endpoints.length,
      catalogVersion: catalog.meta?.version,
    });
    return true;
  }

  if (url.pathname === "/__collector/events" && req.method === "POST") {
    let payload;
    try {
      payload = JSON.parse(await readBody(req));
    } catch (error) {
      json(res, 400, { error: `JSON non valido: ${error.message}` });
      return true;
    }

    const incoming = Array.isArray(payload?.events) ? payload.events : [payload?.event ?? payload];
    const cleaned = incoming.slice(0, MAX_EVENTS_PER_POST).map(sanitize).filter(Boolean);

    if (!cleaned.length) {
      json(res, 400, { error: "Nessun evento valido. Richiesto path che inizi con /D/api/." });
      return true;
    }

    await mkdir(SESSIONS_DIR, { recursive: true });
    const perDay = new Map();
    for (const event of cleaned) {
      const day = String(event.ts).slice(0, 10) || dayKey();
      if (!perDay.has(day)) perDay.set(day, []);
      perDay.get(day).push(event);
    }
    for (const [day, events] of perDay) {
      await appendFile(fileFor(day), events.map((event) => JSON.stringify(event)).join("\n") + "\n", "utf8");
    }

    console.log(`[collector] +${cleaned.length} eventi (${[...perDay.keys()].join(", ")})`);
    json(res, 202, { accepted: cleaned.length, discarded: incoming.length - cleaned.length });
    return true;
  }

  if (url.pathname === "/__collector/summary" && req.method === "GET") {
    const days = Number(url.searchParams.get("days") || 1);
    const { files, events } = await loadEvents(days);
    const catalog = await loadCatalog();
    const aggregateData = aggregate(events);

    const endpoints = aggregateData.endpoints.map((endpoint) => ({
      ...endpoint,
      ...classifyEndpoint(endpoint.method, endpoint.path, catalog),
    }));

    json(res, 200, {
      days,
      files,
      generatedAt: new Date().toISOString(),
      catalogVersion: catalog.meta?.version,
      ...aggregateData,
      endpoints,
      coverage: buildCoverage(aggregateData.endpoints, catalog),
    });
    return true;
  }

  json(res, 404, { error: "Rotta collector sconosciuta." });
  return true;
}
