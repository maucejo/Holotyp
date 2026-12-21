import { expect, test } from "vitest";
import { bibliographyEntries } from "../../src/bibliography/entries.ts";
import { hayagrivaEntries } from "../../src/bibliography/hayagriva.ts";

const describe = (source: string) =>
  hayagrivaEntries(source).map(({ key, type, title, authors, year }) => [key, type, title, authors, year]);

test("fields, persons and parents", () => {
  expect(describe(`
rasmussen2006:
  type: Book
  title: Gaussian Processes for Machine Learning
  author: ["Rasmussen, Carl Edward", "Williams, Christopher K. I."]
  date: 2006
ewins:
  type: book
  title:
    value: Modal Testing
    short: Modal
  author: Ewins, D. J.
  date: 2000-05-01
chapter:
  type: chapter
  title: A chapter
  author:
    - name: Beethoven
      given-name: Ludwig
      prefix: van
    - Group of authors
  parent:
    type: book
    editor: Doe, Jane
    date: 1999
edited:
  type: chapter
  parent:
    - type: anthology
      editor: ["Doe, Jane", "Roe, Richard"]
      date: 1999
1984:
  title: 1984
not-an-entry: text
`)).toEqual([
    ["rasmussen2006", "book", "Gaussian Processes for Machine Learning", ["Rasmussen", "Williams"], "2006"],
    ["ewins", "book", "Modal Testing", ["Ewins"], "2000"],
    ["chapter", "chapter", "A chapter", ["van Beethoven", "Group of authors"], "1999"],
    ["edited", "chapter", undefined, ["Doe", "Roe"], "1999"],
    ["1984", "misc", "1984", [], undefined],
  ]);
});

test("ranges and malformed files", () => {
  const source = "# Comment\na:\n  title: A\n\nb: {title: B}\nc:\n  title: [unclosed\n";
  const entries = hayagrivaEntries(source);
  expect(entries.slice(0, 2).map(({ start, end }) => source.slice(start, end))).toEqual([
    "a:\n  title: A\n",
    "b: {title: B}",
  ]);
  expect(hayagrivaEntries("- a\n- b")).toEqual([]);
  // Other YAML files, such as data or settings, give no entry.
  expect(hayagrivaEntries("server:\n  port: 80\nname: x\n")).toEqual([]);
  expect(hayagrivaEntries("")).toEqual([]);
  for (let length = 0; length <= source.length; length++) hayagrivaEntries(source.slice(0, length));
});

test("format chosen by extension", () => {
  expect(bibliographyEntries("bibliography/a.bib", "@book{a, title = {A}}").map(({ key }) => key)).toEqual(["a"]);
  expect(bibliographyEntries("bibliography/a.yaml", "b:\n  title: B").map(({ key }) => key)).toEqual(["b"]);
});
