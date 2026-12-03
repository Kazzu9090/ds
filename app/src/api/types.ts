export type EndpointStatus =
  | "VERIFICATO"
  | "INDIVIDUATO"
  | "DOCUMENTATO"
  | "NON DISPONIBILE"
  | "DA VERIFICARE";

export interface EndpointDef {
  id: string;
  method: string;
  path: string;
  group: string;
  status: EndpointStatus;
  notes?: string;
  source?: string[];
}

export interface RegistryMeta {
  app: string;
  baseUrl: string;
  apiBase: string;
  environment: string;
  version: string;
  updated: string;
}

export interface Registry {
  meta: RegistryMeta;
  statusLegend: Record<string, string>;
  endpoints: EndpointDef[];
}

export interface ApiResult {
  url: string;
  method: string;
  ok: boolean;
  status: number;
  durationMs: number;
  bytes: number;
  data: unknown;
  error?: string;
}

export interface ProxyHealth {
  ok: boolean;
  upstream: string;
  environment: string;
  tokenConfigured: boolean;
  tokenSource: "extension" | "env" | null;
  expiresAt: number | null;
  tenantConfigured: boolean;
  writeEnabled: boolean;
}

/* ---------------------------------------------------- osservazione / mappa */

export interface SummaryEndpoint {
  method: string;
  path: string;
  calls: number;
  errors: number;
  avgMs: number;
  maxMs: number;
  totalMs: number;
  reqBytes: number;
  resBytes: number;
  firstTs: string;
  lastTs: string;
  flows: string[];
  schema?: unknown;
  docs?: Array<{ url?: string; size?: number; type?: string }>;
  category: string;
  cataloged: boolean;
  catalogId?: string;
  confidence: "catalogo" | "euristica" | "bassa";
}

export interface CoverageRow {
  name: string;
  cataloged: number;
  mapped: number;
  observed: number;
  observedMapped: number;
  unmapped: number;
  percent: number;
}

export interface Coverage {
  percent: number;
  catalogTotal: number;
  mappedTotal: number;
  observedTotal: number;
  observedMapped: number;
  newEndpoints: number;
  categories: CoverageRow[];
}

export interface FlowRow {
  name: string;
  calls: number;
  totalMs: number;
  endpoints: number;
  firstTs: string;
  lastTs: string;
}

export interface Summary {
  days: number;
  files: string[];
  generatedAt: string;
  catalogVersion?: string;
  totalEvents: number;
  totalMs: number;
  totalBytes: number;
  endpoints: SummaryEndpoint[];
  flows: FlowRow[];
  hourly: number[];
  coverage: Coverage;
}

export interface CollectorHealth {
  ok: boolean;
  storage: string;
  today: string;
  filesRead: number;
  eventsToday: number;
  retentionDays: number;
  catalogTotal: number;
  catalogVersion?: string;
}
