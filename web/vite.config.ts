import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { defineConfig } from "vite";

const outDir = resolve("backend/dist/web");

// Ressources texte servies compressées : le build génère un voisin .gz que
// le backend sert directement, sans reconversion ni allocation au démarrage.
const compressible = new Set([
  ".css",
  ".js",
  ".mjs",
  ".html",
  ".svg",
  ".txt",
  ".json",
  ".map",
  ".xml",
]);

function gzipAssets(directory: string) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      gzipAssets(full);
      continue;
    }
    if (!compressible.has(extname(entry.name))) continue;
    const data = readFileSync(full);
    const compressed = gzipSync(data, { level: 9 });
    if (compressed.length < data.length) {
      writeFileSync(full + ".gz", compressed);
    }
  }
}

export default defineConfig({
  root: "web",
  build: { outDir, emptyOutDir: true, sourcemap: false },
  plugins: [
    {
      name: "pdfjs-assets",
      apply: "build",
      writeBundle() {
        const source = resolve("node_modules/pdfjs-dist");
        const destination = join(outDir, "assets/vendor/pdfjs");
        mkdirSync(destination, { recursive: true });
        for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"]) {
          copyFileSync(
            join(source, "legacy/build", file),
            join(destination, file),
          );
        }
        copyFileSync(join(source, "LICENSE"), join(destination, "LICENSE"));
        for (const directory of ["cmaps", "standard_fonts", "wasm", "iccs"]) {
          cpSync(join(source, directory), join(destination, directory), {
            recursive: true,
          });
        }
      },
      closeBundle() {
        gzipAssets(outDir);
      },
    },
  ],
});
