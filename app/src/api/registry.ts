import type { Registry } from "./types";

let cache: Registry | null = null;

export async function loadRegistry(): Promise<Registry> {
  if (cache) return cache;

  const response = await fetch(`${import.meta.env.BASE_URL}endpoints.json`, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      `Impossibile caricare endpoints.json (${response.status}). Esegui "npm run docs" nella radice del progetto.`
    );
  }

  cache = (await response.json()) as Registry;
  return cache;
}
