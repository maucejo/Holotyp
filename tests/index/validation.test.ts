import { renameSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { bibtexEntries } from "../../src/bibliography/bibtex.ts";
import { components } from "../../src/graph/components.ts";
import { validateBase } from "../../src/validation/validate-base.ts";
import { TestBase } from "../support/base.ts";
import { note } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "", args: Record<string, string> = {}) =>
  note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });

async function validate(files: Record<string, string>) {
  const base = new TestBase(files);
  await base.indexer.updateAll();
  return { base, codes: await base.codes() };
}

test("resources and citations", async () => {
  const { base, codes } = await validate({
    "a.typ": simple(1, '#image("/r/a.png") #citation("known")'),
    "b.typ": simple(2, '#image("/r/b.png") #citation("absent") #resource-link("r/a.png") #image("/../x") #image("/r") #image("../x")'),
    "r/a.png": "",
    "bibliography/refs.bib": "@book{known, title = {T}}",
  });
  expect(codes).toEqual({ "b.typ": Array(5).fill("PKM404") });
  const messages = (await validateBase(base.index, base.files)).get("b.typ")!.map(({ message }) => message);
  expect(messages.filter((message) => message.includes("outside the base"))).toHaveLength(2);
  expect(base.manifest().citations).toEqual(["known"]);

  base.write("bibliography/refs.bib", "@book{absent, title = {T}}");
  await base.indexer.update(["bibliography/refs.bib"]);
  expect(await base.codes()).toMatchObject({ "a.typ": ["PKM404"] });
  base.remove("bibliography");
  await base.indexer.update(["bibliography"]);
  expect(base.index.citations()).toEqual([]);
});

test("duplicated citation keys", async () => {
  const { base, codes } = await validate({
    "a.typ": simple(1, '#citation("k")'),
    "a/refs.bib": "@book{k, title = {One}, year = 2001}\n@book{same, title = {Same}}\n@book{twice, title = {T}}\n@book{twice, title = {T}}",
    "b/refs.bib": "@book{same, title = {{Same}}}\n@book{k, title = {Two}}",
  });
  // The same reference in the bibliographies of two documents is not a problem.
  expect(codes).toEqual({ "a/refs.bib": ["PKM409"], "b/refs.bib": ["PKM409"] });
  const [other] = (await validateBase(base.index, base.files)).get("b/refs.bib")!;
  expect(other!.message).toBe("The key `k` is already used in `a/refs.bib`: this entry is ignored.");
  expect(base.index.citations().map(({ key, path }) => [key, path])).toEqual([
    ["k", "a/refs.bib"], ["same", "a/refs.bib"], ["twice", "a/refs.bib"],
  ]);
  expect(base.manifest().citations).toEqual(["k", "same", "twice"]);

  // The other entry takes over, even if its file has only ever given duplicates.
  base.remove("a");
  await base.indexer.update(["a"]);
  expect(await base.codes()).toEqual({});
  expect(base.index.citations().map(({ key, title }) => [key, title])).toEqual([["k", "Two"], ["same", "Same"]]);
});

test("paths relative to the note, and bibliographies in any folder", async () => {
  const { base, codes } = await validate({
    "projects/a/note.typ": simple(1, [
      '#image("images/fig.png") #image("./images/../images/fig.png") #image("/projects/a/images/fig.png")',
      '#resource-link("../shared/data.csv") #bibliography(("assets/refs.bib", "assets/refs.yml"))',
      '#citation("local") #citation("hay") #image("images/missing.png") #read("../../../x")',
    ].join("\n")),
    "projects/a/images/fig.png": "",
    "projects/shared/data.csv": "",
    "projects/a/assets/refs.bib": "@book{local, title = {L}}",
    "projects/a/assets/refs.yml": "hay:\n  type: book\n  title: H\n",
    // Not a bibliography: no entry.
    "config/settings.yml": "server:\n  port: 80\n",
  });
  expect(codes).toEqual({ "projects/a/note.typ": ["PKM404", "PKM404"] });
  expect(base.manifest().citations).toEqual(["hay", "local"]);

  // A renamed folder takes its bibliography along.
  renameSync(join(base.root, "projects/a"), join(base.root, "projects/b"));
  await base.indexer.update(["projects/a", "projects/b"]);
  expect(base.index.citations().map(({ path }) => path).sort()).toEqual([
    "projects/b/assets/refs.bib", "projects/b/assets/refs.yml",
  ]);
  base.remove("projects/b/assets");
  await base.indexer.update(["projects/b/assets"]);
  expect(base.index.citations()).toEqual([]);
});

