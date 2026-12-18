import { describe, expect, test } from "vitest";
import { codes, fixtures, parser } from "../support/parser.ts";

/** Codes that require the index of the base. */
const baseCodes = ["PKM401", "PKM402", "PKM404", "PKM405", "PKM406", "PKM407", "PKM408"];

describe("valid notes", () => {
  test.each(fixtures("valid"))("$path", ({ source }) => {
    const { note, diagnostics } = parser.parse(source);
    expect(diagnostics).toEqual([]);
    expect(note).toBeDefined();
  });
});

describe("invalid notes", () => {
  test.each(fixtures("invalid"))("$path", ({ source }) => {
    const expected = /^\/\/ expect: (PKM\d{3})$/m.exec(source)?.[1];
    expect(expected).toBeDefined();
    expect(codes(source)).toEqual(baseCodes.includes(expected!) ? [] : [expected]);
  });
});

test("truncated notes never throw", () => {
  for (const { source } of [...fixtures("valid"), ...fixtures("invalid")]) {
    for (let length = 0; length <= source.length; length++) {
      const { sections, fragments, references, tasks, diagnostics } = parser.parse(
        source.slice(0, length),
      );
      for (const { range } of [...sections, ...fragments, ...references, ...tasks, ...diagnostics]) {
        expect(range.start).toBeLessThanOrEqual(range.end);
        expect(range.end).toBeLessThanOrEqual(length);
      }
    }
  }
});
