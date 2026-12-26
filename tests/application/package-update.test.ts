import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, onTestFinished, test } from "vitest";
import { packageStatus, updatePackage } from "../../src/application/package-update.ts";
import { completeConfiguration } from "../../src/extraction/configuration.ts";
import { syntaxParser } from "../support/parser.ts";

const repository = join(import.meta.dirname, "../..");
const reference = readFileSync(join(repository, "base/pkm.typ"), "utf8");

/** `pkm.typ` as created by version 0.1.0, with a setting changed by the user. */
const oldConfiguration = `#import "/packages/pkm/lib.typ": setup

#let (
  note, anchor, note-link, note-ref, resource-link, citation, transclude, embed, note-info,
) = setup(
  manifest: json("/.pkm/manifest.json"),
  load: path => include path,
  base-url: "https://example.org/", // mine
)

#let mine = 1
`;

const added = [
  ...["note-list", "due", "priority", "done", "theme", "appendix", "info-box", "tip-box", "warning-box", "important-box", "proof-box", "question-box"],
  ...["note-url", "link-color", "fonts", "lang", "author", "toc", "types", "theme"],
];

describe("configuration", () => {
  const complete = (source: string) => completeConfiguration(syntaxParser, source, reference);

  test("missing names and settings are added, the rest is kept", () => {
    const { source, added: names } = complete(oldConfiguration)!;
    expect(names).toEqual(added);
    expect(syntaxParser.parse(source).errors).toEqual([]);
    expect(source).toContain("note-info,\n  note-list,\n  due,\n  priority,\n  done,\n  theme,\n  appendix,\n");
    expect(source).toContain('base-url: "https://example.org/", // mine\n  // Links to notes');
    expect(source).toContain("\n#let mine = 1\n");
    expect(complete(source)).toEqual({ source, added: [] });
  });

  test("an up-to-date file is not changed", () => {
    expect(complete(reference)).toEqual({ source: reference, added: [] });
  });

  test("compact lists, without trailing commas", () => {
    const { source } = complete("#let (note, theme: t) = setup(load: p => include p)")!;
    expect(syntaxParser.parse(source).errors).toEqual([]);
    expect(complete(source)?.added).toEqual([]);
    expect(source).toContain("(note, theme: t,\n  anchor,");
  });

  test.each(["", "#let api = setup()", "#let (note) = other()", "#let (note, = setup("])(
    "unexpected structure: %j",
    (source) => expect(complete(source)).toBeUndefined(),
  );
});

describe("update", () => {
  let root: string;
  let source: string;
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const write = (path: string, content: string | Uint8Array) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  };

  beforeEach(() => {
    const parent = mkdtempSync(join(tmpdir(), "holotyp-"));
    onTestFinished(() => rmSync(parent, { recursive: true }));
    [root, source] = [join(parent, "root"), join(parent, "source")];
    mkdirSync(root);
    cpSync(join(repository, "base"), source, { recursive: true });
    for (const path of ["lib.typ", "typst.toml", "src"]) {
      cpSync(join(repository, "packages/pkm", path), join(source, "packages/pkm", path), { recursive: true });
    }
    // A newer package than the installed one, whatever the version of the repository.
    const manifest = join(source, "packages/pkm/typst.toml");
    writeFileSync(manifest, readFileSync(manifest, "utf8").replace(/^version = ".*"$/m, 'version = "0.10.0"'));
    write("pkm.typ", oldConfiguration);
    write("packages/pkm/lib.typ", "// modified by the user");
    write("packages/pkm/typst.toml", '[package]\nname = "pkm"\nversion = "0.1.0"\n');
    write("packages/pkm/old.bin", new Uint8Array([0xff, 0, 0xfe]));
    write("templates/note.typ", "// my template");
  });

  test("the package is replaced and the previous files are kept", async () => {
    expect(await packageStatus(root, source)).toMatchObject({ installed: "0.1.0", outdated: true });
    const { backup, added: names, configured } = await updatePackage(root, source, syntaxParser);
    expect([backup, names, configured]).toEqual([".pkm/backup/pkm-0.1.0", added, true]);
    expect(await packageStatus(root, source)).toMatchObject({ outdated: false });
    expect(read("packages/pkm/lib.typ")).toBe(readFileSync(join(source, "packages/pkm/lib.typ"), "utf8"));
    expect(existsSync(join(root, "packages/pkm/old.bin"))).toBe(false);
    expect(read("templates/note.typ")).toBe("// my template");
    expect(read(`${backup}/pkm.typ`)).toBe(oldConfiguration);
    expect(read(`${backup}/packages/pkm/lib.typ`)).toBe("// modified by the user");
    expect([...readFileSync(join(root, backup, "packages/pkm/old.bin"))]).toEqual([0xff, 0, 0xfe]);
    expect((await updatePackage(root, source, syntaxParser)).backup).not.toBe(backup);
  });

  test("a customized configuration is not modified", async () => {
    write("pkm.typ", "#let api = setup()");
    expect(await updatePackage(root, source, syntaxParser)).toMatchObject({ configured: false });
    expect(read("pkm.typ")).toBe("#let api = setup()");
  });

  test("versions are compared as numbers", async () => {
    write("packages/pkm/typst.toml", '[package]\nversion = "0.9.0"');
    expect(await packageStatus(root, source)).toMatchObject({ installed: "0.9.0", outdated: true });
    rmSync(join(root, "packages/pkm/typst.toml"));
    expect(await packageStatus(root, source)).not.toHaveProperty("installed");
  });

  test("a package made before versions restarted is older than any released one", async () => {
    const provided = join(source, "packages/pkm/typst.toml");
    // As in the repository, then once released versions have reached those of the development.
    for (const available of ["0.1.0", "0.10.0", "0.14.0"]) {
      writeFileSync(provided, readFileSync(provided, "utf8").replace(/^version = ".*"$/m, `version = "${available}"`));
      for (const installed of ["0.10.0", "0.13.0"]) {
        write("packages/pkm/typst.toml", `[package]\nversion = "${installed}"\n`);
        expect(await packageStatus(root, source)).toEqual({ installed, available, outdated: true, isPrerelease: true });
      }
      await updatePackage(root, source, syntaxParser);
      expect(await packageStatus(root, source)).toEqual({
        installed: available, available, outdated: false, isPrerelease: false,
      });
    }
    // The first released package does not have the mark.
    write("packages/pkm/typst.toml", '[package]\nversion = "0.1.0"\n');
    writeFileSync(provided, readFileSync(provided, "utf8").replace(/^version = ".*"$/m, 'version = "0.1.0"'));
    expect(await packageStatus(root, source)).toMatchObject({ outdated: false, isPrerelease: false });
  });

  test("the package of the repository has the mark of released versions", () => {
    expect(readFileSync(join(repository, "packages/pkm/typst.toml"), "utf8")).toMatch(/\[tool\.holotyp\]\nnumbering = "release"\n/);
  });

  test("a linked package is not overwritten", async () => {
    rmSync(join(root, "packages/pkm"), { recursive: true });
    // On Windows, a junction does not require any privilege. The type is ignored elsewhere.
    symlinkSync(join(source, "packages/pkm"), join(root, "packages/pkm"), "junction");
    await expect(updatePackage(root, source, syntaxParser)).rejects.toThrow("link");
  });
});
