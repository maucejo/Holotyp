import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { WorkspaceService, type Workspace } from "../../src/application/workspace-service.ts";
import { codes, note, parser } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "") => note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"` });
const engine = new WorkspaceService({
  parserPath: new URL("../../src/parser/typst-parser.wasm", import.meta.url),
});

async function open(files: Record<string, string>): Promise<Workspace> {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  const workspace = await engine.open(root);
  onTestFinished(async () => {
    await workspace.close();
    rmSync(root, { recursive: true, force: true });
  });
  await workspace.index.updateAll();
  return workspace;
}

const apply = (source: string, { offset, text }: { offset: number; text: string }) =>
  source.slice(0, offset) + text + source.slice(offset);

test("notes that would create a cycle are not candidates", async () => {
  const { composition } = await open({
    "a.typ": simple(10),
    "b.typ": simple(2, `#transclude("${uuid(10)}")`),
    "c.typ": simple(3, `#embed("${uuid(2)}")`),
    "d.typ": simple(4),
    "e.typ": simple(5),
    "f.typ": simple(5),
  });
  const paths = (path: string) => composition.candidates(path).map((item) => item.path);
  expect(paths("a.typ")).toEqual(["d.typ"]);
  expect(paths("b.typ")).toEqual(["d.typ", "a.typ"]);
  expect(paths("new.typ")).toEqual(["b.typ", "c.typ", "d.typ", "a.typ"]);
});

test("parts of a note, with anchors to add", async () => {
  const { composition } = await open({});
  const source = simple(1, [
    '#anchor("method")\n= Method',
    "= Método: été",
    '#anchor("result")[Text]',
    "== Method",
    "= 数学",
    "= 数学",
  ].join("\n\n"));
  const parts = composition.parts(source);
  expect(parts.map(({ kind, anchor, level, edit }) => [kind, anchor, level, edit !== undefined])).toEqual([
    ["section", "method", 1, false],
    ["section", "metodo-ete", 1, true],
    ["fragment", "result", undefined, false],
    ["section", "method-2", 2, true],
    ["section", "section", 1, true],
    ["section", "section-2", 1, true],
  ]);
  const edited = apply(source, parts[3]!.edit!);
  expect(codes(edited)).toEqual([]);
  expect(parser.parse(edited).sections[2]).toMatchObject({ anchor: "method-2", title: "Method" });
});

describe("insertion", () => {
  const target = async (body = "= A\n\n== B") => {
    const workspace = await open({ "a.typ": simple(1, body) });
    return { composition: workspace.composition, item: workspace.notes.get("a.typ")! };
  };
  const call = `#transclude("${uuid(1)}"`;
  const header = '#import "/pkm.typ": *\n\n#note(\n  id: "x",\n)\n\n#show: theme.with(\n  toc: true,\n)';

  // `|` is the cursor.
  test.each([
    ["blank line", "= T\n\n|\n\nText\n", `= T\n\n${call}, offset: 1)\n\nText\n`],
    ["blank line next to a paragraph", "Text\n|\n", `Text\n\n${call})\n`],
    ["end of the file", "Text|", `Text\n\n${call})\n`],
    ["empty file", "|", `${call})\n`],
    ["paragraph", "One\nt|wo\nthree\n\nFour\n", `One\ntwo\nthree\n\n${call})\n\nFour\n`],
    ["paragraph before a heading", "One|\n= T\n", `One\n\n${call})\n\n= T\n`],
    ["heading", "== T|itle\nText\n", `== Title\n\n${call}, offset: 2)\n\nText\n`],
    ["code block", "```\na\n|\nb\n```\n\nText\n", `\`\`\`\na\n\nb\n\`\`\`\n\n${call})\n\nText\n`],
    ["before the declaration", `|${header}\n\nText\n`, `${header}\n\n${call})\n\nText\n`],
    ["inside the declaration", `${header.replace("id:", "|id:")}\n\n= T\n`, `${header}\n\n${call})\n\n= T\n`],
  ])("%s", async (_, text, expected) => {
    const { composition, item } = await target();
    const source = text.replace("|", "");
    const edit = composition.insert(source, text.indexOf("|"), { note: item, mode: "transclude" });
    expect(apply(source, edit)).toBe(expected);
  });

  test("level of the headings", async () => {
    const { composition, item } = await target("== A\n\n=== B");
    const [a, b] = composition.parts(simple(1, '#anchor("a")\n== A\n\n#anchor("b")\n=== B'));
    const insert = (part: typeof a, mode: "transclude" | "embed" = "transclude") =>
      composition.insert("= One\n\n== Two\n", 15, { note: item, mode, ...(part && { part }) }).text.trim();
    expect(insert(undefined)).toBe(`${call}, offset: 1)`);
    expect(insert(a)).toBe(`${call}, anchor: "a", offset: 1)`);
    expect(insert(b)).toBe(`${call}, anchor: "b")`);
    expect(insert(a, "embed")).toBe(`#embed("${uuid(1)}", anchor: "a")`);
  });
});

test("inclusions follow the parts included", async () => {
  const { composition } = await open({
    "report.typ": simple(1, `#transclude("${uuid(2)}", anchor: "one")\n\n#embed("${uuid(4)}")`),
    "b.typ": simple(2, `#anchor("one")\n= One\n#embed("${uuid(3)}")\n\n= Two\n#embed("${uuid(4)}")`),
    "c.typ": simple(3),
    "d.typ": simple(4),
  });
  const [one, whole] = composition.includes("report.typ");
  expect(one).toMatchObject({ path: "b.typ", title: "Note 2", part: "One" });
  expect(whole).toEqual({ path: "d.typ", title: "Note 4", key: uuid(4) });
  expect(composition.includes("b.typ")).toHaveLength(2);
  expect(composition.includes("b.typ", one!.range).map(({ path }) => path)).toEqual(["c.typ"]);

  const origins = (path: string) =>
    composition.includedIn(path).flatMap((item) => [
      item.path,
      ...composition.includedIn(item.path, item.range).map(({ path: next }) => `> ${next}`),
    ]);
  expect(origins("c.typ")).toEqual(["b.typ", "> report.typ"]);
  // The second section of `b.typ` is not in the report.
  expect(origins("d.typ")).toEqual(["b.typ", "report.typ"]);
  expect(composition.includedIn("b.typ")[0]).toMatchObject({ path: "report.typ", part: "One" });
});
