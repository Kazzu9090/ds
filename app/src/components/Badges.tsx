import type { EndpointStatus } from "../api/types";

const STATUS_CLASS: Record<EndpointStatus, string> = {
  VERIFICATO: "badge badge-ok",
  INDIVIDUATO: "badge badge-info",
  DOCUMENTATO: "badge badge-doc",
  "NON DISPONIBILE": "badge badge-off",
  "DA VERIFICARE": "badge badge-warn",
};

export function StatusBadge({ status }: { status: EndpointStatus }) {
  return <span className={STATUS_CLASS[status] ?? "badge"}>{status}</span>;
}

const METHOD_CLASS: Record<string, string> = {
  GET: "method method-get",
  POST: "method method-post",
  PUT: "method method-write",
  PATCH: "method method-write",
  DELETE: "method method-danger",
};

export function MethodBadge({ method }: { method: string }) {
  return <span className={METHOD_CLASS[method] ?? "method"}>{method}</span>;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
