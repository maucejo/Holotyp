import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { WorkspaceService, type Workspace } from "../../src/application/workspace-service.ts";
import { note } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "", args: Record<string, string> = {}) =>
  note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });
const include = (n: number, anchor?: string) =>
  `#transclude("${uuid(n)}"${anchor === undefined ? "" : `, anchor: "${anchor}"`})`;
const engine = new WorkspaceService({
  parserPath: new URL("../../src/parser/typst-parser.wasm", import.meta.url),
  clock: { today: () => ({ year: 2026, month: 12, day: 26 }) },
});
const reviewsFile = ".pkm/reviews.json";

async function open(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
  const write = (path: string, content: string | Uint8Array) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  for (const [path, content] of Object.entries(files)) write(path, content);
  const workspace: Workspace = await engine.open(root);
  onTestFinished(async () => {
    await workspace.close();
    rmSync(root, { recursive: true, force: true });
  });
  await workspace.index.updateAll();
  return {
    ...workspace,
    write,
    exists: (path: string) => existsSync(join(root, path)),
    read: (path: string) => readFileSync(join(root, path), "utf8"),
    /** Parts to read again, after some files have changed. */
    async after(changes: Record<string, string | Uint8Array>, document = "report.typ") {
      for (const [path, content] of Object.entries(changes)) write(path, content);
      await workspace.index.updateAll();
      return (await workspace.reviews.status(document))?.outdated.map(({ key, state }) => `${state} ${key.slice(-14).replace(/^.*?0*(\d+)(#|$)/, "$1$2")}`);
    },
  };
}

test("a document that has never been marked is not tracked", async () => {
  const { reviews, exists, after } = await open({ "report.typ": simple(1, include(2)), "a.typ": simple(2, "Text") });
  expect(await reviews.status("report.typ")).toBeUndefined();
  expect(await after({ "a.typ": simple(2, "Other") })).toBeUndefined();
  expect(await reviews.outdated()).toEqual([]);
  expect(exists(reviewsFile)).toBe(false);
});

test("changes are reported until the document is marked again", async () => {
  const base = await open({ "report.typ": simple(1, include(2)), "a.typ": simple(2, "Text") });
  expect(await base.reviews.mark("report.typ", "0123456789abcdef")).toBe(1);
  expect(await base.reviews.status("report.typ")).toMatchObject({ reviewed: "2026-12-26", commit: "0123456789abcdef", outdated: [] });
  expect(await base.after({ "a.typ": simple(2, "Other") })).toEqual(["changed 2"]);
  expect((await base.dashboard.summary()).review.documents.map(({ document }) => document.path)).toEqual(["report.typ"]);
  // Back to what was reviewed.
  expect(await base.after({ "a.typ": simple(2, "Text") })).toEqual([]);
  expect(await base.after({ "a.typ": simple(2, "Other") })).toEqual(["changed 2"]);
  await base.reviews.mark("report.typ");
  expect(await base.after({})).toEqual([]);
  expect((await base.reviews.status("report.typ"))!.commit).toBeUndefined();
  // Moving files changes nothing.
  base.write("a.typ", "");
  expect(await base.after({ "folder/a.typ": simple(2, "Other") })).toEqual([]);
  // An archived document is finished.
  expect(await base.after({ "folder/a.typ": simple(2, "New"), "report.typ": simple(1, include(2), { status: '"archived"' }) })).toEqual(["changed 2"]);
  expect(await base.reviews.outdated()).toEqual([]);
});

test("only the parts included matter, at every level", async () => {
  const sections = (one: string, two: string) =>
    simple(2, `Start\n\n#anchor("one")\n= One\n${one}\n\n#anchor("two")\n= Two\n${two}`);
  const base = await open({
    "report.typ": simple(1, include(2, "one")),
    "a.typ": sections(include(3, "f"), include(4)),
    "b.typ": simple(3, 'Before\n\n#anchor("f")[Fragment]'),
    "c.typ": simple(4, "Text"),
  });
  expect(await base.reviews.mark("report.typ")).toBe(2);
  expect(Object.keys(JSON.parse(base.read(reviewsFile)).documents[uuid(1)].parts)).toEqual([`${uuid(2)}#one`, `${uuid(3)}#f`]);
  expect(await base.after({ "a.typ": sections(include(3, "f"), "Other"), "c.typ": simple(4, "Other") })).toEqual([]);
  expect(await base.after({ "b.typ": simple(3, 'Changed\n\n#anchor("f")[Fragment]') })).toEqual([]);
  // The change is reported where it is made, not in the part that includes it.
  expect(await base.after({ "b.typ": simple(3, 'Before\n\n#anchor("f")[Other]') })).toEqual(["changed 3#f"]);
  // A new inclusion changes the part that contains it. A removed one is a change of the document.
  expect(await base.after({ "a.typ": sections(`${include(3, "f")} ${include(4)}`, "") })).toEqual(["changed 2#one", "changed 3#f", "added 4"]);
  expect(await base.after({ "report.typ": simple(1, "Nothing") })).toEqual([]);
  // The anchor has disappeared: it is a broken inclusion, reported by the validation.
  expect(await base.after({ "report.typ": simple(1, include(2, "one")), "a.typ": simple(2) })).toEqual([]);
});

