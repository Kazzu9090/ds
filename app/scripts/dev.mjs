/**
 * Avvia in parallelo il proxy locale e il dev server Vite.
 * Nessuna dipendenza esterna e nessuna shell: su Windows i percorsi con spazi
 * (es. C:\Program Files\nodejs) non vengono più spezzati.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = join(appDir, "node_modules", "vite", "bin", "vite.js");
const proxyBin = join(appDir, "server", "proxy.mjs");

if (!existsSync(viteBin)) {
  console.error("Dipendenze mancanti. Esegui:  npm --prefix app install");
  process.exit(1);
}

const options = { cwd: appDir, stdio: "inherit", env: process.env };

console.log("Avvio MagicStore Accelerator…");

const proxy = spawn(process.execPath, [proxyBin], options);
const web = spawn(process.execPath, [viteBin], options);

let closing = false;

function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  web.kill();
  proxy.kill();
  setTimeout(() => process.exit(code), 150);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

web.on("exit", (code) => shutdown(code ?? 0));
proxy.on("exit", (code) => shutdown(code ?? 0));
