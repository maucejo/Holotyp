import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { initializeBase, isKnowledgeBase, withLanguage } from "../../src/application/initialize-base.ts";
import { positionsIn } from "../../src/extension/positions.ts";

const repository = join(import.meta.dirname, "../..");

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "holotyp-"));
  onTestFinished(() => rmSync(path, { recursive: true }));
  return path;
}

function baseFiles(): string {
  const source = folder();
  cpSync(join(repository, "base"), source, { recursive: true });
  cpSync(join(repository, "templates"), join(source, "templates"), { recursive: true });
  cpSync(join(repository, "packages/pkm/lib.typ"), join(source, "packages/pkm/lib.typ"));
  cpSync(join(repository, "packages/pkm/src"), join(source, "packages/pkm/src"), { recursive: true });
  return source;
}

test("a new base", async () => {
  const root = folder();
  expect(await isKnowledgeBase(root)).toBe(false);
  const created = await initializeBase(root, baseFiles());
  expect(created).toEqual([
    "packages/pkm/lib.typ",
    "packages/pkm/src/content.typ",
    ...["de", "en", "es", "fr", "it", "pt", "ru", "zh"].map((code) => `packages/pkm/src/i18n/${code}.json`),
    "packages/pkm/src/icons/LICENSE",
    ...["important", "info", "proof", "question", "tip", "warning"].map((name) => `packages/pkm/src/icons/${name}.svg`),
    "packages/pkm/src/manifest.typ",
    "packages/pkm/src/style.typ",
    "packages/pkm/src/theme.typ",
    "templates/composite.typ",
    "templates/note.typ",
    ".pkm/.gitignore",
    "pkm.typ",
  ]);
  expect(await isKnowledgeBase(root)).toBe(true);
  expect(await initializeBase(root, baseFiles())).toEqual([]);
});

test("existing files are kept, and two versions of the package are not mixed", async () => {
  const root = folder();
  mkdirSync(join(root, "packages/pkm"), { recursive: true });
  writeFileSync(join(root, "packages/pkm/lib.typ"), "// other version");
  writeFileSync(join(root, "pkm.typ"), "// mine");
  await initializeBase(root, baseFiles());
  expect(readFileSync(join(root, "pkm.typ"), "utf8")).toBe("// mine");
  expect(readFileSync(join(root, "packages/pkm/lib.typ"), "utf8")).toBe("// other version");
  expect(existsSync(join(root, "packages/pkm/src"))).toBe(false);
  expect(existsSync(join(root, "templates/note.typ"))).toBe(true);
});

test("positions", () => {
  const at = positionsIn("é\r\nb\rc\n");
  expect([0, 1, 3, 4, 5, 6, 7, 99].map(at).map(({ line, character }) => [line, character])).toEqual([
    [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [2, 1], [3, 0], [3, 0],
  ]);
});

test("language of a new base", () => {
  const configuration = '#let (note, theme) = setup(\n  lang: "en",\n)';
  expect(withLanguage(configuration, "de")).toContain('lang: "de",');
  expect(withLanguage(configuration, "zh-cn")).toContain('lang: "zh",');
  expect(withLanguage(configuration, "pt-br")).toContain('lang: "pt",');
  expect(withLanguage(configuration, "ja")).toBe(configuration);
});