describe("differences that do not change the content", () => {
  const text = "One two.\n\n= Title\n- a\n  - b\n\n$ x + y $ `a  b` #f(1, 2)";
  test.each<[string, string, Record<string, string>?]>([
    ["comments", "One /* c */ two. // d\n\n// e\n\n= Title\n- a\n  - b\n\n$ x + y $ `a  b` #f(1, /* c */ 2)"],
    ["line breaks and spaces", "One\ntwo.\n\n\n\n=   Title\n- a\n    - b\n\n$ x  +\ny $ `a  b` #f(1,2)\n\n"],
    ["ends of lines", text.replaceAll("\n", "\r\n")],
    ["anchor of a section", text.replace("= Title", '#anchor("t")\n= Title')],
    ["metadata", text, { tags: '("new",)', status: '"stable"' }],
    ["presentation", `#show: theme\n\n${text}`],
  ])("%s", async (_, body, args) => {
    const base = await open({ "report.typ": simple(1, include(2)), "a.typ": simple(2, text) });
    await base.reviews.mark("report.typ");
    expect(await base.after({ "a.typ": simple(2, body, args) })).toEqual([]);
  });

  test.each([
    ["a word", text.replace("One", "Two")],
    ["paragraphs", text.replace("One two", "One\n\ntwo")],
    ["words that are joined", text.replace("One two", "Onetwo")],
    ["level of a list", text.replace("  - b", "- b")],
    ["level of a heading", text.replace("= Title", "== Title")],
    ["display of an equation", text.replace("$ x + y $", "$x + y$")],
    ["spaces in raw text", text.replace("a  b", "a b")],
    ["code", text.replace("1, 2", "1, 3")],
  ])("but not: %s", async (_, body) => {
    const base = await open({ "report.typ": simple(1, include(2)), "a.typ": simple(2, text) });
    await base.reviews.mark("report.typ");
    expect(await base.after({ "a.typ": simple(2, body) })).toEqual(["changed 2"]);
  });
});

test("files read by a part", async () => {
  const body = '#anchor("s")\n= S\n#image("fig.png") #resource-link("doc.pdf")[PDF]\n\n= Other\n#csv("data.csv")';
  const base = await open({
    "report.typ": simple(1, include(2, "s")), "notes/a.typ": simple(2, body), "notes/doc.pdf": "a", "notes/data.csv": "a",
  });
  base.write("notes/fig.png", new Uint8Array([0xff, 1]));
  expect(await base.reviews.files("report.typ")).toEqual(["report.typ", "notes/a.typ", "notes/fig.png"]);
  await base.reviews.mark("report.typ");
  expect(base.reviews.dependsOn("notes/fig.png")).toBe(true);
  expect(base.reviews.dependsOn("notes/data.csv")).toBe(false);
  expect(await base.after({ "notes/doc.pdf": "bc", "notes/data.csv": "bc" })).toEqual([]);
  // Bytes that are both invalid as text.
  expect(await base.after({ "notes/fig.png": new Uint8Array([0xfe, 1, 2]) })).toEqual(["changed 2#s"]);
  rmSync(join(base.root, "notes/fig.png"));
  expect(await base.after({})).toEqual(["changed 2#s"]);
});

test("the file is stable, and keeps the reviews of unknown documents", async () => {
  const base = await open({
    "report.typ": simple(1, `${include(4)} ${include(3)}`), "other.typ": simple(2, include(3)),
    "a.typ": simple(3), "b.typ": simple(4),
  });
  const unknown = { reviewed: "2026-01-01", parts: {} };
  base.write(reviewsFile, JSON.stringify({ version: 1, documents: { [uuid(9)]: unknown } }));
  await base.reviews.mark("other.typ");
  await base.reviews.mark("report.typ");
  const { documents } = JSON.parse(base.read(reviewsFile));
  expect(Object.keys(documents)).toEqual([uuid(1), uuid(2), uuid(9)]);
  expect(Object.keys(documents[uuid(1)].parts)).toEqual([uuid(3), uuid(4)]);
  expect(documents[uuid(9)]).toEqual(unknown);
  const before = base.read(reviewsFile);
  await base.reviews.mark("report.typ");
  expect(base.read(reviewsFile)).toBe(before);
});

test.each([
  ["<<<<<<< HEAD\n{}", /merge conflict/],
  ['{ "version": 2, "documents": {} }', /newer version/],
  [`{ "version": 1, "documents": { "${uuid(1)}": { "parts": {} } } }`, /expected content/],
  ["[]", /expected content/],
])("a file that cannot be read is reported and never overwritten: %s", async (content, message) => {
  const base = await open({ "report.typ": simple(1, include(2)), "a.typ": simple(2) });
  expect(await base.reviews.problem()).toBeUndefined();
  base.write(reviewsFile, content);
  expect(await base.reviews.problem()).toMatch(message);
  expect(await base.reviews.status("report.typ")).toBeUndefined();
  expect((await base.dashboard.summary()).review.documents).toEqual([]);
  await expect(base.reviews.mark("report.typ")).rejects.toThrow(message);
  expect(base.read(reviewsFile)).toBe(content);
});

test("what cannot be marked", async () => {
  const base = await open({ "a.typ": simple(1), "b.typ": simple(2, include(1)), "c.typ": simple(2, include(1)) });
  await expect(base.reviews.mark("a.typ")).rejects.toThrow(/includes no other note/);
  await expect(base.reviews.mark("b.typ")).rejects.toThrow(/same identifier/);
  await expect(base.reviews.mark("none.typ")).rejects.toThrow(/not a note/);
  expect(base.exists(reviewsFile)).toBe(false);
});