test("fragments by uid, and malformed identifiers", async () => {
  const { codes } = await validate({
    "a.typ": simple(1, `#anchor("f", uid: "${uuid(9)}")[x]`),
    "b.typ": simple(2, `#note-ref("${uuid(9)}") #embed("${uuid(9)}") #note-ref("${uuid(1)}", anchor: "f")`),
    "c.typ": simple(3, `#note-ref("x") #note-ref("${uuid(9)}", anchor: "f")`),
  });
  expect(codes).toEqual({ "c.typ": ["PKM401", "PKM402"] });
});

test("references to a duplicated identifier", async () => {
  const { base, codes } = await validate({
    "a.typ": simple(1),
    "b.typ": simple(2, `#anchor("f", uid: "${uuid(1)}")[x]`),
    "c.typ": simple(3, `#note-ref("${uuid(1)}")`),
  });
  expect(codes).toEqual({ "a.typ": ["PKM405"], "b.typ": ["PKM405"], "c.typ": ["PKM401"] });
  const diagnostics = await validateBase(base.index, base.files);
  expect(diagnostics.get("c.typ")?.[0]?.message).toContain("more than once");
});

test("projects", async () => {
  const { codes } = await validate({
    "p.typ": simple(1, "", { type: '"project"' }),
    "a.typ": simple(2, "", { projects: `("${uuid(1)}",)` }),
    "b.typ": simple(3, "", { projects: `("${uuid(2)}", "${uuid(8)}")` }),
  });
  expect(codes).toEqual({ "b.typ": ["PKM407", "PKM407"] });
});

test("relations", async () => {
  const { codes } = await validate({
    "a.typ": simple(1, `#anchor("f", uid: "${uuid(7)}")[x]`),
    "b.typ": simple(2, "", { relations: `(supports: ("${uuid(1)}", "${uuid(8)}"), extends: ("${uuid(2)}", "${uuid(7)}"))` }),
  });
  expect(codes).toEqual({ "b.typ": ["PKM401", "PKM408", "PKM408"] });
});

test("indirect cycles, without reporting notes that only lead to them", async () => {
  const include = (n: number) => `#transclude("${uuid(n)}")`;
  const { codes } = await validate({
    "a.typ": simple(1, include(2)),
    "b.typ": simple(2, `${include(3)} ${include(4)}`),
    "c.typ": simple(3, `${include(1)} #note-ref("${uuid(1)}")`),
    "d.typ": simple(4),
    "e.typ": simple(5, include(1)),
  });
  expect(codes).toEqual({ "a.typ": ["PKM406"], "b.typ": ["PKM406"], "c.typ": ["PKM406"] });
});

test("components of a long chain and of random graphs", () => {
  const chain = Array.from({ length: 50_000 }, (_, i) => i);
  expect(new Set(components(chain, (i) => (i + 1 < chain.length ? [i + 1] : [])).values()).size).toBe(50_000);

  let seed = 1;
  const random = (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
  for (let round = 0; round < 200; round++) {
    const nodes = Array.from({ length: 8 }, (_, i) => i);
    const edges = nodes.map(() => nodes.filter(() => random(6) === 0));
    const reachable = nodes.map((start) => {
      const seen = new Set([start]);
      for (const node of seen) for (const next of edges[node]!) seen.add(next);
      return seen;
    });
    const result = components(nodes, (node) => edges[node]!);
    for (const a of nodes) {
      for (const b of nodes) {
        const connected = reachable[a]!.has(b) && reachable[b]!.has(a);
        expect(result.get(a) === result.get(b)).toBe(connected);
      }
    }
  }
});

test("BibTeX keys", () => {
  const source = `% comment
@Article{doe:2020, title = {An {@book{nested,}} title}, email = "a@b.c"}
@comment{@book{ignored, }}
@string{name = "x"}
@book ( parens_2021 , title = {T} )
@misc{unclosed, title = {T
@misc{last+1,}
@misc{only}
@misc{é-key, }`;
  expect(bibtexEntries(source).map(({ key }) => key)).toEqual([
    "doe:2020", "parens_2021", "unclosed", "last+1", "only", "é-key",
  ]);
});
