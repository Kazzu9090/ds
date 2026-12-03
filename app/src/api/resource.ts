import { useCallback, useEffect, useRef, useState } from "react";
import { callApi } from "./client";

export type TableRow = Record<string, unknown>;

export interface TableData {
  rows: TableRow[];
  columns: string[];
  total: number | null;
}

export interface ResourceCandidate {
  path: string;
  method?: string;
  query?: string;
  body?: unknown;
}

export type ResourcePhase = "idle" | "loading" | "ready" | "empty" | "error";

export interface ResourceState {
  phase: ResourcePhase;
  data: TableData | null;
  message: string | null;
  status: number | null;
}

const EMPTY: ResourceState = { phase: "idle", data: null, message: null, status: null };

const WRAPPERS = [
  "content",
  "items",
  "results",
  "rows",
  "records",
  "elements",
  "list",
  "values",
  "data",
  "payload",
  "result",
];

const TOTALS = ["totalElements", "total", "totalCount", "count", "totalItems"];

const COLUMN_LABELS: Record<string, string> = {
  id: "ID",
  uuid: "ID",
  code: "Codice",
  sku: "SKU",
  ean: "EAN",
  barcode: "Barcode",
  name: "Nome",
  description: "Descrizione",
  shortDescription: "Descrizione breve",
  quantity: "Quantità",
  available: "Disponibili",
  availableQuantity: "Disponibili",
  committed: "Impegnate",
  booked: "Impegnate",
  stock: "Giacenza",
  price: "Prezzo",
  sellingPrice: "Prezzo",
  purchasePrice: "Costo",
  total: "Totale",
  totalElements: "Totale",
  totalCount: "Totale",
  count: "Totale",
  status: "Stato",
  state: "Stato",
  date: "Data",
  createdAt: "Creato",
  updatedAt: "Aggiornato",
  warehouse: "Magazzino",
  warehouseId: "Magazzino",
  logicalWarehouse: "Magazzino",
  product: "Prodotto",
  productId: "Prodotto",
  variant: "Variante",
  variantId: "Variante",
  brand: "Marca",
  category: "Categoria",
  color: "Colore",
  size: "Taglia",
  customer: "Cliente",
  customerName: "Cliente",
  sale: "Vendita",
  saleId: "Vendita",
  carrier: "Corriere",
  tracking: "Tracking",
  number: "Numero",
  notes: "Note",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Cerca l'elenco dentro le risposte annidate più comuni. */
function findList(value: unknown, depth = 0): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (depth > 3 || !isRecord(value)) return null;

  for (const key of WRAPPERS) {
    if (key in value) {
      const found = findList(value[key], depth + 1);
      if (found) return found;
    }
  }

  for (const nested of Object.values(value)) {
    if (Array.isArray(nested) && nested.length > 0) return nested;
  }

  return null;
}

