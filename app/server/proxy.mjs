/**
 * Proxy locale verso MagicStore + collettore delle osservazioni.
 *
 * - ascolta SOLO su 127.0.0.1
 * - inoltra solo i path che iniziano con /D/api/
 * - inietta il Bearer lato server: il token non arriva mai al browser
 * - in modalità read-only (default) blocca PUT/PATCH/DELETE e i POST di scrittura;
 *   i POST di sola lettura noti (motore di ricerca) restano consentiti
 * - non logga mai il token né gli header di autenticazione
 * - /__collector/* riceve gli eventi dell'estensione (nessun header, nessun body)
 *
 * Configurazione in app/.env (vedi .env.example).
 */

import http from "node:http";
import https from "node:https";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { handleCollector } from "./collector.mjs";

const here = dirname(fileURLToPath(import.meta.url));

try {
  process.loadEnvFile(join(here, "..", ".env"));
} catch {
  // nessun .env: si usano le variabili d'ambiente del sistema
}

const UPSTREAM = process.env.MAGICSTORE_UPSTREAM || "https://app.magicstore.cloud";
const PORT = Number(process.env.MAGICSTORE_PROXY_PORT || 8787);
const TOKEN = (process.env.MAGICSTORE_TOKEN || "").trim();
const ENV = (process.env.MAGICSTORE_ENV || "D").trim();
const TENANT = (process.env.MAGICSTORE_TENANT_ID || "").trim();
const ALLOW_WRITE = process.env.MAGICSTORE_ALLOW_WRITE === "1";

/**
 * POST che in realtà sono letture (motore di ricerca): restano consentiti
 * anche in modalità read-only. Tenere allineato a data/endpoints.json.
 */
const READ_ONLY_POST = new Set(["/D/api/v2/search"]);

/* ------------------------------------------------------- sessione in memoria */

/**
 * Il token agganciato dall'estensione vive SOLO in memoria: nessun file, nessun log.
 * Alla chiusura del processo sparisce. Se ha un exp nel JWT, scade da solo.
 */
const SESSION = {
  token: null,
  env: null,
  tenantId: null,
  source: null,
  updatedAt: 0,
  expiresAt: null,
};

function jwtExpiry(token) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")
    );
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function effectiveAuth() {
  const live = SESSION.token && (!SESSION.expiresAt || SESSION.expiresAt > Date.now());
  if (live) {
    return {
      token: SESSION.token,
      env: SESSION.env || ENV,
      tenantId: SESSION.tenantId || TENANT,
      source: "extension",
      expiresAt: SESSION.expiresAt,
    };
  }
  if (TOKEN) {
    return {
      token: TOKEN,
      env: ENV,
      tenantId: TENANT,
      source: "env",
      expiresAt: jwtExpiry(TOKEN),
    };
  }
  return null;
}

function isLocalRequest(req) {
  const address = req.socket.remoteAddress || "";
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024) throw new Error("payload troppo grande");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function clearSession() {
  SESSION.token = null;
  SESSION.env = null;
  SESSION.tenantId = null;
  SESSION.source = null;
  SESSION.updatedAt = 0;
  SESSION.expiresAt = null;
}

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function isWritableMethod(method) {
  return method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
}

