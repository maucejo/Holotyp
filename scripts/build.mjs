// Bundles the extension and gathers the files it needs in `dist/`.
import { cpSync, rmSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist", { recursive: true, force: true });

await build({
  entryPoints: { extension: "src/extension/extension.ts" },
  outdir: "dist",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  platform: "node",
  // Node.js version of the oldest supported VSCode.
  target: "node22.17",
  format: "cjs",
  external: ["vscode"],
  sourcemap: true,
  logLevel: "info",
});

cpSync("src/parser/typst-parser.wasm", "dist/typst-parser.wasm");

// Files copied into a knowledge base when it is initialized.
cpSync("base", "dist/base", { recursive: true });
cpSync("templates", "dist/base/templates", { recursive: true });
for (const path of ["lib.typ", "typst.toml", "src"]) {
  cpSync(`packages/pkm/${path}`, `dist/base/packages/pkm/${path}`, { recursive: true });
}
