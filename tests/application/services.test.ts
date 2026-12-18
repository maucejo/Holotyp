import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { WorkspaceService, type Workspace } from "../../src/application/workspace-service.ts";
import { fixtureRoot } from "../support/base.ts";
import { note } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "", args: Record<string, string> = {}) =>
  note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });

let nextId = 100;
const engine = new WorkspaceService({
  parserPath: new URL("../../src/parser/typst-parser.wasm", import.meta.url),
  clock: { today: () => ({ year: 2026, month: 12, day: 18 }) },
  ids: { uuid: () => uuid(nextId++) },
});

async function open(files: Record<string, string>): Promise<Workspace> {
  const root = mkdtempSync(join(tmpdir(), "tessera-"));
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

const paths = (notes: { path: string }[]) => notes.map(({ path }) => path);

test("the fixture base, from opening to closing", async () => {
  const root = mkdtempSync(join(tmpdir(), "tessera-"));
  cpSync(join(fixtureRoot, "valid"), root, { recursive: true });
  const workspace = await engine.open(root);
  expect(workspace.notes.list()).toEqual([]);
  const update = workspace.index.updateAll();
  await workspace.close();
  expect((await update).updated).toHaveLength(5);

  const reopened = await engine.open(root);
  expect(reopened.notes.list()).toHaveLength(5);
  expect(paths(reopened.graph.dependencies("publications/synthesis.typ"))).toEqual([
    "notes/complex-gaussian-processes.typ",
    "notes/complex-kernels.typ",
  ]);
  expect(await reopened.validation.base()).toEqual(new Map());
  await reopened.close();
  rmSync(root, { recursive: true });
  await expect(engine.open(root)).rejects.toThrow();
});

describe("links and graphs", () => {
  const files = {
    "a.typ": simple(1, `#note-ref("${uuid(2)}", anchor: "s") #note-link("${uuid(1)}") #citation("k") #note-ref("${uuid(9)}")`),
    "b.typ": simple(2, `#anchor("s")\n= S\n#embed("${uuid(3)}")`),
    "c.typ": simple(3, `#transclude("${uuid(4)}")`),
    "d.typ": simple(4),
    "e.typ": simple(5, `#note-ref("${uuid(5)}")`),
  };

  test("backlinks and outgoing links", async () => {
    const { links } = await open(files);
    expect(links.backlinks("b.typ").map(({ from, reference }) => [from.path, reference])).toEqual([
      ["a.typ", expect.objectContaining({ kind: "ref", anchor: "s" })],
    ]);
    // Neither links to itself nor inclusions are backlinks.
    expect(links.backlinks("a.typ")).toEqual([]);
    expect(links.backlinks("c.typ")).toEqual([]);
    expect(links.backlinks("unknown.typ")).toEqual([]);
    expect(
      links.outgoing("a.typ").map(({ target }) => target && (target.found ? target.note.path : target.reason)),
    ).toEqual(["b.typ", "a.typ", undefined, "not-found"]);
  });

  test("dependencies and dependents", async () => {
    const { graph } = await open(files);
    expect(paths(graph.dependencies("b.typ"))).toEqual(["c.typ"]);
    expect(paths(graph.dependencies("b.typ", { recursive: true }))).toEqual(["c.typ", "d.typ"]);
    expect(paths(graph.dependents("d.typ", { recursive: true }))).toEqual(["c.typ", "b.typ"]);
    expect(graph.dependencies("a.typ")).toEqual([]);
  });

  test("circular inclusions", async () => {
    const { graph } = await open({
      "a.typ": simple(1, `#embed("${uuid(2)}")`),
      "b.typ": simple(2, `#embed("${uuid(1)}")`),
    });
    expect(paths(graph.dependencies("a.typ", { recursive: true }))).toEqual(["b.typ"]);
  });

  test("orphans", async () => {
    const { graph } = await open(files);
    expect(paths(graph.orphans())).toEqual(["e.typ"]);
  });

  test("results follow updates, including those of another window", async () => {
    const first = await open(files);
    const second = await engine.open(first.root);
    expect(second.links.backlinks("b.typ")).toHaveLength(1);
    rmSync(join(first.root, "a.typ"));
    await first.index.update(["a.typ"]);
    expect(first.links.backlinks("b.typ")).toEqual([]);
    expect(second.links.backlinks("b.typ")).toEqual([]);
    expect(second.notes.list()).toBe(second.notes.list());
    await second.close();
  });
});

describe("search", () => {
  const files = {
    "a.typ": simple(1, "La matrice hermitienne est définie positive.", { title: '"Noyaux"' }),
    "b.typ": simple(2, "Un texte.", { title: '"Matrice"', status: '"stable"', tags: '("Algèbre",)' }),
    "c.typ": simple(3, "Rien.", { aliases: '("Matrices creuses",)', type: '"project"' }),
    "d.typ": simple(4, 'A "quoted" NEAR(x) c++ l\'index', { projects: `("${uuid(3)}",)` }),
  };

  test("prefixes, diacritics and ranking", async () => {
    const { search } = await open(files);
    expect(paths(search.search("matri"))).toEqual(["b.typ", "c.typ", "a.typ"]);
    expect(paths(search.search("DEFINIE herm"))).toEqual(["a.typ"]);
    expect(search.search("itienne")).toEqual([]);
    expect(search.search("matri", { limit: 1 })).toHaveLength(1);
  });

  test("ligatures", async () => {
    const { search } = await open({ "a.typ": simple(1, "Une œuvre"), "b.typ": simple(2, "Une oeuvre") });
    expect(search.search("oeuv")).toHaveLength(2);
    expect(search.search("Œuv une")).toHaveLength(2);
  });

  test("excerpts", async () => {
    const { search } = await open(files);
    const { text, matches } = search.search("definie")[0]!.excerpt;
    expect(matches.map(({ start, end }) => text.slice(start, end))).toEqual(["définie"]);
  });

  test("filters", async () => {
    const { search } = await open(files);
    expect(paths(search.search("", { tag: "ALGÈBRE" }))).toEqual(["b.typ"]);
    expect(paths(search.search("matri", { status: "stable" }))).toEqual(["b.typ"]);
    expect(paths(search.search("matri", { type: "project" }))).toEqual(["c.typ"]);
    expect(paths(search.search("", { project: uuid(3) }))).toEqual(["d.typ"]);
    expect(search.search(" ")).toHaveLength(4);
  });

  test("operators are ordinary text", async () => {
    const { search } = await open(files);
    for (const text of ['"quoted"', 'quo"', "NEAR(x)", "c++", "l'ind", "title:x", "a AND", "NOT", "x*", "-x", "(", "^a", "\0"]) {
      expect(() => search.search(text)).not.toThrow();
    }
    expect(paths(search.search("l'ind"))).toEqual(["d.typ"]);
    expect(paths(search.search('"quoted" c++'))).toEqual(["d.typ"]);
    expect(search.search("++")).toEqual([]);
  });

  test("completion", async () => {
    const { search } = await open({
      ...files,
      "e.typ": simple(5, "", { title: '"Une matrice"' }),
      "f.typ": simple(6, "", { title: '"Hypermatrice"' }),
      "copy.typ": simple(2, "", { title: '"Matrice"' }),
    });
    expect(search.complete("mATRicé").map(({ label }) => label)).toEqual([
      "Matrices creuses", "Une matrice", "Hypermatrice",
    ]);
    expect(search.complete("", { limit: 2 })).toHaveLength(2);
  });
});

describe("note creation", () => {
  const template = (name: string) =>
    readFileSync(new URL(`../../templates/${name}.typ`, import.meta.url), "utf8");
  const templates = {
    "templates/note.typ": template("note"),
    "templates/composite.typ": template("composite"),
    "templates/broken.typ": "No declaration",
  };

  test("the note is created, valid and indexed", async () => {
    const { notes, validation, root } = await open(templates);
    expect(await notes.templates()).toEqual(Object.keys(templates).sort());
    const { path, id } = await notes.create({
      title: "  Œuvre d'été : \"noyaux\" ",
      template: "templates/note.typ",
    });
    expect(path).toBe("notes/oeuvre-d-ete-noyaux.typ");
    expect(notes.getById(id)).toMatchObject({
      path, title: "Œuvre d'été : \"noyaux\"", type: "concept", created: "2026-12-18",
    });
    expect(await validation.file(path)).toEqual([]);
    expect(existsSync(join(root, path))).toBe(true);
  });

  test("folders and existing files", async () => {
    const { notes, root } = await open({ ...templates, "notes/a.typ": "Mine." });
    const create = async (title: string, options: object = {}) =>
      (await notes.create({ title, template: "templates/note.typ", ...options })).path;
    expect(await Promise.all([create("A"), create("A")])).toEqual(
      expect.arrayContaining(["notes/a-2.typ", "notes/a-3.typ"]),
    );
    expect(readFileSync(join(root, "notes/a.typ"), "utf8")).toBe("Mine.");
    expect(await create("Idea", { type: "capture" })).toBe("inbox/idea.typ");
    expect(await create("R", { template: "templates/composite.typ" })).toBe("publications/r.typ");
    expect(await create("x", { folder: "/my/folder/" })).toBe("my/folder/x.typ");
    expect(await create("pkm", { folder: "" })).toBe("pkm-2.typ");
    expect(await create("!?")).toBe("notes/note.typ");
  });

  test.each([
    { title: " " },
    { template: "templates/absent.typ" },
    { template: "templates/broken.typ" },
    { type: "Not a type" },
    { folder: "templates" },
    { folder: "../outside" },
    { folder: ".pkm" },
  ])("refused: %j", async (options) => {
    const { notes } = await open(templates);
    await expect(
      notes.create({ title: "T", template: "templates/note.typ", ...options }),
    ).rejects.toThrow();
    expect(notes.list()).toEqual([]);
  });
});
