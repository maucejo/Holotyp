import { globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { expect, test } from "vitest";
import { noteLanguages } from "../src/application/initialize-base.ts";

const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort();

test("the views, and nothing else in the code, are translated", () => {
  const texts = new Set<string>();
  for (const path of globSync("src/**/*.ts", { cwd: root }).map((item) => item.replaceAll("\\", "/"))) {
    const calls = [...read(path).matchAll(/l10n\.t\(\s*("(?:[^"\\]|\\.)*")?/g)];
    if (calls.length > 0) expect(path.startsWith("src/views/"), `${path}: only views are translated`).toBe(true);
    for (const [, text] of calls) {
      expect(text, `${path}: literal text`).toBeDefined();
      texts.add(JSON.parse(text!) as string);
    }
  }
  const bundles = globSync("l10n/bundle.l10n.*.json", { cwd: root }).map((item) => item.replaceAll("\\", "/")).sort();
  expect(bundles).toEqual(
    ["de", "es", "fr", "it", "pt-br", "ru", "zh-cn"].map((locale) => `l10n/bundle.l10n.${locale}.json`),
  );
  for (const bundle of bundles) {
    const translations: Record<string, string> = JSON.parse(read(bundle));
    expect(Object.keys(translations).sort(), bundle).toEqual([...texts].sort());
    for (const [text, translation] of Object.entries(translations)) {
      expect(placeholders(translation), `${bundle}: ${text}`).toEqual(placeholders(text));
      expect(translation.trim(), `${bundle}: ${text}`).not.toBe("");
    }
  }
});

test("names of views and commands are translated", () => {
  const manifest = read("package.json");
  const keys = [...manifest.matchAll(/"%([\w.]+)%"/g)].map(([, key]) => key!).sort();
  const english: Record<string, string> = JSON.parse(read("package.nls.json"));
  expect(Object.keys(english).sort()).toEqual(keys);
  const files = globSync("package.nls.*.json", { cwd: root }).sort();
  expect(files).toEqual(["de", "es", "fr", "it", "pt-br", "ru", "zh-cn"].map((locale) => `package.nls.${locale}.json`));
  for (const file of files) {
    const translations: Record<string, string> = JSON.parse(read(file));
    expect(Object.keys(translations).sort(), file).toEqual(keys);
    for (const [key, translation] of Object.entries(translations)) {
      // Links of welcome messages run the same commands.
      const commands = (text: string) => (text.match(/\(command:[\w.]+\)/g) ?? []).sort();
      expect(commands(translation), `${file}: ${key}`).toEqual(commands(english[key]!));
      expect(translation.trim(), `${file}: ${key}`).not.toBe("");
    }
  }
});

test("the words displayed in notes exist in every language", () => {
  const keys = (value: unknown, prefix = ""): string[] =>
    typeof value === "object" && value !== null
      ? Object.entries(value).flatMap(([key, item]) => [prefix + key, ...keys(item, `${prefix}${key}.`)])
      : [];
  const files = globSync("packages/pkm/src/i18n/*.json", { cwd: root }).map((item) => basename(item, ".json"));
  expect(files.sort()).toEqual([...noteLanguages].sort());
  expect(read("packages/pkm/src/style.typ")).toContain(
    `#let _languages = (${noteLanguages.map((code) => `"${code}"`).join(", ")})`,
  );
  const english = keys(JSON.parse(read("packages/pkm/src/i18n/en.json"))).sort();
  for (const code of noteLanguages) {
    expect(keys(JSON.parse(read(`packages/pkm/src/i18n/${code}.json`))).sort(), code).toEqual(english);
  }
});

test("every placeholder of the graph view is provided", () => {
  const names = [...read("src/views/graph-texts.ts").matchAll(/^ {4}(\w+): /gm)].map(([, name]) => name);
  const others = ["source", "style", "script", "initialScope", "texts", "language"];
  for (const [, name] of read("src/webview/graph.html").matchAll(/\{\{(\w+)\}\}/g)) {
    expect([...names, ...others]).toContain(name);
  }
});
