import { useState } from "react";
import { callApi } from "../api/client";
import type { ApiResult, EndpointDef } from "../api/types";
import { formatBytes, MethodBadge, StatusBadge } from "./Badges";

function preview(data: unknown): string {
  if (data === null || data === undefined) return "(risposta vuota)";
  const text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  return text.length > 200_000 ? `${text.slice(0, 200_000)}\n… (troncato)` : text;
}

export function EndpointRunner({ endpoint }: { endpoint: EndpointDef }) {
  const isWrite = endpoint.method !== "GET";
  const hasPlaceholder = endpoint.path.includes("{");

  const [path, setPath] = useState(endpoint.path);
  const [query, setQuery] = useState("");
  const [body, setBody] = useState("");
  const [result, setResult] = useState<ApiResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function run() {
    setFormError(null);

    if (hasPlaceholder && /[{}]/.test(path)) {
      setFormError("Sostituisci {id} con un identificativo reale prima di inviare.");
      return;
    }

    if (isWrite && body.trim()) {
      try {
        JSON.parse(body);
      } catch {
        setFormError("Il body non è JSON valido.");
        return;
      }
    }

    setBusy(true);
    try {
      const res = await callApi(path.trim(), {
        method: endpoint.method,
        query,
        body: isWrite ? body : undefined,
      });
      setResult(res);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!result) return;
    await navigator.clipboard.writeText(preview(result.data));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="runner">
      <div className="runner-row">
        <MethodBadge method={endpoint.method} />
        <input
          className="input path-input"
          value={path}
          onChange={(event) => setPath(event.target.value)}
          spellCheck={false}
          aria-label="Path endpoint"
        />
        <button className="btn btn-primary" onClick={run} disabled={busy}>
          {busy ? "Invio…" : "Invia"}
        </button>
      </div>

      <div className="runner-row">
        <input
          className="input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="query string (es. locale=it&page=0&size=20)"
          spellCheck={false}
          aria-label="Query string"
        />
      </div>

      {isWrite && (
        <textarea
          className="input textarea"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={'Payload JSON — contratto non ancora documentato.\nIncollalo da una cattura DevTools: magicCapture2.report().requests[]'}
          spellCheck={false}
          rows={4}
        />
      )}

      {formError && <p className="form-error">{formError}</p>}

      {result && (
        <div className="result">
          <div className="result-meta">
            <span className={result.ok ? "chip chip-ok" : "chip chip-bad"}>
              {result.status || "ERRORE"}
            </span>
            <span className="chip">{result.durationMs} ms</span>
            <span className="chip">{formatBytes(result.bytes)}</span>
            <span className="chip chip-muted">{result.method}</span>
            <button className="btn btn-ghost" onClick={copy}>
              {copied ? "Copiato" : "Copia JSON"}
            </button>
            <button className="btn btn-ghost" onClick={() => setResult(null)}>
              Pulisci
            </button>
          </div>
          {result.error && <p className="form-error">{result.error}</p>}
          <pre className="json">{preview(result.data)}</pre>
        </div>
      )}
    </div>
  );
}

export function EndpointItem({ endpoint }: { endpoint: EndpointDef }) {
  return (
    <details className="endpoint">
      <summary>
        <MethodBadge method={endpoint.method} />
        <code className="endpoint-path">{endpoint.path}</code>
        <StatusBadge status={endpoint.status} />
      </summary>
      {endpoint.notes && <p className="endpoint-notes">{endpoint.notes}</p>}
      <EndpointRunner endpoint={endpoint} />
    </details>
  );
}