function readTotal(payload: unknown, depth = 0): number | null {
  if (depth > 3 || !isRecord(payload)) return null;

  for (const key of TOTALS) {
    const value = payload[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }

  for (const key of ["data", "content", "page", "result", "payload"]) {
    if (key in payload) {
      const found = readTotal(payload[key], depth + 1);
      if (found !== null) return found;
    }
  }

  return null;
}

/** Una risposta è mostrabile se contiene un elenco o un oggetto. */
export function isTabularPayload(payload: unknown): boolean {
  return Array.isArray(payload) || isRecord(payload);
}

export function toTable(payload: unknown): TableData {
  const list = findList(payload);
  let rows: TableRow[];

  if (list && list.length > 0) {
    rows = list.map((entry) => (isRecord(entry) ? entry : { valore: entry }));
  } else if (!list && isRecord(payload)) {
    rows = [payload];
  } else {
    rows = [];
  }

  const columns: string[] = [];
  for (const row of rows.slice(0, 30)) {
    for (const key of Object.keys(row)) {
      if (!columns.includes(key)) columns.push(key);
    }
  }

  return {
    rows,
    columns: columns.slice(0, 10),
    total: readTotal(payload),
  };
}

export function columnLabel(key: string): string {
  if (COLUMN_LABELS[key]) return COLUMN_LABELS[key];
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/);
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function rawText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** Testo completo, usato per ricerca e tooltip. */
export function cellTitle(value: unknown, column = ""): string {
  const text = rawText(value);
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

export function formatCell(value: unknown, column = ""): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sì" : "No";

  if (typeof value === "number") {
    if (!Number.isFinite(value)) return String(value);
    const looksLikeCode = /(^id$|Id$|_id$|code|ean|barcode|sku|number|codice)/i.test(column);
    if (looksLikeCode || Number.isInteger(value) === false) {
      return looksLikeCode ? String(value) : new Intl.NumberFormat("it-IT", { maximumFractionDigits: 2 }).format(value);
    }
    return new Intl.NumberFormat("it-IT").format(value);
  }

  if (Array.isArray(value)) {
    return value.length === 0 ? "—" : `${value.length} ${value.length === 1 ? "elemento" : "elementi"}`;
  }

  if (isRecord(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) return "—";
    return `{ ${keys.slice(0, 3).join(", ")}${keys.length > 3 ? "…" : ""} }`;
  }

  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) {
      return new Intl.DateTimeFormat("it-IT", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    }
  }

  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

function describeError(status: number, fallback?: string): string {
  switch (status) {
    case 0:
      return fallback
        ? `Proxy locale non raggiungibile (${fallback}).`
        : "Proxy locale non raggiungibile.";
    case 400:
      return "La richiesta è incompleta: manca un parametro che non è ancora stato mappato.";
    case 401:
      return "Sessione non valida o scaduta. Apri MagicStore con l'estensione attiva e riprova.";
    case 403:
      return "Questo utente non ha accesso a questo elenco.";
    case 404:
      return "Questo elenco non è disponibile nell'ambiente attuale.";
    case 429:
      return "Troppe richieste in poco tempo. Attendi qualche secondo e riprova.";
    default:
      if (status >= 500) return "MagicStore ha risposto con un errore interno. Riprova tra poco.";
      return `Non è stato possibile caricare i dati (errore ${status}).`;
  }
}

/**
 * Prova in ordine gli endpoint candidati e mostra il primo che restituisce
 * un elenco leggibile. Spezza le catene su 401/403, dove insistere è inutile.
 */
export function useResource(enabled: boolean, candidates: ResourceCandidate[]) {
  const key = JSON.stringify(candidates);
  const latest = useRef(candidates);
  latest.current = candidates;

  const [state, setState] = useState<ResourceState>(EMPTY);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!enabled) {
      setState(EMPTY);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setState((previous) => ({
      phase: "loading",
      data: previous.data,
      message: null,
      status: null,
    }));

    (async () => {
      let lastStatus: number | null = null;
      let lastMessage: string | null = null;

      for (const candidate of latest.current) {
        const result = await callApi(candidate.path, {
          method: candidate.method || "GET",
          query: candidate.query,
          body: candidate.body === undefined ? undefined : JSON.stringify(candidate.body),
          signal: controller.signal,
        });

        if (cancelled) return;

        if (result.ok && isTabularPayload(result.data)) {
          const table = toTable(result.data);
          setState({
            phase: table.rows.length > 0 ? "ready" : "empty",
            data: table,
            message: table.rows.length > 0 ? null : "La risposta non contiene righe.",
            status: result.status,
          });
          return;
        }

        lastStatus = result.status;
        lastMessage = describeError(result.status, result.error);
        if (result.status === 401 || result.status === 403) break;
      }

      setState({
        phase: lastStatus && lastStatus >= 400 ? "error" : "empty",
        data: null,
        message: lastMessage ?? "Nessun dato disponibile.",
        status: lastStatus,
      });
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [enabled, key, tick]);

  return { state, refresh };
}
