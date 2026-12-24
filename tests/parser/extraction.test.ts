import { describe, expect, test } from "vitest";
import { codes, fixtures, note, parser, syntaxParser } from "../support/parser.ts";

const id = "8d0f6a52-1b3c-4f7e-a2d4-6e5f4c3b2a19";

function slices(source: string, items: { range: { start: number; end: number } }[]): string[] {
  return items.map(({ range }) => source.slice(range.start, range.end));
}

describe("syntax tree", () => {
  test("offsets count UTF-16 units", () => {
    const source = "é𝒳 #f()";
    const call = syntaxParser.parse(source).root.children.find((n) => n.kind === "FuncCall")!;
    expect(source.slice(call.start, call.end)).toBe("f()");
  });

  test("deep nesting and odd characters", () => {
    for (const source of ["", "\0", "\ud800", "#" + "(".repeat(50_000), "[".repeat(50_000)]) {
      expect(() => parser.parse(source)).not.toThrow();
    }
  });
});

describe("metadata", () => {
  test("all properties", () => {
    const { source } = fixtures("valid").find(({ path }) => path.includes("gaussian-processes"))!;
    const target = "3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c";
    const start = source.indexOf(`"${target}"`);
    expect(parser.parse(source).note).toEqual({
      id,
      schemaVersion: 1,
      title: "Proper Complex Gaussian Processes",
      type: "concept",
      status: "stable",
      created: "2026-12-01",
      modified: "2026-12-18",
      authors: [],
      tags: ["gaussian processes"],
      aliases: ["PCGP", '"proper" processes'],
      description: "Definition and properties, Karhunen–Loève expansion.",
      projects: ["b7c1d9e4-52af-4c36-8e0b-90a1b2c3d4e5"],
      relations: [{ type: "extends", target, range: { start, end: start + target.length + 2 } }],
      extra: { read: true, score: -1.5, "free key": null, sources: [], misc: {} },
    });
  });

  test("string escapes", () => {
    expect(parser.parse(note("", { title: String.raw`"a\\b \"c\" \u{e9}\n"` })).note?.title).toBe(
      'a\\b "c" é\n',
    );
  });

  test("a title can be content, read as plain text", () => {
    const title = (value: string) => parser.parse(note("Body", { title: value }));
    for (const [value, text] of [
      ["[Title]", "Title"],
      ["[The *Kalman* _filter_: `code` \\& $H^oo$ --- a review]", "The Kalman filter: code & H^oo — a review"],
      ["[\n    On two \\\n    lines // comment\n  ]", "On two lines"],
      ["[A #text(red)[red] #smallcaps[word]]", "A red word"],
    ] as const) {
      const { note: metadata, diagnostics } = title(value);
      expect(diagnostics).toEqual([]);
      expect(metadata?.title).toBe(text);
    }
    // The declaration is not part of the body, and references in it are not links of the note.
    const { text, references } = title(`[See #note-ref("${id}")]`);
    expect([text, references]).toEqual(["Body", []]);
    for (const [value, code] of [["[]", "PKM106"], ["[#image(\"/a.png\")]", "PKM106"], ["3", "PKM105"], ["$x$", "PKM104"]] as const) {
      const { note: metadata, diagnostics } = title(value);
      expect(diagnostics.map((item) => item.code)).toEqual([code]);
      expect(metadata).toBeDefined();
      expect(metadata).not.toHaveProperty("title");
    }
    // Only the title: the other properties are data.
    expect(codes(note("", { description: "[Text]" }))).toEqual(["PKM104"]);
  });

  test("lists of notes", () => {
    const lists = (body: string) => parser.parse(note(body)).lists;
    expect(lists(`#note-list(project: "${id}", tag: ("A", "b"), status: "draft", sort: "created", limit: n)`)).toMatchObject([
      { project: [id], tag: ["A", "b"], type: [], status: ["draft"], sort: "created" },
    ]);
    expect(lists("#note-list() #note-list(type: none)")).toHaveLength(2);
    for (const [args, code] of [
      ["tag: name", "PKM403"], ["tag: 3", "PKM410"], ['tag: ""', "PKM410"], ['type: "Bad type"', "PKM410"],
      ['status: "done"', "PKM410"], ['sort: "size"', "PKM410"], ['project: "x"', "PKM410"],
    ] as const) {
      expect(codes(note(`#note-list(${args})`))).toEqual([code]);
      expect(lists(`#note-list(${args})`)).toEqual([]);
    }
  });

  test("a citation of a page is a citation of its reference", () => {
    const { references, diagnostics } = parser.parse(note('#citation("doe2020", supplement: [p. 12, #note-ref("' + id + '")])'));
    expect(diagnostics).toEqual([]);
    expect(references).toMatchObject([{ kind: "citation", key: "doe2020", supplement: "p. 12," }, { kind: "ref", id }]);
    const supplement = (value: string) => parser.parse(note(`#citation("k", supplement: ${value})`)).references[0];
    expect(supplement("[pp. 158--162, *ch. 2*]")).toMatchObject({ supplement: "pp. 158–162, ch. 2" });
    expect(supplement('"p. 3"')).toMatchObject({ supplement: "p. 3" });
    for (const other of ["none", "page", "[]", '""']) expect(supplement(other), other).not.toHaveProperty("supplement");
  });

  test("comments between arguments", () => {
    const result = parser.parse(note("", { tags: '( // one\n "a", /* two */ "b" )' }));
    expect(result.note?.tags).toEqual(["a", "b"]);
    expect(result.diagnostics).toEqual([]);
  });

  test("authors", () => {
    const authors = (author: string) => parser.parse(note("", { author })).note?.authors;
    expect(authors('"A"')).toEqual(["A"]);
    expect(authors('("A", "B")')).toEqual(["A", "B"]);
    expect(codes(note("", { author: "3" }))).toEqual(["PKM105"]);
    expect(codes(note("", { author: '""' }))).toEqual(["PKM106"]);
    expect(codes(note("", { author: '("A", 1)' }))).toEqual(["PKM105"]);
  });

  test("a note keeps its valid properties", () => {
    const { note: metadata, diagnostics } = parser.parse(note("", { status: '"x"', tags: '("a", 1)' }));
    expect(metadata).toMatchObject({ title: "Title", tags: ["a"] });
    expect(metadata).not.toHaveProperty("status");
    expect(diagnostics.map(({ code }) => code)).toEqual(["PKM106", "PKM105"]);
  });

  test("a note with an invalid identifier is not indexed", () => {
    expect(parser.parse(note("", { id: '"x"' })).note).toBeUndefined();
  });

  test.each([
    ["a variable", "title", "name", "PKM104"],
    ["none outside extra", "description", "none", "PKM105"],
    ["an incomplete date", "modified", "datetime(year: 2026, month: 1)", "PKM104"],
    ["February 29 of a common year", "modified", "datetime(year: 2100, month: 2, day: 29)", "PKM106"],
    ["an uppercase type", "type", '"Concept"', "PKM106"],
    ["an uppercase UUID", "projects", `("${id.toUpperCase()}",)`, "PKM106"],
    ["a dynamic custom property", "extra", "(a: 1 + 1)", "PKM104"],
  ])("%s", (_, name, value, code) => {
    expect(codes(note("", { [name]: value }))).toEqual([code]);
  });

  test("relations keep their valid targets, in order", () => {
    const other = id.replace("8", "9");
    const value = `(supports: ("${id}", "x", 1, "${other}"), derived-from: ("${id}",), "Bad key": (), a: "${id}", b: ("${id}"))`;
    const { note: metadata, diagnostics } = parser.parse(note("", { relations: value }));
    expect(metadata?.relations.map(({ type, target }) => [type, target])).toEqual([
      ["supports", id],
      ["supports", other],
      ["derived-from", id],
    ]);
    expect(diagnostics.map(({ code }) => code).sort()).toEqual(["PKM105", "PKM105", "PKM105", "PKM106", "PKM106"]);
    expect(codes(note("", { relations: `("${id}",)` }))).toEqual(["PKM105"]);
    expect(codes(note("", { relations: "(:)" }))).toEqual([]);
  });

  test("a single item without comma is explained", () => {
    expect(parser.parse(note("", { tags: '("a")' })).diagnostics[0]?.message).toContain("comma");
  });

  test("unknown properties of a newer schema are not reported", () => {
    expect(codes(note("", { "schema-version": "2", future: "1" }))).toEqual(["PKM108"]);
  });

  test("a nested declaration is misplaced", () => {
    expect(codes(`#[${note("").replace(/.*\n\n#/, "#")}]`)).toEqual(["PKM103"]);
  });
});

