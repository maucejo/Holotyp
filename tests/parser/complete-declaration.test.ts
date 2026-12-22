import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { completeDeclaration, type NewNote } from "../../src/extraction/complete-declaration.ts";
import { codes, parser } from "../support/parser.ts";

const values: NewNote = {
  id: "3f2b8c1e-7a4d-4e9b-9c55-1d2e3f4a5b6c",
  title: 'A "quoted" \\ title',
  created: { year: 2026, month: 12, day: 18 },
};

const template = (name: string) =>
  readFileSync(new URL(`../../templates/${name}.typ`, import.meta.url), "utf8");

describe("provided templates", () => {
  test.each(["note", "composite"])("%s", (name) => {
    const result = completeDeclaration(parser, template(name), values);
    expect(codes(result)).toEqual([]);
    expect(parser.parse(result).note).toMatchObject({
      id: values.id,
      title: values.title,
      created: "2026-12-18",
    });
  });

  test("layout", () => {
    expect(completeDeclaration(parser, template("note"), { ...values, type: "daily" })).toBe(
      `#import "/pkm.typ": *

#note(
  schema-version: 1,
  id: "${values.id}",
  title: "A \\"quoted\\" \\\\ title",
  type: "daily",
  status: "draft",
  created: datetime(year: 2026, month: 12, day: 18),
  tags: (),
)

#show: theme.with(
  // abstract: [],
  // toc: true,
)

`,
    );
  });
});

test.each([
  ["#note()", { key: 'a"b' }],
  ["#note(tags: ())", { key: 'a"b' }],
  ["#note(extra: (:))", { key: 'a"b' }],
  ["#note(extra: ( ))", { key: 'a"b' }],
  ['#note(extra: (room: "12", read: true))', { key: 'a"b', room: "12", read: true }],
])("custom properties in %j", (source, extra) => {
  const result = completeDeclaration(parser, source, { ...values, extra: { key: 'a"b' } });
  expect(codes(result)).not.toContain("PKM001");
  expect(parser.parse(result).note?.extra).toEqual(extra);
});

test.each(["#note()", "#note(tags: ())", "#note(\n  tags: (),\n)", "#note(schema-version: 1)"])(
  "%j",
  (source) => {
    const result = completeDeclaration(parser, source, values);
    expect(codes(result)).not.toContain("PKM001");
    expect(parser.parse(result).note).toMatchObject({ id: values.id, title: values.title });
  },
);

test.each(["", "text #note()", "#note()\n#note()", "#note("])("invalid template %j", (source) => {
  expect(() => completeDeclaration(parser, source, values)).toThrow("Invalid template");
});
