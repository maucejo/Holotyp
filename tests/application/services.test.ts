import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { LinkService } from "../../src/application/link-service.ts";
import { groupNotes } from "../../src/application/note-groups.ts";
import { SnapshotProvider } from "../../src/application/snapshot.ts";
import { WorkspaceService, type Workspace } from "../../src/application/workspace-service.ts";
import { filterNetwork, type EdgeKind, type NetworkFilter } from "../../src/graph/network.ts";
import { fixtureRoot, TestBase } from "../support/base.ts";
import { codes, note, parser, syntaxParser } from "../support/parser.ts";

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

const paths = (notes: { path: string }[]) => notes.map(({ path }) => path);

test("the fixture base, from opening to closing", async () => {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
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

describe("previews", () => {
  const target = [
    "#set text(blue)",
    `The *half-power* method, see #note-ref("${uuid(1)}") and #note-link("${uuid(1)}")[this],`,
    'follows #citation("doe", supplement: [p. 2]) for $xi << 1$. // Not displayed',
    "",
    "// Not displayed either",
    "- [ ] First #due(\"2027-01-01\")",
    "- Second",
    "",
    "```py",
    "a = 1",
    "  b = 2",
    "```",
    '#anchor("s")',
    "= Section",
    `Text of the section, #note-ref("${uuid(2)}", anchor: "s") #note-ref("${uuid(9)}").`,
    "== Subsection",
    '#anchor("f")[Content of the *fragment*.]',
  ].join("\n");
  const open2 = (reference: string, args: Record<string, string> = {}) => open({
    "a.typ": simple(1, reference),
    "b.typ": simple(2, target, { description: '"Summary"', tags: '("x",)', ...args }),
  });
  const previewOf = async ({ root, links }: Workspace) => {
    const [destination] = links.destinations(readFileSync(join(root, "a.typ"), "utf8"), "a.typ");
    return links.preview(destination!);
  };

  test("a note", async () => {
    const base = await open2(`#note-ref("${uuid(2)}")`);
    expect(await previewOf(base)).toEqual({
      path: "b.typ", title: "Note 2", type: "concept", status: "draft", tags: ["x"], description: "Summary",
      blocks: [
        { kind: "text", text: "The half-power method, see Note 1 and this, follows [doe] for xi << 1." },
        { kind: "item", text: "[ ] First" },
        { kind: "item", text: "Second" },
        { kind: "code", text: "a = 1\n  b = 2" },
        { kind: "heading", text: "Section" },
        { kind: "text", text: "Text of the section, Section …." },
        { kind: "heading", text: "Subsection" },
        { kind: "text", text: "Content of the fragment." },
      ],
    });
    // The file has just been deleted.
    rmSync(join(base.root, "b.typ"));
    expect(await previewOf(base)).toMatchObject({ title: "Note 2", blocks: [] });
  });

  test("a section and a fragment", async () => {
    const section = await previewOf(await open2(`#transclude("${uuid(2)}", anchor: "s")`));
    expect(section).toMatchObject({ title: "Note 2, Section" });
    expect(section).not.toHaveProperty("description");
    expect(section!.blocks.map(({ text }) => text)).toEqual([
      "Text of the section, Section ….", "Subsection", "Content of the fragment.",
    ]);
    const fragment = await previewOf(await open2(`#note-ref("${uuid(2)}", anchor: "f")`));
    expect(fragment!.blocks).toEqual([{ kind: "text", text: "Content of the fragment." }]);
  });

  test("a long note is cut, and other files have no preview", async () => {
    const base = await open({
      "a.typ": simple(1, `#note-ref("${uuid(2)}") #resource-link("/b.typ")`),
      "b.typ": simple(2, `${"word ".repeat(200)}\n\nEnd`),
    });
    const { blocks } = (await previewOf(base))!;
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.text).toMatch(/ word…$/);
    expect(blocks[0]!.text.length).toBeLessThanOrEqual(401);
    const [, resource] = base.links.destinations(readFileSync(join(base.root, "a.typ"), "utf8"), "a.typ");
    expect(await base.links.preview(resource!)).toBeUndefined();
  });
});

describe("suggestions of links", () => {
  const files = {
    "a.typ": simple(1, "The damping ratio of a footbridge, with accelerometers and spectra."),
    "mention.typ": simple(2, "Nothing else.", { title: '"Damping ratio"' }),
    "alias.typ": simple(3, "", { aliases: '("Foot-bridge", "Footbridge")' }),
    "close.typ": simple(4, "Accelerometer. SPECTRA. With the and."),
    "one-word.typ": simple(5, "Accelerometers"),
    "common.typ": simple(6, "The with and which: nothing."),
    "archived.typ": simple(7, "accelerometers spectra", { status: '"archived"' }),
    "daily.typ": simple(8, "accelerometers spectra", { type: '"daily"' }),
    "linked.typ": simple(9, "accelerometers spectra"),
    "back.typ": simple(10, `accelerometers spectra #note-ref("${uuid(1)}")`),
    "related.typ": simple(11, "accelerometers spectra", { relations: `(supports: ("${uuid(1)}",))` }),
    // Words of more than half of the notes are ignored.
    ...Object.fromEntries([12, 13, 14, 15, 16, 17, 18].map((n) => [`other-${n}.typ`, simple(n)])),
  };

  test("mentions first, then words in common", async () => {
    const { suggestions } = await open(files);
    // The link is not saved yet.
    const source = `${files["a.typ"]}#note-ref("${uuid(9)}")`;
    const found = suggestions.links(source, "a.typ");
    expect(found.map(({ note: { path }, mention, words }) => [path, mention, words.toSorted()])).toEqual([
      ["mention.typ", "Damping ratio", ["damping", "ratio"]],
      ["alias.typ", "Footbridge", ["footbridge"]],
      ["close.typ", undefined, ["accelerometers", "spectra"]],
    ]);
    expect(suggestions.links(source, "a.typ", { limit: 1 })).toHaveLength(1);
    expect(suggestions.links("No declaration.", "a.typ")).toEqual([]);
  });

  test("words that only the note contains, or that are not saved yet", async () => {
    const { suggestions } = await open({
      "a.typ": simple(1, "unique words alone", { title: '"Alone"' }),
      "b.typ": simple(2, "phonon lattice réseaux", { title: '"Crystal"' }),
    });
    expect(suggestions.links(simple(1, "unique words alone"), "a.typ")).toEqual([]);
    expect(suggestions.links(simple(1, "Phonons in a láttice, réseau"), "a.typ").map(({ note: { path }, words }) => [path, words])).toEqual([
      ["b.typ", ["Phonons", "láttice", "réseau"]],
    ]);
  });

  test("insertion, only where the reference is read as content", async () => {
    const { suggestions, notes } = await open(files);
    const target = notes.get("close.typ")!;
    const call = `#note-ref("${uuid(4)}")`;
    const insert = (body: string) => {
      const source = simple(1, body.replace("|", ""));
      const cursor = simple(1, body).indexOf("|");
      return suggestions.insert(source, cursor, target);
    };
    expect(insert("Text |here")?.text).toBe(call);
    expect(insert("- *item |*")?.text).toBe(call);
    expect(insert("#box[|]")?.text).toBe(call);
    expect(insert("Text |(here)")?.text).toBe(`${call};`);
    expect(insert("Text |.")?.text).toBe(call);
    for (const body of ["// comment |", "/* a | b */", "`code | code`", "#let x = |1", '#text("a | b")', "#show: theme|\n"]) {
      expect(insert(body), body).toBeUndefined();
    }
    expect(suggestions.insert(files["a.typ"], 0, target)).toBeUndefined();
  });
});

describe("extraction of a note", () => {
  const template = readFileSync(join(import.meta.dirname, "../../templates/note.typ"), "utf8");
  const kind = { name: "concept", template: "templates/note.typ", type: "concept" };
  /** Extracts the text between two `|`, in a note of the folder `n/`. */
  const extract = async (body: string, replacement: "reference" | "inclusion" = "reference", others: Record<string, string> = {}) => {
    const workspace = await open({ "templates/note.typ": template, "n/a.typ": simple(1, body.replaceAll("|", "")), ...others });
    const [before, content, after] = simple(1, body).split("|") as [string, string, string];
    const source = before + content + after;
    const selection = workspace.split.select(source, "n/a.typ", { start: before.length, end: before.length + content.length });
    const { path, edit } = await workspace.split.extract(source, selection, { title: "New", kind, replacement });
    const created = readFileSync(join(workspace.root, path), "utf8");
    const { id } = workspace.notes.get(path)!;
    const edited = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
    const header = source.length - `${body.replaceAll("|", "")}\n`.length;
    return {
      selection, path,
      left: edited.slice(header).trimEnd().replaceAll(id, "ID"),
      body: created.slice(created.indexOf("#show: theme")).replace(/^[\s\S]*?\n\)\n/, "").trim(),
      problems: [...codes(edited), ...codes(created)],
    };
  };

  test("a sentence, and paragraphs", async () => {
    const sentence = await extract("Before. |A *sentence*.| After.");
    expect(sentence).toMatchObject({
      path: "notes/new.typ", left: 'Before. #note-ref("ID") After.', body: "A *sentence*.", problems: [],
    });
    expect(sentence.selection).toMatchObject({ isInline: true, warnings: [] });
    const paragraphs = await extract("Before.\n|\nOne.\n\n- Two\n\n|After.", "inclusion");
    expect(paragraphs).toMatchObject({
      left: 'Before.\n\n#transclude("ID")\n\nAfter.', body: "One.\n\n- Two", problems: [],
    });
    expect(paragraphs.selection.isInline).toBe(false);
    expect((await extract("|Text|(note)")).left).toBe('#note-ref("ID");(note)');
  });

  test("the heading of a section stays, with its anchor", async () => {
    const section = '= A\n\n#anchor("b")\n|== The *B* part\n\nText.\n\n=== C\n\nMore.\n|\n= D';
    const { selection, ...result } = await extract(section, "inclusion");
    expect(result).toEqual({
      path: "notes/new.typ",
      left: '= A\n\n#anchor("b")\n== The *B* part\n\n#transclude("ID", offset: 2)\n\n= D',
      body: "Text.\n\n= C\n\nMore.",
      problems: [],
    });
    expect(selection).toMatchObject({ title: "The B part", anchors: [], warnings: [] });
  });

  test("the anchor of the next section stays", async () => {
    const { left, body, problems } = await extract('|One.\n\n#anchor("a")|\n= A');
    expect({ left, body, problems }).toEqual({ left: '#note-ref("ID")\n\n#anchor("a")\n= A', body: "One.", problems: [] });
  });

  test("several sections are moved with their headings and anchors", async () => {
    const back = { "b.typ": simple(2, `#note-ref("${uuid(1)}", anchor: "b") #note-ref("${uuid(1)}")`) };
    const result = await extract('= A\n\n#anchor("b")\n|== B\n\n1\n\n== C\n\n2|', "inclusion", back);
    expect(result).toMatchObject({
      left: '= A\n\n#transclude("ID", offset: 1)', body: '#anchor("b")\n= B\n\n1\n\n= C\n\n2', problems: [],
    });
    expect(result.selection).toMatchObject({ title: "B", anchors: ["b"] });
    expect(result.selection.warnings).toEqual([expect.stringMatching(/anchors .* broken: 1/)]);
  });

  test("paths, imports and the bibliography follow", async () => {
    const { body, left } = await extract([
      '#import "lib.typ": f, g', '#import "@preview/cetz:0.3.0"', '#import "../all.typ": *', '#import "unused.typ": h', "",
      '|#image("fig/a.png") #image("/r/b.png") #f(1) #citation("k")|', "",
      '#bibliography("refs.bib")',
    ].join("\n"));
    expect(body).toBe([
      '#import "/n/lib.typ": f, g', '#import "/all.typ": *', "",
      '#image("/n/fig/a.png") #image("/r/b.png") #f(1) #citation("k")', "",
      '#bibliography("/n/refs.bib")',
    ].join("\n"));
    expect(left).toContain('#note-ref("ID")\n\n#bibliography("refs.bib")');
  });

  test("what would be missing is announced", async () => {
    const { selection } = await extract([
      "#let x = 1", "#let unused = 2", "$ a $ <out>", "",
      "|#let y = 2", "#x #text(unused: 1)[a] @out", "", "$ b $ <in>|", "", "#y @in",
    ].join("\n"));
    expect(selection).toMatchObject({ missing: ["x"], needed: ["y"], labels: ["out", "in"] });
    expect(selection.warnings).toHaveLength(3);
  });

  test("selections that cannot be moved", async () => {
    for (const [body, message] of [
      ["Text |  | text", /Select the text/],
      ["- one |two\n- three|", /cuts an element/],
      ["A |*strong| text*", /cuts an element/],
      ["$a |+ b|$", /cuts an element/],
      ['|#anchor("a")|\n= A', /Select the text/],
    ] as const) {
      await expect(extract(body), body).rejects.toThrow(message);
    }
    const { split } = await open({ "a.typ": simple(1, "Text") });
    const source = simple(1, "Text");
    expect(() => split.select(source, "a.typ", { start: 0, end: source.length })).toThrow(/after its declaration/);
    expect(() => split.select("Text", "a.typ", { start: 0, end: 4 })).toThrow(/after its declaration/);
  });
});