describe("anchors and sections", () => {
  test("ranges and titles", () => {
    const source = note(`#anchor("a")
= One _two_ $x^2$ \\#
Text.
== Sub
More.

#anchor("b") // comment
= Next
#anchor("f", uid: "${id}")[
  = Not a section
]`);
    const { sections, fragments, diagnostics } = parser.parse(source);
    expect(diagnostics).toEqual([]);
    expect(sections.map(({ anchor, title, level }) => [anchor, title, level])).toEqual([
      ["a", "One two x^2 #", 1],
      [undefined, "Sub", 2],
      ["b", "Next", 1],
    ]);
    expect(slices(source, sections)[0]).toMatch(/^= One[^]*More\.$/);
    expect(slices(source, sections)[1]).toBe("== Sub\nMore.");
    expect(fragments).toMatchObject([{ anchor: "f", uid: id }]);
    expect(slices(source, fragments)).toEqual(["[\n  = Not a section\n]"]);
  });

  test("invalid fragment uid", () => {
    const { fragments, diagnostics } = parser.parse(note('#anchor("f", uid: "x")[a]'));
    expect(diagnostics.map(({ code }) => code)).toEqual(["PKM106"]);
    expect(fragments).toMatchObject([{ anchor: "f" }]);
  });
});

describe("references", () => {
  test("every form and every context", () => {
    const source = note(`- #note-link("${id}", anchor: "a")[text #citation("key")]
$ x #note-ref("${id}") $
#{ if false { transclude("${id}") } }
#let later() = embed("${id}", anchor: none)
#image("/resources/a.png") #image("relative.png") #resource-link("/resources/b.pdf")
#resource-link("images/c.pdf") #resource-link("https://example.org")[web] #image(bytes("x")) #image(path)
#bibliography(("assets/refs.bib", "/refs.yml")) #let data = json("data.json")
#read("../up.txt")`);
    const { references, diagnostics } = parser.parse(source);
    expect(diagnostics).toEqual([]);
    expect(references.map(({ range, targetRange, ...reference }) => reference)).toEqual([
      { kind: "link", id, anchor: "a" },
      { kind: "citation", key: "key" },
      { kind: "ref", id },
      { kind: "transclude", id },
      { kind: "embed", id },
      { kind: "resource", path: "/resources/a.png" },
      { kind: "resource", path: "relative.png" },
      { kind: "resource", path: "/resources/b.pdf" },
      { kind: "resource", path: "images/c.pdf" },
      { kind: "resource", path: "assets/refs.bib" },
      { kind: "resource", path: "/refs.yml" },
      { kind: "resource", path: "data.json" },
      { kind: "resource", path: "../up.txt" },
    ]);
    expect(slices(source, references)[2]).toBe(`note-ref("${id}")`);
    expect(slices(source, references.map(({ targetRange }) => ({ range: targetRange })))[2]).toBe(`"${id}"`);
  });

  test("comments, strings and raw blocks are ignored", () => {
    const source = note('// #note-ref(x)\n/* #note-ref(x) */ `#note-ref(x)` #"#note-ref(x)"\n\n```typ\n#note(x)\n```');
    expect(parser.parse(source)).toMatchObject({ references: [], diagnostics: [] });
  });

  test("extraction continues after a syntax error", () => {
    const { note: metadata, references } = parser.parse(note(`#f(1 2)\n\n#note-ref("${id}")`));
    expect(metadata).toBeDefined();
    expect(references).toHaveLength(1);
  });

  test.each([
    '#let note-ref(x) = x',
    '#let (a, embed) = (1, 2)',
    '#let image = 1',
    '#import "/pkm.typ": note-ref as see',
    '#import "x.typ": other as citation',
    '#import "x.typ" as note',
  ])("redefinition: %s", (source) => {
    expect(codes(note(source))).toContain("PKM502");
  });

  test("unrelated names", () => {
    expect(codes(note('#let see = note-ref\n#import "x.typ": a as b\n#f(note: 1)'))).toEqual([]);
  });
});

test("global styles", () => {
  expect(codes(note("#show: theme"))).toEqual([]);
  expect(codes(note("#show: theme.with(toc: true)\n#show: appendix"))).toEqual([]);
  expect(codes(note("#show heading: theme\n#show: other.with()"))).toEqual(["PKM501", "PKM501"]);
  expect(codes(note("#show: x => x\n#[#set text(red)]\n#set text(red)"))).toEqual(["PKM501", "PKM501"]);
  expect(codes(note("#set text(red)", { type: '"composite"' }))).toEqual([]);
});

test("searchable text", () => {
  const { text } = parser.parse(
    note('= Title _here_\n\nOne *two* `raw` $x + y$ three. // no\n\n- item #emph[inside] #f("no", k: [yes])\n#let a = 1'),
  );
  expect(text.replace(/\s+/g, " ")).toBe("Title here One two raw three. item inside yes");
});
