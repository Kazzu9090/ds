/**
 * Genera MAGICSTORE_MASTER.md da docs/master.template.md + data/endpoints.json
 * e allinea i dati consumati dall'app web (app/public/endpoints.json).
 *
 * Uso:  node scripts/build-docs.mjs   (oppure npm run docs)
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFile(join(root, p), "utf8");

const data = JSON.parse(await read("data/endpoints.json"));
const template = await read("docs/master.template.md");

const GROUP_ORDER = [
  "Ricerca",
  "Prodotti",
  "Magazzino",
  "Vendite",
  "Ordini",
  "Fatturazione",
  "Organizzazione",
  "Canali web",
  "Prezzi",
  "Integrazioni",
  "Licenze",
  "Configurazione",
];

const STATUS_ORDER = [
  "VERIFICATO",
  "INDIVIDUATO",
  "DOCUMENTATO",
  "NON DISPONIBILE",
  "DA VERIFICARE",
];

const endpoints = [...data.endpoints].sort(
  (a, b) =>
    GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) ||
    a.path.localeCompare(b.path)
);

const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");

const byStatus = STATUS_ORDER.map((status) => ({
  status,
  count: endpoints.filter((e) => e.status === status).length,
}));

const byGroup = GROUP_ORDER.map((group) => ({
  group,
  count: endpoints.filter((e) => e.group === group).length,
  read: endpoints.filter((e) => e.group === group && e.method === "GET").length,
  write: endpoints.filter((e) => e.group === group && e.method !== "GET").length,
}));

const statusTable = [
  "| Stato | Endpoint |",
  "| --- | ---: |",
  ...byStatus.map((r) => `| ${r.status} | ${r.count} |`),
].join("\n");

const groupTable = [
  "| Area | Endpoint | Lettura | Scrittura |",
  "| --- | ---: | ---: | ---: |",
  ...byGroup.map((r) => `| ${r.group} | ${r.count} | ${r.read} | ${r.write} |`),
  `| **Totale** | **${endpoints.length}** | **${endpoints.filter((e) => e.method === "GET").length}** | **${endpoints.filter((e) => e.method !== "GET").length}** |`,
].join("\n");

const apiTable = [
  "| ID | Metodo | Endpoint | Area | Stato | Note |",
  "| --- | --- | --- | --- | --- | --- |",
  ...endpoints.map(
    (e) =>
      `| \`${e.id}\` | ${e.method} | \`${e.path}\` | ${e.group} | ${e.status} | ${esc(e.notes)} |`
  ),
].join("\n");

const output = template
  .replaceAll("{{VERSION}}", data.meta.version)
  .replaceAll("{{UPDATED}}", data.meta.updated)
  .replaceAll("{{TOTAL}}", String(endpoints.length))
  .replaceAll("{{BY_STATUS}}", statusTable)
  .replaceAll("{{BY_GROUP}}", groupTable)
  .replaceAll("{{API_TABLE}}", apiTable);

await writeFile(join(root, "MAGICSTORE_MASTER.md"), output, "utf8");

// dati consumati dall'app web a runtime
await mkdir(join(root, "app/public"), { recursive: true });
await writeFile(
  join(root, "app/public/endpoints.json"),
  JSON.stringify({ ...data, endpoints }, null, 2),
  "utf8"
);

console.log(
  `MAGICSTORE_MASTER.md generato: ${endpoints.length} endpoint, ${byGroup.filter((g) => g.count).length} aree.`
);
console.log(`app/public/endpoints.json aggiornato.`);