describe("merge of two notes", () => {
  const named = (n: number, title: string, body = "", args: Record<string, string> = {}) =>
    simple(n, body, { title: `"${title}"`, ...args });
  /** Merges `a.typ` (1) into `n/b.typ` (2), and applies the result to the base. */
  const merge = async (a: string, b: string, others: Record<string, string> = {}) => {
    const workspace = await open({ "a.typ": a, "n/b.typ": b, ...others });
    const read = async (path: string) => readFileSync(join(workspace.root, path), "utf8");
    const plan = await workspace.merge.plan("a.typ", "n/b.typ", read);
    for (const [path, text] of plan.files) writeFileSync(join(workspace.root, path), text);
    rmSync(join(workspace.root, "a.typ"));
    await workspace.index.updateAll();
    const merged = plan.files.get("n/b.typ")!;
    const problems = [...(await workspace.validation.base())].flatMap(([path, items]) => items.map(({ code }) => [path, code]));
    return { ...plan, workspace, problems, codes: codes(merged), body: merged.slice(merged.indexOf("\n)\n") + 3).trim() };
  };
  const A = uuid(1);
  const B = uuid(2);

  test("the content becomes a section, and references lead to it", async () => {
    const back = [
      `#note-ref("${A}") #note-link("${A}", anchor: none)[x] #note-ref("${A}", anchor: "same") #note-ref("${A}", anchor: "own")`,
      `#transclude("${A}", anchor: "own", offset: 1)`,
      `#note-list(project: "${A}") #resource-link("a.typ")[file] #note-ref("${B}", anchor: "same")`,
    ].join("\n");
    const result = await merge(
      named(1, "Damping * ratio", `Intro #note-ref("${A}", anchor: "own").\n\n#anchor("same")\n= One\n\n#anchor("own")\n== Two\n#image("i.png")`),
      named(2, "Vibration", '#anchor("same")\n= Base\n\nText.'),
      { "c.typ": named(3, "C", back), "i.png": "" },
    );
    expect(result.body).toBe([
      '#anchor("same")\n= Base\n\nText.',
      '#anchor("damping-ratio")\n= Damping \\* ratio',
      `Intro #note-ref("${B}", anchor: "own").`,
      '#anchor("same-2")\n== One',
      '#anchor("own")\n=== Two\n#image("/i.png")',
    ].join("\n\n"));
    expect([...result.files.keys()]).toEqual(["n/b.typ", "c.typ"]);
    expect(result.files.get("c.typ")).toContain([
      `#note-ref("${B}", anchor: "damping-ratio") #note-link("${B}", anchor: "damping-ratio")[x] #note-ref("${B}", anchor: "same-2") #note-ref("${B}", anchor: "own")`,
      `#transclude("${B}", anchor: "own", offset: 0)`,
      `#note-list(project: "${B}") #resource-link("/n/b.typ")[file] #note-ref("${B}", anchor: "same")`,
    ].join("\n"));
    expect(result).toMatchObject({ anchor: "damping-ratio", warnings: [], codes: [] });
    // `note-list` now leads to a note that is not a project, as before.
    expect(result.problems).toEqual([["c.typ", "PKM407"]]);
    expect(result.workspace.notes.get("n/b.typ")!.aliases).toEqual(["Damping * ratio"]);
  });

  test("declarations are merged", async () => {
    const [P, Q, R] = [uuid(5), uuid(6), uuid(7)];
    const project = { type: '"project"' };
    const { workspace, warnings, problems } = await merge(
      named(1, "A", "", {
        tags: '("X", "y")', aliases: '("Bé", "Other")', projects: `("${P}", "${Q}")`, description: '"D"',
        relations: `(supports: ("${B}", "${R}"), extends: ("${Q}",), example-of: ("${P}",))`, extra: '(source: "s")',
      }),
      named(2, "Be", "Text.", {
        tags: '("x",)', projects: `("${P}",)`, relations: `(supports: ("${Q}",), extends: ("${A}",))`,
      }),
      {
        "c.typ": named(3, "C", "", { projects: `("${A}", "${B}")`, relations: `(supports: ("${B}", "${A}"), extends: ("${A}",))` }),
        "p.typ": named(5, "P", "", project), "q.typ": named(6, "Q", "", project), "r.typ": named(7, "R"),
      },
    );
    const flat = (path: string) => workspace.notes.get(path)!.relations.map(({ type, target }) => [type, target]);
    expect(workspace.notes.get("n/b.typ")).toMatchObject({
      tags: ["x", "y"], aliases: ["A", "Other"], projects: [P, Q],
    });
    expect(flat("n/b.typ")).toEqual([["supports", Q], ["supports", R], ["extends", Q], ["example-of", P]]);
    expect(workspace.notes.get("c.typ")!.projects).toEqual([B]);
    expect(flat("c.typ")).toEqual([["supports", B], ["extends", B]]);
    expect(warnings).toEqual(["These properties are not kept: “description”, “source”."]);
    expect(problems).toEqual([["c.typ", "PKM407"]]);
  });

  test("an inclusion is replaced by its content, the opposite of an extraction", async () => {
    const { body, anchor, files, warnings, problems } = await merge(
      named(1, "Detail", '= C\n\n#anchor("d")\n== D'),
      named(2, "B", `= S\n\n== Detail\n\n#transclude("${A}", offset: 2)\n\n= End`),
      { "c.typ": named(3, "C", `#note-ref("${A}") #transclude("${A}", anchor: "d", offset: 3)`), "d.typ": named(4, "Doc", `#embed("${A}")`) },
    );
    expect(body).toBe('= S\n\n#anchor("detail")\n== Detail\n\n=== C\n\n#anchor("d")\n==== D\n\n= End');
    expect(anchor).toBe("detail");
    expect(files.get("c.typ")).toContain(`#note-ref("${B}", anchor: "detail") #transclude("${B}", anchor: "d", offset: 1)`);
    expect(warnings).toEqual([expect.stringMatching(/headings of the documents .*“Doc”/)]);
    expect(problems).toEqual([]);
  });

  test("a single bibliography, before the appendices", async () => {
    const refs = { "r1.bib": "@book{k1, title = {A}}", "r2.bib": "@book{k2, title = {B}}\n@book{both, title = {C}}", "n/r3.bib": "@book{both, title = {C}}" };
    const a = named(1, "A", '#citation("k2")\n\n#bibliography("r2.bib")');
    const first = await merge(a, named(2, "B", '#bibliography("/r1.bib", style: "apa")\n\n#show: appendix\n\n= X'), refs);
    expect(first.body).toBe(
      '#bibliography(("/r1.bib", "/r2.bib"), style: "apa")\n\n#anchor("a")\n= A\n\n#citation("k2")\n\n#show: appendix\n\n= X',
    );
    expect(first).toMatchObject({ warnings: [], problems: [] });
    const second = await merge(a, named(2, "B", 'T\n\n#bibliography("r3.bib")'), refs);
    expect(second.body).toMatch(/^T\n\n#anchor\("a"\)[^]*#citation\("k2"\)\n\n#bibliography\(\("r3.bib", "\/r2.bib"\)\)$/);
    expect(second.warnings).toEqual([expect.stringMatching(/both have “both”/)]);
    expect((await merge(a, named(2, "B", "T"), refs)).body).toMatch(/#bibliography\("\/r2.bib"\)$/);
    expect((await merge(a, named(2, "B", '#bibliography("../r2.bib")'), refs)).body).toMatch(/#bibliography\("..\/r2.bib"\)$/);
  });

  test("what must be checked is announced", async () => {
    const { warnings } = await merge(
      named(1, "A", "#set text(red)\n#let x = 1\n$ a $ <eq>", { type: '"project"' }),
      named(2, "B", "#let x = 2\n$ b $ <eq>"),
      { "c.typ": named(3, "C", "", { projects: `("${A}",)` }) },
    );
    expect(warnings).toEqual([
      expect.stringMatching(/define “x”/), expect.stringMatching(/labels “<eq>”/),
      expect.stringMatching(/style rules/), expect.stringMatching(/not a project/),
    ]);
  });

  test("an empty note only leaves its references", async () => {
    const { body, files, anchor } = await merge(named(1, "A"), named(2, "B", "T"), { "c.typ": named(3, "C", `#note-ref("${A}")`) });
    expect([body, anchor]).toEqual(["T", undefined]);
    expect(files.get("c.typ")).toContain(`#note-ref("${B}")`);
  });

  test("merges that are refused", async () => {
    const include = (n: number) => `#transclude("${uuid(n)}")`;
    for (const [a, b, c, message] of [
      [include(2), "", "", /include itself/],
      [include(3), "", include(2), /include itself/],
      ["T", include(3), include(1), /include itself/],
      ["T", `${include(1)}\n\n${include(1)}`, "", /Remove these inclusions/],
      ["T", `#embed("${A}")`, "", /Remove these inclusions/],
      ["T", `- ${include(1)}`, "", /Remove these inclusions/],
      ['#anchor("x")', "", "", /Correct the errors of a.typ/],
    ] as const) {
      await expect(merge(named(1, "A", a), named(2, "B", b), { "c.typ": named(3, "C", c) }), a + b).rejects.toThrow(message);
    }
    const { merge: service } = await open({ "a.typ": simple(1), "b.typ": simple(1), "c.typ": simple(3) });
    expect(paths(service.destinations("a.typ"))).toEqual(["c.typ"]);
    await expect(service.plan("a.typ", "c.typ", async () => "")).rejects.toThrow(/same identifier/);
  });
});

describe("unlinked mentions", () => {
  const named = (n: number, title: string, args: Record<string, string> = {}, body = "") =>
    simple(n, body, { title: `"${title}"`, ...args });
  const files = {
    "a.typ": named(1, "Spectrum"),
    "damping.typ": named(2, "Damping"),
    "ratio.typ": named(3, "Damping ratio", { aliases: '("Amortissement réduit",)' }),
    "book.typ": named(4, "Modal Testing: Theory"),
    "same-1.typ": named(5, "Resonance"),
    "same-2.typ": named(6, "Peak", { aliases: '("Resonance",)' }),
    "archived.typ": named(7, "Footbridge", { status: '"archived"' }),
    "with.typ": named(8, "With"),
  };
  const find = async (body: string, args: Record<string, string> = {}) => {
    const { suggestions } = await open(files);
    const source = named(1, "Spectrum", args, body);
    return suggestions
      .mentions(source, "a.typ")
      .map(({ range, notes }) => [source.slice(range.start, range.end), ...paths(notes)]);
  };

  test("the first of each note, the longest name first", async () => {
    expect(await find("The damping\nratio, damping and _DAMPING ratio_. With the footbridge, spectrum.")).toEqual([
      ["damping\nratio", "ratio.typ"],
      ["damping", "damping.typ"],
    ]);
    expect(await find("L’amortissement reduit. A resonance.")).toEqual([
      ["amortissement reduit", "ratio.typ"],
      ["resonance", "same-1.typ", "same-2.typ"],
    ]);
  });

  test("only whole names in the text", async () => {
    expect(await find("Modal testing: theory")).toEqual([["Modal testing: theory", "book.typ"]]);
    expect(await find("Modal testing. Theory")).toEqual([]);
    expect(await find("anti-damping damping-like x.damping dampings")).toEqual([]);
    for (const body of [
      "= Damping", "`damping`", "$damping$", "// damping", '#let x = "damping"', "#link(\"https://a.b\")[damping]",
      `#note-link("${uuid(5)}")[damping]`, "https://a.b/damping",
    ]) {
      expect(await find(body), body).toEqual([]);
    }
    expect(await find("#box[- *damping*]")).toEqual([["damping", "damping.typ"]]);
  });

  test("notes already linked are left out, in whatever way", async () => {
    expect(await find(`damping #note-ref("${uuid(2)}")`)).toEqual([]);
    expect(await find("damping", { relations: `(supports: ("${uuid(2)}",))` })).toEqual([]);
    // One of the two notes with this name is linked: the text most likely mentions this one.
    expect(await find(`resonance #note-ref("${uuid(5)}")`)).toEqual([]);
  });

  test("in the other notes, by title or alias", async () => {
    const { suggestions } = await open({
      ...files,
      "in-title.typ": named(11, "On damping ratio"),
      "one.typ": named(12, "Note 10", {}, "Some text.\nThe damping\nratio is small."),
      "two.typ": named(13, "Note 9", { type: '"daily"' }, "L’amortissement réduit."),
      "other-order.typ": named(14, "Other", {}, "ratio of damping, `damping ratio`"),
      "linked.typ": named(15, "Linked", {}, `damping ratio #note-ref("${uuid(3)}")`),
      "past.typ": named(16, "Past", { status: '"archived"' }, "damping ratio"),
    });
    const { references, hasMore } = await suggestions.mentionedIn("ratio.typ");
    expect(hasMore).toBe(false);
    expect(references.map(({ path, title, excerpt }) => [path, title, excerpt])).toEqual([
      ["two.typ", "Note 9", "L’[amortissement réduit]."],
      ["one.typ", "Note 10", "The [damping ratio] is small."],
    ]);
    expect(await suggestions.mentionedIn("ratio.typ", { limit: 1 })).toMatchObject({ references: [{}], hasMore: true });
    expect(await suggestions.mentionedIn("ratio.typ", { limit: 2 })).toMatchObject({ hasMore: false });
    // A word of a longer name is not a mention.
    expect(paths((await suggestions.mentionedIn("damping.typ")).references)).toEqual(["other-order.typ"]);
    expect((await suggestions.mentionedIn("archived.typ")).references).toEqual([]);
    expect((await suggestions.mentionedIn("none.typ")).references).toEqual([]);
  });

  test("the text of the link does not change", async () => {
    const { suggestions, notes } = await open(files);
    const source = named(1, "Spectrum", {}, "The *Damping\nratio*(1).");
    const [mention] = suggestions.mentions(source, "a.typ");
    const edit = suggestions.link(source, mention!.range, notes.get("ratio.typ")!)!;
    expect(edit).toEqual({ ...mention!.range, text: `#note-link("${uuid(3)}")[Damping\nratio]` });
    const linked = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
    expect(suggestions.mentions(linked, "a.typ")).toEqual([]);
    const followed = named(1, "Spectrum", {}, "damping(1)");
    const [other] = suggestions.mentions(followed, "a.typ");
    expect(suggestions.link(followed, other!.range, notes.get("damping.typ")!)?.text).toBe(`#note-link("${uuid(2)}")[damping];`);
  });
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

  test("incoming references, with their context", async () => {
    const { links } = await open({
      "a.typ": simple(1, `Voir #note-ref("${uuid(2)}", anchor: "s") et #note-link("${uuid(2)}")[ceci].\n#embed("${uuid(2)}")`),
      "b.typ": simple(2, '#anchor("s")\n= La section'),
    });
    const { backlinks, inclusions } = await links.incoming("b.typ");
    expect(backlinks.map(({ title, excerpt }) => [title, excerpt])).toEqual([
      ["Note 1", 'Voir [La section] et #note-link("…")[ceci].'],
      ["Note 1", 'Voir #note-ref("…", anchor: "s") et [Note 2].'],
    ]);
    expect(inclusions).toMatchObject([{ path: "a.typ", excerpt: "[Note 2]" }]);
    expect(await links.incoming("a.typ")).toEqual({ relations: [], backlinks: [], inclusions: [] });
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

  test("relations, separate from links", async () => {
    const { graph, links } = await open({
      "a.typ": simple(1, "", { relations: `(supports: ("${uuid(2)}", "${uuid(9)}"), extends: ("${uuid(2)}", "${uuid(1)}"))` }),
      "b.typ": simple(2, `#note-ref("${uuid(3)}")`),
      "c.typ": simple(3),
      "d.typ": simple(4),
    });
    const { outgoing, incoming } = graph.relations("a.typ");
    expect(outgoing.map(({ to, relation }) => [relation.type, to.path])).toEqual([["supports", "b.typ"], ["extends", "b.typ"]]);
    expect(incoming).toEqual([]);
    expect(graph.relations("b.typ").incoming).toEqual(outgoing);
    expect(graph.relations("b.typ").outgoing).toEqual([]);
    expect(graph.relationTypes()).toEqual(["extends", "supports"]);
    expect(paths(graph.orphans())).toEqual(["d.typ"]);
    expect(links.backlinks("b.typ")).toEqual([]);
    expect((await links.incoming("b.typ")).relations).toMatchObject([
      { path: "a.typ", title: "Note 1", excerpt: "supports" },
      { path: "a.typ", title: "Note 1", excerpt: "extends" },
    ]);
  });

  test("network", async () => {
    const { graph } = await open({
      "a.typ": simple(1, `#note-ref("${uuid(2)}") #note-link("${uuid(2)}") #note-ref("${uuid(1)}") #embed("${uuid(2)}")`, {
        relations: `(supports: ("${uuid(2)}",), extends: ("${uuid(2)}",))`,
        tags: '("X",)',
      }),
      "b.typ": simple(2, `#note-ref("${uuid(3)}")`, { type: '"project"' }),
      "c.typ": simple(3, `#note-ref("${uuid(4)}")`, { status: '"stable"', projects: `("${uuid(2)}", "${uuid(2)}")` }),
      // Not a project: no edge.
      "d.typ": simple(4, `#note-ref("${uuid(1)}x")`, { projects: `("${uuid(3)}",)` }),
      "e.typ": simple(5),
    });
    const network = graph.network();
    expect(network.edges).toEqual([
      { from: "a.typ", to: "b.typ", kind: "relation", type: "supports", count: 1 },
      { from: "a.typ", to: "b.typ", kind: "relation", type: "extends", count: 1 },
      { from: "a.typ", to: "b.typ", kind: "link", count: 2 },
      { from: "b.typ", to: "c.typ", kind: "link", count: 1 },
      { from: "c.typ", to: "d.typ", kind: "link", count: 1 },
      { from: "a.typ", to: "b.typ", kind: "inclusion", count: 1 },
      { from: "c.typ", to: "b.typ", kind: "project", count: 1 },
    ]);
    expect(paths(network.nodes.filter(({ orphan }) => orphan))).toEqual(paths(graph.orphans()));

    const kinds: EdgeKind[] = ["relation", "link", "inclusion", "project"];
    const filtered = (filter: Partial<NetworkFilter>) => {
      const { nodes, edges } = filterNetwork(network, { kinds, ...filter });
      return [paths(nodes).map((path) => path[0]).join(""), edges.length];
    };
    expect(filtered({})).toEqual(["abcde", 7]);
    expect(filtered({ kinds: ["relation"] })).toEqual(["abcde", 2]);
    expect(filtered({ kinds: ["project"] })).toEqual(["abcde", 1]);
    expect(filtered({ hiddenTypes: ["project"] })).toEqual(["acde", 1]);
    expect(filtered({ status: "stable" })).toEqual(["c", 0]);
    expect(filtered({ tag: "x" })).toEqual(["a", 0]);
    const project = network.edges.find(({ kind }) => kind === "project")!;
    const members = [project.from, project.to].sort().map((path) => path[0]).join("");
    expect(filtered({ project: project.to })[0]).toBe(members);
    // Even if memberships are not displayed.
    expect(filtered({ project: project.to, kinds: [] })).toEqual([members, 0]);
    expect(filtered({ project: project.to, hiddenTypes: ["project"] })[0]).toBe(project.from[0]);
    expect(filtered({ project: "deleted.typ" })).toEqual(["", 0]);
    expect(filtered({ orphansOnly: true })).toEqual(["e", 0]);
    expect(filtered({ center: "b.typ" })).toEqual(["abc", 6]);
    expect(filtered({ center: "a.typ", depth: 2 })).toEqual(["abc", 6]);
    expect(filtered({ center: "a.typ", depth: 2, kinds: ["inclusion"] })).toEqual(["ab", 1]);
    // The center is displayed whatever its type.
    expect(filtered({ center: "b.typ", hiddenTypes: ["project"] })).toEqual(["abc", 6]);
    expect(filtered({ center: "unknown.typ" })).toEqual(["abcde", 7]);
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
    expect(paths(search.search("", { projects: [uuid(3)] })).sort()).toEqual(["c.typ", "d.typ"]);
    expect(search.search("", { projects: [] })).toEqual([]);
    expect(search.search(" ")).toHaveLength(4);
  });

  test("filters typed with the words", async () => {
    const { search } = await open(files);
    expect(paths(search.query("matri status:stable"))).toEqual(["b.typ"]);
    expect(paths(search.query("TYPE:Project"))).toEqual(["c.typ"]);
    expect(paths(search.query('tag:"algèbre" matrice'))).toEqual(["b.typ"]);
    expect(search.query("tag:")).toHaveLength(4);
    expect(search.query("type:concept status:draft tag:x")).toEqual([]);
    expect(paths(search.query("subtype:x"))).toEqual([]);
  });

  test("project given by its name", async () => {
    const { search } = await open({
      "bridge.typ": simple(1, "", { type: '"project"', title: '"Étude de la passerelle"', aliases: '("P1",)' }),
      "model.typ": simple(2, "Mode propre", { projects: `("${uuid(1)}", "${uuid(3)}")` }),
      "study.typ": simple(3, "Mode", { type: '"project"', title: '"Étude"' }),
      "other.typ": simple(4, "Mode, étude de la passerelle"),
    });
    const found = (query: string) => paths(search.query(query)).sort();
    expect(found("project:passerelle")).toEqual(["bridge.typ", "model.typ"]);
    expect(found('PROJECT:"etude de la"')).toEqual(["bridge.typ", "model.typ"]);
    expect(found("project:p1 mode")).toEqual(["model.typ"]);
    expect(found(`project:${uuid(1)}`)).toEqual(["bridge.typ", "model.typ"]);
    // The exact title comes before those that contain it.
    expect(found("project:etude")).toEqual(["model.typ", "study.typ"]);
    expect(found("project:etud")).toEqual(["bridge.typ", "model.typ", "study.typ"]);
    expect(found("project:etud type:project")).toEqual(["bridge.typ", "study.typ"]);
    expect(found("project:none")).toEqual([]);
    expect(found("project:")).toHaveLength(4);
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

describe("completion", () => {
  const files = {
    "a.typ": simple(1, '#anchor("def")\n= Définition\n== Sans ancre\n#anchor("res")[x]'),
    "p.typ": simple(2, "", { type: '"project"', title: '"Projet"', aliases: '("Étude",)' }),
    "bibliography/refs.bib": "@book{doe2020, title = {T}}",
    "bibliography/more.yml": "# Hayagriva\nroe2021:\n  type: article\n  title: Y\n  author: Roe, Richard\n  date: 2021-03\n",
    "resources/my file.pdf": "",
    "resources/images/fig.png": "",
    "resources/data.yml": "server:\n  port: 80\n",
  };

  /** Labels suggested at `|`, and the source once the first one is accepted. */
  async function complete(workspace: Workspace, marked: string, path = "new.typ") {
    const offset = marked.indexOf("|");
    const source = marked.replace("|", "");
    const result = await workspace.completion.complete(path, source, offset);
    if (!result) return undefined;
    const { range, items } = result;
    const accepted = source.slice(0, range.start) + (items[0]?.text ?? "") + source.slice(range.end);
    return { labels: items.map(({ label }) => label), accepted };
  }

  test("targets", async () => {
    const workspace = await open(files);
    const id = uuid(2);
    for (const [marked, accepted] of [
      ['#note-ref("etu|")', `#note-ref("${id}")`],
      ['#note-ref("etu|', `#note-ref("${id}`],
      ['#note-ref("etu|de")[x "y"]', `#note-ref("${id}")[x "y"]`],
      ['#note-ref("etu| then "quoted"', `#note-ref("${id} then "quoted"`],
      ['#f(1 2) $ x #note-link("pro|") $', `#f(1 2) $ x #note-link("${id}") $`],
      ['#{ if x { embed("proj|', `#{ if x { embed("${id}`],
    ]) {
      expect((await complete(workspace, marked!))?.accepted).toBe(accepted);
    }
    expect((await complete(workspace, '#note-ref("|")'))?.labels).toEqual(["Note 1", "Projet"]);
    expect((await complete(workspace, '#embed("|")', "a.typ"))?.labels).toEqual(["Projet"]);
    expect((await complete(workspace, '#note(projects: ("|'))?.labels).toEqual(["Projet"]);
    expect((await complete(workspace, '#note(projects: ("x", "|")'))?.labels).toEqual(["Projet"]);
  });

  test("targets of relations", async () => {
    const workspace = await open(files);
    for (const marked of [
      '#note(relations: (supports: ("|',
      '#note(relations: (supports: ("|",)))',
      '#note(title: "x", relations: (a: ("x",), derived-from: ("x", "|"',
      '#note(relations: (supports: "|"))',
    ]) {
      expect((await complete(workspace, marked, "a.typ"))?.labels, marked).toEqual(["Projet"]);
    }
  });

  test("anchors, citations and resources", async () => {
    const workspace = await open(files);
    expect((await complete(workspace, `#note-ref("${uuid(1)}", anchor: "|")`))?.labels).toEqual(["Définition", "res"]);
    expect((await complete(workspace, `#note-ref(anchor: "|", "${uuid(1)}")`))?.labels).toEqual([]);
    expect((await complete(workspace, `#embed("${uuid(1)}", anchor: "defin|"`))?.accepted).toContain('anchor: "def"');
    expect((await complete(workspace, `#embed("${uuid(8)}", anchor: "|"`))?.labels).toEqual([]);
    expect((await complete(workspace, '#citation("|")'))?.labels).toEqual(["doe2020", "roe2021"]);
    expect((await complete(workspace, '#citation("richard|")'))?.labels).toEqual([]);
    expect((await complete(workspace, '#citation("2021|")'))?.labels).toEqual(["roe2021"]);
    expect((await complete(workspace, '#citation("roe|", supplement: [p. 12])'))?.labels).toEqual(["roe2021"]);
    expect(await complete(workspace, '#citation("roe2021", supplement: "|")')).toBeUndefined();
    expect((await complete(workspace, '#resource-link("/res|")'))?.labels).toHaveLength(3);
    expect((await complete(workspace, '#resource-link("/bib|")'))?.labels).toEqual([]);
    expect((await complete(workspace, '#resource-link("/|")'))?.labels).toEqual([
      "/resources/data.yml", "/resources/images/fig.png", "/resources/my file.pdf",
    ]);
    // From the folder of the note, as Typst resolves them.
    expect((await complete(workspace, '#resource-link("|")', "resources/n.typ"))?.labels).toEqual([
      "data.yml", "images/fig.png", "my file.pdf",
    ]);
    // Typst also reads PDF files as images.
    expect((await complete(workspace, '#image("|")', "resources/n.typ"))?.labels).toEqual(["images/fig.png", "my file.pdf"]);
    expect((await complete(workspace, '#image("/|")'))?.labels).toEqual(["/resources/images/fig.png", "/resources/my file.pdf"]);
  });

  test("nothing elsewhere", async () => {
    const workspace = await open(files);
    for (const marked of [
      '"|"', '// #note-ref("|', '`#note-ref("|"`', '#other("|")', '#note-ref|("")', '#note-ref("")|',
      '#note(title: "|")', '#note(extra: (a: ("|",)))', '#note(relations: ("|",))', '#note(relations: ("|": ()))', '#note-ref(x: (a: "|"))', '#note-ref("a", "|")', '#note-ref(f("|"))', '#note-ref("a")["|"]', "|",
    ]) {
      expect(await complete(workspace, marked), marked).toBeUndefined();
    }
  });

  test("destinations", async () => {
    const { links } = await open(files);
    const source = simple(9, `#note-ref("${uuid(1)}") #embed("${uuid(1)}", anchor: "def") #note-ref("${uuid(8)}") #citation("doe2020") #citation("roe2021") #image("/r/a.png") #image("../r/b.png") #image("../../x.png")`);
    expect(links.destinations(source, "n/new.typ").map(({ path, title, range }) => [path, title, range !== undefined])).toEqual([
      ["a.typ", "Note 1", false],
      ["a.typ", "Note 1, Définition", true],
      ["bibliography/refs.bib", "T", true],
      ["bibliography/more.yml", "Roe, 2021 · Y", true],
      ["r/a.png", "/r/a.png", false],
      ["r/b.png", "../r/b.png", false],
    ]);
    const related = simple(9, `#note-ref("${uuid(1)}")`, { relations: `(supports: ("${uuid(1)}",))` });
    expect(links.destinations(related, "n/new.typ")).toHaveLength(2);
    // Invalid and unknown projects lead nowhere, without shifting the others.
    const member = simple(9, "", { projects: `("x", "${uuid(8)}", "${uuid(1)}")` });
    const [project, ...rest] = links.destinations(member, "n/new.typ");
    expect(rest).toEqual([]);
    expect(project).toMatchObject({ kind: "note", path: "a.typ", title: "Note 1" });
    expect(member.slice(project!.origin.start, project!.origin.end)).toBe(`"${uuid(1)}"`);
    const { origin } = links.destinations(source, "n/new.typ")[0]!;
    expect(source.slice(origin.start, origin.end)).toBe(`"${uuid(1)}"`);
  });

  test("the bibliography is read once for all the citations of a source", async () => {
    const base = new TestBase({ "refs.bib": "@book{a, title = {A}}\n@book{b, title = {B}}" });
    await base.indexer.updateAll();
    let reads = 0;
    const index = { citations: () => (reads++, base.index.citations()) };
    const links = new LinkService(parser, base.files, index, new SnapshotProvider(base.index), syntaxParser);
    const titles = (source: string) => links.destinations(source, "n.typ").map(({ title }) => title);
    expect(titles(simple(1, '#citation("b") #citation("a") #citation("x") #citation("b")'))).toEqual(["B", "A", "B"]);
    expect(reads).toBe(1);
    expect(titles(simple(1))).toEqual([]);
    expect(reads).toBe(1);
  });
});

// The permissions of Windows are not those of `chmod`, and root can read everything.
test.skipIf(process.platform === "win32" || process.getuid?.() === 0)("an unreadable folder prevents neither creation nor completion", async () => {
  const { root, notes, completion } = await open({
    "templates/note.typ": simple(0), "private/a.png": "", "b.png": "",
  });
  chmodSync(join(root, "private"), 0);
  try {
    expect((await notes.capture("Idea")).path).toBe("inbox/idea.typ");
    const source = '#image("';
    expect((await completion.complete("n.typ", source, source.length))?.items.map(({ text }) => text)).toEqual(["b.png"]);
  } finally {
    chmodSync(join(root, "private"), 0o755);
  }
});

test("a title written as content is found, listed and referenced by its text", async () => {
  const { notes, search, links, root } = await open({
    "a.typ": simple(1, "", { title: "[The *Kalman* filter]" }),
    "b.typ": simple(2, `#note-ref("${uuid(1)}")`),
  });
  expect(notes.get("a.typ")?.title).toBe("The Kalman filter");
  expect(search.query("kalman").map(({ path }) => path)).toEqual(["a.typ"]);
  expect(links.destinations(simple(3, `#note-ref("${uuid(1)}")`), "c.typ")[0]?.title).toBe("The Kalman filter");
  const manifest = JSON.parse(readFileSync(join(root, ".pkm/manifest.json"), "utf8")) as { notes: Record<string, { title: string }> };
  expect(manifest.notes[uuid(1)]?.title).toBe("The Kalman filter");
});

describe("lists of notes", () => {
  const project = uuid(9);
  const files = {
    "p.typ": simple(9, `#note-list(project: "${project}")`, { title: '"Projet"', type: '"project"' }),
    "a.typ": simple(1, "", { title: '"Note 10"', projects: `("${project}",)`, tags: '("A&B, c",)' }),
    "b.typ": simple(2, "", { title: '"note 9"', projects: `("${project}",)`, tags: '("Memory",)', status: '"stable"' }),
    "c.typ": simple(3, "", { title: '"Zeta"', type: '"method"', created: "datetime(year: 2027, month: 1, day: 2)" }),
  };
  const read = (root: string) =>
    (JSON.parse(readFileSync(join(root, ".pkm/manifest.json"), "utf8")) as { lists: Record<string, string[]> }).lists;

  test("they are computed in the manifest, and follow the notes", async () => {
    const { root, index } = await open({
      ...files,
      "l.typ": simple(4, [
        '#note-list(tag: "memory")', '#note-list(tag: ("A&B, c", "MEMORY"), status: ("stable", "archived"))',
        '#note-list(sort: "created", type: ("method", "project"))', '#note-list(tag: "none")',
      ].join("\n")),
    });
    expect(read(root)).toEqual({
      [`project=${project}&sort=title`]: [uuid(2), uuid(1)],
      "tag=memory&sort=title": [uuid(2)],
      "tag=A%26B%2C c,MEMORY&status=stable,archived&sort=title": [uuid(2)],
      "type=method,project&sort=created": [uuid(3), uuid(9)],
      "tag=none&sort=title": [],
    });
    writeFileSync(join(root, "c.typ"), simple(3, "", { title: '"Alpha"', projects: `("${project}",)` }));
    await index.update(["c.typ"]);
    expect(read(root)[`project=${project}&sort=title`]).toEqual([uuid(3), uuid(2), uuid(1)]);
    rmSync(join(root, "p.typ"));
    await index.update(["p.typ"]);
    expect(read(root)).not.toHaveProperty([`project=${project}&sort=title`]);
  });

  test("they are not links, but their project is checked and named", async () => {
    const body = `#note-list(project: ("${project}", "${uuid(1)}"))`;
    const { links, validation, graph } = await open({ ...files, "l.typ": simple(4, body) });
    expect(links.backlinks("p.typ")).toEqual([]);
    expect(graph.orphans().map(({ path }) => path)).toContain("l.typ");
    expect((await validation.file("l.typ")).map(({ code }) => code)).toEqual(["PKM407"]);
    expect(links.destinations(simple(4, body), "l.typ").map(({ title }) => title)).toEqual(["Projet", "Note 10"]);
  });

  test("completion of the filters", async () => {
    const workspace = await open(files);
    const labels = async (marked: string) => {
      const result = await workspace.completion.complete("new.typ", marked.replace("|", ""), marked.indexOf("|"));
      return result?.items.map(({ label }) => label);
    };
    expect(await labels('#note-list(project: "|")')).toEqual(["Projet"]);
    expect(await labels('#note-list(tag: ("x", "mem|"))')).toEqual(["Memory"]);
    expect(await labels('#note-list(type: "|")')).toEqual(["concept", "method", "project"]);
    expect(await labels('#note-list(status: "|")')).toEqual(["draft", "stable", "archived"]);
    expect(await labels('#note-list(sort: "|")')).toEqual(["title", "created", "modified"]);
    expect(await labels('#note-list("|")')).toBeUndefined();
  });
});

test("groups of notes", async () => {
  const { notes } = await open({
    "a.typ": simple(1, "", { title: '"Note 10"', tags: '("B", "a", "b")', projects: `("${uuid(3)}", "${uuid(8)}")` }),
    "b.typ": simple(2, "", { title: '"note 9"', tags: '("b",)', status: '"stable"' }),
    "p.typ": simple(3, "", { title: '"Projet"', type: '"project"' }),
  });
  const groups = (by: Parameters<typeof groupNotes>[1]) =>
    groupNotes(notes.list(), by).map((group) => [group.label, paths(group.notes)]);
  expect(groups("type")).toEqual([["concept", ["b.typ", "a.typ"]], ["project", ["p.typ"]]]);
  expect(groups("tag")).toEqual([["a", ["a.typ"]], ["b", ["b.typ", "a.typ"]], [undefined, ["p.typ"]]]);
  expect(groups("project")).toEqual([["Projet", ["a.typ"]], [undefined, ["b.typ", "p.typ"]]]);
  expect(groups("status")).toEqual([["draft", ["a.typ", "p.typ"]], ["stable", ["b.typ"]]]);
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

  test("kinds of notes", async () => {
    const names = async (files: Record<string, string>) =>
      (await (await open(files)).notes.kinds()).map(({ name, template }) => [name, template]);
    const note = "templates/note.typ";
    expect(await names({ [note]: "", "templates/daily.typ": "", "templates/composite.typ": "", "templates/my/review.typ": "" })).toEqual([
      ["concept", note], ["literature", note], ["capture", note], ["daily", "templates/daily.typ"],
      ["project", note], ["composite", "templates/composite.typ"], ["my/review", "templates/my/review.typ"],
    ]);
    expect(await names({ [note]: "" })).not.toContainEqual(["composite", note]);
    expect(await names({})).toEqual([]);
  });

  test("other types", async () => {
    const note = "templates/note.typ";
    const { notes } = await open({
      ...templates,
      "templates/method.typ": template("note"),
      "a.typ": simple(1, "", { type: '"survey"' }),
      "b.typ": simple(2, "", { type: '"experiment"' }),
      "c.typ": simple(3, "", { type: '"survey"' }),
      "d.typ": simple(4, "", { type: '"teaching"' }),
    });
    expect(notes.otherTypes()).toEqual(
      ["research", "technical", "method", "teaching", "collaboration", "experiment", "survey"],
    );
    // `method` has its own template: it is already among the main choices.
    expect(await notes.otherKinds()).toEqual(
      ["research", "technical", "teaching", "collaboration", "experiment", "survey"]
        .map((type) => ({ name: type, template: note, type })),
    );
    expect(await notes.kindOf("method")).toEqual({ name: "method", template: "templates/method.typ" });
    expect(await notes.kindOf("composite")).toMatchObject({ template: "templates/composite.typ" });
    const { path } = await notes.create({ title: "Essai", ...(await notes.kindOf("field-trip")) });
    expect(notes.get(path)).toMatchObject({ path: "notes/essai.typ", type: "field-trip" });
    expect((await notes.otherKinds()).map(({ name }) => name)).toContain("field-trip");

    const { notes: bare } = await open({ "templates/composite.typ": template("composite") });
    expect(await bare.otherKinds()).toEqual([]);
  });

  test("the types named by the package can all be created", async () => {
    const words = JSON.parse(
      readFileSync(new URL("../../packages/pkm/src/i18n/en.json", import.meta.url), "utf8"),
    ) as { types: Record<string, string> };
    const { notes } = await open(templates);
    const offered = [...(await notes.kinds()), ...(await notes.otherKinds())].map(({ name }) => name);
    expect(offered).toEqual(expect.arrayContaining(Object.keys(words.types)));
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
