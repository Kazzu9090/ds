import type { CollectorHealth, Summary } from "./types";

export async function fetchSummary(days = 1): Promise<Summary> {
  const response = await fetch(`/__collector/summary?days=${days}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Collector non disponibile (HTTP ${response.status})`);
  return (await response.json()) as Summary;
}

export async function fetchCollectorHealth(): Promise<CollectorHealth> {
  const response = await fetch("/__collector/health", { cache: "no-store" });
  if (!response.ok) throw new Error(`Collector non disponibile (HTTP ${response.status})`);
  return (await response.json()) as CollectorHealth;
}
