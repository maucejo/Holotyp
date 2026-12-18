import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NoteExtractor } from "../../src/extraction/note-extractor.ts";
import { WasmSyntaxParser } from "../../src/parser/wasm-parser.ts";

export const syntaxParser = WasmSyntaxParser.fromFile(
  new URL("../../src/parser/typst-parser.wasm", import.meta.url),
);
export const parser = new NoteExtractor(syntaxParser);

export { note } from "./note.ts";

const root = join(import.meta.dirname, "../fixtures/documents");

/** Typst files of a fixture folder, without the package configuration. */
export function fixtures(folder: "valid" | "invalid"): { path: string; source: string }[] {
  return readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".typ") && path !== "pkm.typ")
    .sort()
    .map((path) => ({ path, source: readFileSync(join(root, folder, path), "utf8") }));
}

export function codes(source: string): string[] {
  return parser.parse(source).diagnostics.map(({ code }) => code);
}
