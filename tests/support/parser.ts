import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { NoteExtractor } from "../../src/extraction/note-extractor.ts";
import { WasmSyntaxParser } from "../../src/parser/wasm-parser.ts";

export const syntaxParser = WasmSyntaxParser.fromFile(
  new URL("../../src/parser/typst-parser.wasm", import.meta.url),
);
export const parser = new NoteExtractor(syntaxParser);

const root = join(import.meta.dirname, "../fixtures/documents");

/** Typst files of a fixture folder, without the package configuration. */
export function fixtures(folder: "valid" | "invalid"): { path: string; source: string }[] {
  return readdirSync(join(root, folder), { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".typ") && path !== "pkm.typ")
    .sort()
    .map((path) => ({ path, source: readFileSync(join(root, folder, path), "utf8") }));
}

/** A note whose declaration has the given additional or replaced arguments. */
export function note(body: string, args: Record<string, string> = {}): string {
  const all = {
    "schema-version": "1",
    id: '"3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c"',
    title: '"Title"',
    type: '"concept"',
    status: '"draft"',
    created: "datetime(year: 2026, month: 12, day: 18)",
    ...args,
  };
  const list = Object.entries(all).map(([name, value]) => `  ${name}: ${value},\n`);
  return `#import "/pkm.typ": *\n\n#note(\n${list.join("")})\n\n${body}\n`;
}

export function codes(source: string): string[] {
  return parser.parse(source).diagnostics.map(({ code }) => code);
}
