import { expect, test } from "vitest";
import { toggleTask } from "../../src/extraction/tasks.ts";
import { codes, note, parser, syntaxParser } from "../support/parser.ts";

const uuid = "00000000-0000-4000-8000-000000000001";
const tasks = (body: string) => parser.parse(note(body)).tasks.map(({ range, ...task }) => task);

test("state and details", () => {
  expect(tasks([
    '- [ ] Read *the* proof #due("2027-01-15") #priority("high") again',
    '- [x] Done #done("2026-12-18") #priority("normal")',
    '- [ ] Not done yet #done("2026-12-18")',
    "- [x]",
    "- [ ]text",
    "- [X] other",
    "- item",
    "+ [ ] numbered",
  ].join("\n"))).toEqual([
    { text: "Read the proof again", done: false, due: "2027-01-15", priority: "high" },
    { text: "Done", done: true, completed: "2026-12-18" },
    { text: "Not done yet", done: false },
    { text: "", done: true },
  ]);
});

test("nested tasks, blocks and references", () => {
  expect(tasks([
    `- [ ] Read #note-ref("${uuid}") and #citation("key")`,
    '  - [x] Part #due("2027-01-15")',
    "#info-box[",
    "  - [ ] In a box",
    "]",
    "`- [ ] raw`",
    "// - [ ] comment",
  ].join("\n"))).toEqual([
    { text: "Read \uFFFC and \uFFFC", done: false },
    { text: "Part", done: true, due: "2027-01-15" },
    { text: "In a box", done: false },
  ]);
});

test("the range is that of the text", () => {
  const source = note('- [ ] One\n  two #due("2027-01-15") \n  - sub\n\nText');
  const { range } = parser.parse(source).tasks[0]!;
  expect(source.slice(range.start, range.end)).toBe('[ ] One\n  two #due("2027-01-15")');
});

test.each([
  ['- [ ] a #due("2027-02-30")', "PKM601"],
  ["- [ ] a #due(datetime.today())", "PKM601"],
  ['- [ ] a #priority("urgent")', "PKM601"],
  ['- [x] a #done("today")', "PKM601"],
  ['#due("2027-01-15")', "PKM602"],
  ['- a #priority("high")', "PKM602"],
])("%s", (body, code) => {
  expect(codes(note(body))).toEqual([code]);
});

test.each([
  ["- [ ] a", '- [x] a #done("2026-12-18")'],
  ["- [ ]", '- [x] #done("2026-12-18")'],
  ['- [ ] a #due("2027-01-15")\n  - b', '- [x] a #due("2027-01-15") #done("2026-12-18")\n  - b'],
  ['- [ ] a #done("2020-01-01") b', '- [x] a #done("2026-12-18") b'],
  ['- [x] a #done("2026-12-18") b', "- [ ] a b"],
  ["- [x] a", "- [ ] a"],
])("toggle %s", (before, after) => {
  const edits = toggleTask(syntaxParser, before, ([task]) => task, "2026-12-18")!;
  const apply = (source: string) =>
    edits
      .toSorted((a, b) => b.start - a.start)
      .reduce((text, { start, end, text: added }) => text.slice(0, start) + added + text.slice(end), source);
  expect(apply(before)).toBe(after);
});
