import { chmodSync, existsSync, renameSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";
import { SqliteIndexStore } from "../../src/storage/sqlite-index-store.ts";
import { TestBase } from "../support/base.ts";
import { note, parser } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "", args: Record<string, string> = {}) =>
  note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });

/** The permissions of Windows are not those of `chmod`, and root can read everything. */
const canBlockReading = process.platform !== "win32" && process.getuid?.() !== 0;

/** The index must be the same as if it had been built from scratch. */
async function expectConsistent(base: TestBase): Promise<void> {
  const content = base.content();
  const manifest = base.manifest();
  await base.indexer.rebuild();
  expect(content).toEqual(base.content());
  expect(manifest).toEqual(base.manifest());
}

describe("updates", () => {
  test("only modified files are parsed", async () => {
    const base = new TestBase({ "a.typ": simple(1), "b.typ": simple(2) });
    expect((await base.indexer.updateAll()).updated).toEqual(["a.typ", "b.typ"]);
    expect((await base.indexer.updateAll()).updated).toEqual([]);
    base.reopen();
    base.write("b.typ", simple(2, "Longer."));
    expect((await base.indexer.updateAll()).updated).toEqual(["b.typ"]);
    // Same content, but another date.
    utimesSync(join(base.root, "a.typ"), 1, 1);
    expect((await base.indexer.updateAll()).updated).toEqual([]);
    expect(base.index.files()[0]?.mtime).toBe(1000);
    await expectConsistent(base);
  });

  test("a change of the same size and date is found when the path is given", async () => {
    const base = new TestBase({ "a.typ": simple(1, "one") });
    utimesSync(join(base.root, "a.typ"), 1, 1);
    await base.indexer.updateAll();
    base.write("a.typ", simple(1, "two"));
    utimesSync(join(base.root, "a.typ"), 1, 1);
    expect((await base.indexer.update(["a.typ"])).updated).toEqual(["a.typ"]);
  });

  test("created, moved and deleted files and folders", async () => {
    const base = new TestBase({
      "notes/a.typ": simple(1, `#note-ref("${uuid(2)}")`),
      "notes/sub/b.typ": simple(2),
    });
    await base.indexer.updateAll();

    renameSync(join(base.root, "notes"), join(base.root, "moved"));
    const result = await base.indexer.update(["notes", "moved"]);
    expect(result.updated).toEqual(["moved/a.typ", "moved/sub/b.typ"]);
    expect(result.deleted).toEqual(["notes/a.typ", "notes/sub/b.typ"]);
    expect(base.manifest().notes[uuid(2)]?.path).toBe("moved/sub/b.typ");
    expect(await base.codes()).toEqual({});

    base.remove("moved/sub/b.typ");
    await base.indexer.update(["moved/sub/b.typ"]);
    expect(await base.codes()).toEqual({ "moved/a.typ": ["PKM401"] });
    await expectConsistent(base);
  });

  test("simultaneous updates", async () => {
    const base = new TestBase({ "a.typ": simple(1), "b.typ": simple(2) });
    await Promise.all([
      base.indexer.updateAll(),
      base.indexer.rebuild(),
      base.indexer.update(["a.typ"]),
      base.indexer.updateAll(),
    ]);
    await expectConsistent(base);
    expect(base.index.notes()).toHaveLength(2);
  });

  test("more files than in a batch", async () => {
    const base = new TestBase(
      Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`${i}.typ`, simple(i)])),
    );
    await base.indexer.updateAll();
    expect(base.index.notes()).toHaveLength(120);
  });

  test("excluded files", async () => {
    const base = new TestBase({
      "pkm.typ": "", "packages/p/lib.typ": "", "templates/note.typ": "", ".pkm/a.typ": "",
      ".git/a.typ": "", "notes/.hidden/a.typ": "", "notes/pkm.typ": simple(1), "notes/text.md": "",
    });
    await base.indexer.updateAll();
    await base.indexer.update(["templates/note.typ", "pkm.typ", ".pkm"]);
    expect(base.index.files().map(({ path }) => path)).toEqual(["notes/pkm.typ"]);
  });

  test.skipIf(!canBlockReading)("an unreadable file does not stop indexing", async () => {
    const base = new TestBase({ "a.typ": simple(1), "b.typ": simple(2) });
    chmodSync(join(base.root, "a.typ"), 0);
    const result = await base.indexer.updateAll();
    expect(result.updated).toEqual(["b.typ"]);
    expect(result.failures).toMatchObject([{ path: "a.typ" }]);
    chmodSync(join(base.root, "a.typ"), 0o644);
    expect((await base.indexer.updateAll()).updated).toEqual(["a.typ"]);
  });

  test.skipIf(!canBlockReading)("an unreadable folder keeps what is indexed in it", async () => {
    const base = new TestBase({
      "a.typ": simple(1, '#citation("k")'),
      "private/b.typ": simple(2),
      "private/refs.bib": "@book{k, title = {One}}",
    });
    await base.indexer.updateAll();
    const folder = join(base.root, "private");
    chmodSync(folder, 0);
    try {
      base.write("a.typ", simple(1, 'Longer. #citation("k")'));
      base.write("new.typ", simple(3));
      const all = await base.indexer.updateAll();
      expect(all).toMatchObject({ updated: ["a.typ", "new.typ"], deleted: [], failures: [{ path: "private" }] });

      // With given paths: a file in the folder, a deleted one and a bibliography.
      base.remove("new.typ");
      base.write("other.bib", "@book{o, title = {Other}}");
      const some = await base.indexer.update(["private/b.typ", "new.typ", "other.bib"]);
      expect(some.deleted).toEqual(["new.typ"]);
      expect(some.failures.map(({ path }) => path)).toEqual(["private/b.typ", "private"]);
      // The folder itself.
      expect((await base.indexer.update(["private"])).deleted).toEqual([]);
      expect(base.index.notes().map(({ path }) => path)).toEqual(["a.typ", "private/b.typ"]);
      expect(base.index.citations().map(({ key }) => key)).toEqual(["k", "o"]);
    } finally {
      chmodSync(folder, 0o755);
    }
    expect((await base.indexer.updateAll()).failures).toEqual([]);
    await expectConsistent(base);
  });

  test.skipIf(process.platform === "win32")("a link to itself does not stop indexing", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    symlinkSync("loop.typ", join(base.root, "loop.typ"));
    for (const result of [await base.indexer.updateAll(), await base.indexer.update(["loop.typ"])]) {
      expect(result.failures).toMatchObject([{ path: "loop.typ" }]);
    }
    expect(base.index.notes()).toHaveLength(1);
    // Copying or replacing files must not silently leave some out.
    await expect(base.files.list()).rejects.toThrow(/ELOOP/);
  });

  // Windows does not rename a folder that contains an open file, here the index.
  test.skipIf(process.platform === "win32")("an unavailable base is not emptied", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    await base.indexer.updateAll();
    renameSync(base.root, `${base.root}-moved`);
    try {
      await expect(base.indexer.updateAll()).rejects.toThrow(/ENOENT/);
      expect(base.index.files()).toHaveLength(1);
    } finally {
      renameSync(`${base.root}-moved`, base.root);
    }
  });

  test("a change of case in a name", async ({ skip }) => {
    const base = new TestBase({ "Notes/Kernel.typ": simple(1), "Notes/b.typ": simple(2) });
    if (!existsSync(join(base.root, "notes/kernel.typ"))) skip("the file system distinguishes case");
    await base.indexer.updateAll();
    renameSync(join(base.root, "Notes/Kernel.typ"), join(base.root, "Notes/kernel.typ"));
    const file = await base.indexer.update(["Notes/Kernel.typ", "Notes/kernel.typ"]);
    expect(file).toMatchObject({ updated: ["Notes/kernel.typ"], deleted: ["Notes/Kernel.typ"] });
    expect(await base.codes()).toEqual({});

    renameSync(join(base.root, "Notes"), join(base.root, "notes"));
    await base.indexer.update(["Notes", "notes", "Notes/b.typ"]);
    expect(base.index.files().map(({ path }) => path)).toEqual(["notes/b.typ", "notes/kernel.typ"]);
    expect(await base.codes()).toEqual({});
    await expectConsistent(base);
  });
});

