import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort();

test("the graph view, and nothing else, is translated into French", () => {
  const texts = new Set<string>();
  for (const path of globSync("src/**/*.ts", { cwd: root }).map((item) => item.replaceAll("\\", "/"))) {
    const calls = [...read(path).matchAll(/l10n\.t\(\s*("(?:[^"\\]|\\.)*")?/g)];
    if (calls.length > 0) expect(["src/views/graph.ts", "src/views/graph-texts.ts"]).toContain(path);
    for (const [, text] of calls) {
      expect(text, `${path}: literal text`).toBeDefined();
      texts.add(JSON.parse(text!) as string);
    }
  }
  const translations: Record<string, string> = JSON.parse(read("l10n/bundle.l10n.fr.json"));
  expect(Object.keys(translations).sort()).toEqual([...texts].sort());
  for (const [text, translation] of Object.entries(translations)) {
    expect(placeholders(translation), text).toEqual(placeholders(text));
  }
});

test("every placeholder of the graph view is provided", () => {
  const names = [...read("src/views/graph-texts.ts").matchAll(/^ {4}(\w+): /gm)].map(([, name]) => name);
  const others = ["source", "style", "script", "initialScope", "texts", "language"];
  for (const [, name] of read("src/webview/graph.html").matchAll(/\{\{(\w+)\}\}/g)) {
    expect([...names, ...others]).toContain(name);
  }
});