async function handleProxy(req, res) {
  const started = process.hrtime.bigint();

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "http://localhost:5173",
      "access-control-allow-headers": "content-type",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE",
    });
    return res.end();
  }

  if (req.url === "/__session/token" && req.method === "POST") {
    if (!isLocalRequest(req)) return sendJson(res, 403, { error: "Solo da localhost." });

    let payload;
    try {
      payload = await readJsonBody(req);
    } catch (error) {
      return sendJson(res, 400, { error: `JSON non valido: ${error.message}` });
    }

    const token = typeof payload?.token === "string" ? payload.token.trim() : "";
    if (token.length < 20 || token.length > 4096 || !/^[A-Za-z0-9._~+/=-]+$/.test(token)) {
      return sendJson(res, 400, { error: "Token non valido." });
    }

    SESSION.token = token;
    SESSION.env = typeof payload.env === "string" && payload.env ? payload.env.slice(0, 8) : null;
    SESSION.tenantId = payload.tenantId != null ? String(payload.tenantId).slice(0, 64) : null;
    SESSION.source = "extension";
    SESSION.updatedAt = Date.now();
    SESSION.expiresAt = jwtExpiry(token);

    console.log(
      `[session] token agganciato dall'estensione` +
        (SESSION.expiresAt ? ` (scade ${new Date(SESSION.expiresAt).toLocaleTimeString("it-IT")})` : "")
    );
    return sendJson(res, 200, { ok: true, expiresAt: SESSION.expiresAt });
  }

  if (req.url === "/__session/forget" && req.method === "POST") {
    if (!isLocalRequest(req)) return sendJson(res, 403, { error: "Solo da localhost." });
    clearSession();
    console.log("[session] sessione scollegata su richiesta");
    return sendJson(res, 200, { ok: true });
  }

  if (req.url === "/__proxy/health") {
    const auth = effectiveAuth();
    return sendJson(res, 200, {
      ok: true,
      upstream: UPSTREAM,
      environment: auth?.env ?? ENV,
      tokenConfigured: Boolean(auth),
      tokenSource: auth?.source ?? null,
      expiresAt: auth?.expiresAt ?? null,
      tenantConfigured: Boolean(auth?.tenantId),
      writeEnabled: ALLOW_WRITE,
    });
  }

  if (!req.url?.startsWith("/D/api/")) {
    return sendJson(res, 403, {
      error: "Percorso non consentito. Il proxy inoltra solo /D/api/.",
    });
  }

  const pathname = (req.url || "").split("?")[0];
  const readOnlyPost = req.method === "POST" && READ_ONLY_POST.has(pathname);

  if (!ALLOW_WRITE && isWritableMethod(req.method) && !readOnlyPost) {
    return sendJson(res, 403, {
      error: `Metodo ${req.method} bloccato: proxy in modalità read-only.`,
      hint: "Imposta MAGICSTORE_ALLOW_WRITE=1 in app/.env solo quando sai cosa stai facendo.",
    });
  }

  const auth = effectiveAuth();
  if (!auth) {
    return sendJson(res, 401, {
      error: "Nessuna sessione disponibile.",
      hint: "Apri MagicStore con l'estensione attiva: il token viene agganciato da solo. In alternativa incolla MAGICSTORE_TOKEN in app/.env.",
    });
  }

  const headers = {
    accept: req.headers.accept || "application/json",
    "accept-language": req.headers["accept-language"] || "it-IT,it;q=0.9",
    "content-type": req.headers["content-type"] || "application/json;charset=UTF-8",
    authorization: `Bearer ${auth.token}`,
    "msj-env": auth.env,
    origin: UPSTREAM,
    referer: `${UPSTREAM}/D/app/`,
    "user-agent": "MagicStoreAccelerator/0.1 (analisi interna)",
    "x-request-id": crypto.randomUUID(),
  };
  if (auth.tenantId) headers["msj-tenant-id"] = auth.tenantId;

  const upstreamUrl = new URL(req.url, UPSTREAM);
  const upstream = https.request(upstreamUrl, { method: req.method, headers }, (upstreamRes) => {
    const outHeaders = {};
    for (const [key, value] of Object.entries(upstreamRes.headers)) {
      const lower = key.toLowerCase();
      if (HOP_BY_HOP.has(lower) || lower === "set-cookie") continue;
      outHeaders[key] = value;
    }
    outHeaders["cache-control"] = "no-store";

    res.writeHead(upstreamRes.statusCode || 502, outHeaders);
    upstreamRes.pipe(res);

    upstreamRes.on("end", () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      console.log(
        `${req.method} ${req.url} -> ${upstreamRes.statusCode} ${ms.toFixed(0)}ms ` +
          `(${upstreamRes.headers["content-length"] ?? "?"} B)`
      );
    });
  });

  upstream.setTimeout(60_000, () => upstream.destroy(new Error("timeout upstream")));
  upstream.on("error", (error) => {
    if (!res.headersSent) sendJson(res, 502, { error: String(error.message || error) });
    else res.end();
  });

  req.pipe(upstream);
  req.on("aborted", () => upstream.destroy());
}

const server = http.createServer((req, res) => {
  handleCollector(req, res)
    .then(async (handled) => {
      if (!handled) await handleProxy(req, res);
    })
    .catch((error) => {
      console.error("[server]", error);
      if (!res.headersSent) sendJson(res, 500, { error: String(error.message || error) });
      else res.end();
    });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`MagicStore proxy su http://127.0.0.1:${PORT}`);
  console.log(`  upstream:   ${UPSTREAM}  (env ${ENV})`);
  console.log(`  token:      ${TOKEN ? "da app/.env" : "in attesa dall'estensione (auto-aggancio)"}`);
  console.log(`  tenant id:  ${TENANT || "non impostato"}`);
  console.log(`  scritture:  ${ALLOW_WRITE ? "ABILITATE" : "bloccate (read-only)"}`);
  console.log(`  collector:  /__collector/events  (dati in data/sessions)`);
});