describe("stored data", () => {
  test("a note is read as it was parsed", async () => {
    const source = simple(
      1,
      `#anchor("s")\n= S\nOne two.\n#anchor("f", uid: "${uuid(9)}")[x]\n#citation("k") #citation("k", supplement: [p. 2]) #image("/i.png") #embed("${uuid(2)}", anchor: "z")`,
      { tags: '("B", "a")', aliases: '("y", "x")', extra: "(k: (1, none))", modified: "datetime(year: 2027, month: 1, day: 2)" },
    );
    const base = new TestBase({ "a.typ": source });
    await base.indexer.updateAll();
    const parsed = parser.parse(source);
    const [stored] = base.index.notes();
    expect(stored).toMatchObject({
      ...parsed.note,
      sections: parsed.sections,
      fragments: parsed.fragments,
      references: parsed.references,
      wordCount: 6,
    });
    expect(source.slice(stored!.idRange.start, stored!.idRange.end)).toBe(`"${uuid(1)}"`);
  });

  test("a corrupted index is rebuilt", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    await base.indexer.updateAll();
    base.index.close();
    writeFileSync(base.indexPath, "not a database ".repeat(500));
    base.index = new SqliteIndexStore(base.indexPath);
    base.reopen();
    expect((await base.indexer.updateAll()).updated).toEqual(["a.typ"]);
  });

  test("an index of another version is rebuilt", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    await base.indexer.updateAll();
    const db = new DatabaseSync(base.indexPath);
    db.exec("UPDATE index_state SET value = '999'");
    db.close();
    base.reopen();
    expect(base.index.files()).toEqual([]);
  });

  test("a locked index is not deleted", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    await base.indexer.updateAll();
    const db = new DatabaseSync(base.indexPath);
    db.exec("BEGIN EXCLUSIVE");
    expect(() => new SqliteIndexStore(base.indexPath, { busyTimeout: 10 })).toThrow(/locked/);
    db.exec("ROLLBACK");
    db.close();
    expect(base.index.files()).toHaveLength(1);
  });

  test("a failed transaction changes nothing", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    await base.indexer.updateAll();
    const [file] = base.index.files();
    expect(() =>
      base.index.apply([
        { type: "delete", path: "a.typ" },
        { type: "replace", file: { ...file!, hash: null as never }, parsed: parser.parse("") },
      ]),
    ).toThrow();
    expect(base.index.files()).toEqual([file]);
  });
});

describe("manifest", () => {
  test("written only when its content changes", async () => {
    const base = new TestBase({ "a.typ": simple(1) });
    await base.indexer.updateAll();
    const path = join(base.root, ".pkm/manifest.json");
    utimesSync(path, 1, 1);
    base.write("a.typ", simple(1, "Other text."));
    await base.indexer.updateAll();
    expect(statSync(path).mtimeMs).toBe(1000);
  });

  test("duplicates are left out, and missing titles replaced", async () => {
    const base = new TestBase({
      "a.typ": simple(1),
      "copy.typ": simple(1),
      "untitled.typ": simple(2, `#anchor("f", uid: "${uuid(1)}")[]`, { title: "none" }),
    });
    await base.indexer.updateAll();
    const { notes, fragments } = base.manifest();
    expect(Object.keys(notes)).toEqual([uuid(2)]);
    expect(notes[uuid(2)]?.title).toBe("untitled");
    expect(fragments).toEqual({});
  });
});
