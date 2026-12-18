import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { fixtureRoot, TestBase } from "../support/base.ts";

describe("valid base", () => {
  test("manifest", async () => {
    const base = TestBase.fromFixture("valid");
    const result = await base.indexer.updateAll();
    expect(result.failures).toEqual([]);
    expect(result.updated).toHaveLength(5);
    const expected = readFileSync(join(fixtureRoot, "valid/.pkm/manifest.json"), "utf8");
    expect(base.manifest()).toEqual(JSON.parse(expected));
  });

  test("no diagnostics", async () => {
    const base = TestBase.fromFixture("valid");
    await base.indexer.updateAll();
    expect(await base.codes()).toEqual({});
  });
});

describe("invalid bases", () => {
  const expectedCode = (source: string) => /^\/\/ expect: (PKM\d{3})$/m.exec(source)?.[1];

  test.each(readdirSync(join(fixtureRoot, "invalid")))("%s", async (name) => {
    const path = join(fixtureRoot, "invalid", name);
    const files = name.endsWith(".typ")
      ? { [name]: readFileSync(path, "utf8") }
      : Object.fromEntries(
          readdirSync(path).map((file) => [file, readFileSync(join(path, file), "utf8")]),
        );
    const base = new TestBase(files);
    await base.indexer.updateAll();
    expect(await base.codes()).toEqual(
      Object.fromEntries(Object.entries(files).map(([file, text]) => [file, [expectedCode(text)]])),
    );
  });
});
