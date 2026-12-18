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
    "b.typ": simple(2, '#image("/r/b.png") #citation("absent") #resource-link("r/a.png") #image("/../x") #image("/r")'),
    "r/a.png": "",
    "bibliography/refs.bib": "@book{known, title = {T}}",
  });
  expect(codes).toEqual({ "b.typ": Array(5).fill("PKM404") });
  expect(base.manifest().citations).toEqual(["known"]);

  base.write("bibliography/refs.bib", "@book{absent, title = {T}}");
  await base.indexer.update(["bibliography/refs.bib"]);
  expect(await base.codes()).toMatchObject({ "a.typ": ["PKM404"] });
  base.remove("bibliography");
  await base.indexer.update(["bibliography"]);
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
