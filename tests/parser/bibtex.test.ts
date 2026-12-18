import { expect, test } from "vitest";
import { bibtexEntries } from "../../src/bibliography/bibtex.ts";

const describe = (source: string) =>
  bibtexEntries(source).map(({ title, authors, year }) => [title, authors, year]);

test("fields, accents and names", () => {
  expect(describe(String.raw`
    @book{a, title = {{G}aussian Processes for {Machine Learning}}, author = "Rasmussen, Carl Edward and Williams, Christopher K. I.", year = 2006}
    @article(b, author = {Karhunen, K. and M. Lo{\`e}ve}, Title = "{\"U}ber \v{c}a\ss e -- et l'\'{e}t\'e", date = {1947-05-01})
    @misc{c, author = {{Research and Development Group}}, note = {x, y = z}, year = {in press}}
    @inproceedings{d, editor = {Ludwig van Beethoven and de la Vall{\'e}e Poussin, Charles and
      \O ystein Ore}, title = {50\% of~$x_1$}}
    @string{jan = "January"}
    @online{e}
  `)).toEqual([
    ["Gaussian Processes for Machine Learning", ["Rasmussen", "Williams"], "2006"],
    ["Über čaße – et l'été", ["Karhunen", "Loève"], "1947"],
    [undefined, ["Research and Development Group"], undefined],
    ["50% of $x_1$", ["van Beethoven", "de la Vallée Poussin", "Ore"], undefined],
    [undefined, [], undefined],
  ]);
});

test("ranges and malformed entries", () => {
  const source = "Text @misc{a, title = {A}}\n@misc{b, title = {B\n@misc{c, , bad, title = {C}}";
  const entries = bibtexEntries(source);
  expect(entries.map(({ key, title }) => [key, title])).toEqual([["a", "A"], ["b", undefined], ["c", "C"]]);
  expect(source.slice(entries[0]!.start, entries[0]!.end)).toBe("@misc{a, title = {A}}");
  for (let length = 0; length <= source.length; length++) bibtexEntries(source.slice(0, length));
});
