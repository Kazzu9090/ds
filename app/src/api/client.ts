import type { ApiResult } from "./types";
import type { ProxyHealth } from "./types";

export interface CallOptions {
  method?: string;
  query?: string;
  body?: string;
  signal?: AbortSignal;
}

function buildUrl(path: string, query?: string): string {
  const clean = query?.trim().replace(/^\?/, "");
  return clean ? `${path}?${clean}` : path;
}

export async function fetchProxyHealth(): Promise<ProxyHealth> {
  const response = await fetch("/__proxy/health", { cache: "no-store" });
  if (!response.ok) throw new Error(`Proxy non disponibile (HTTP ${response.status})`);
  return (await response.json()) as ProxyHealth;
}

/** Scollega la sessione agganciata dall'estensione (resta in memoria al proxy). */
export async function forgetSession(): Promise<void> {
  await fetch("/__session/forget", { method: "POST" });
}

export async function callApi(path: string, options: CallOptions = {}): Promise<ApiResult> {
  const method = (options.method || "GET").toUpperCase();
  const url = buildUrl(path, options.query);
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.body && options.body.trim()) {
    headers["content-type"] = "application/json;charset=UTF-8";
  }

  const started = performance.now();

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : options.body || undefined,
      signal: options.signal,
    });

    const text = await response.text();
    const durationMs = Math.round(performance.now() - started);
    const bytes = new Blob([text]).size;

    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }

    return { url, method, ok: response.ok, status: response.status, durationMs, bytes, data };
  } catch (error) {
    return {
      url,
      method,
      ok: false,
      status: 0,
      durationMs: Math.round(performance.now() - started),
      bytes: 0,
      data: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
