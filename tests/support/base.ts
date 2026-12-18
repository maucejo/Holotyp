import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { onTestFinished } from "vitest";
import { Indexer } from "../../src/indexing/indexer.ts";
import { manifestPath, type Manifest } from "../../src/resolution/manifest.ts";
import { NodeFileStore } from "../../src/storage/node-file-store.ts";
import { SqliteIndexStore } from "../../src/storage/sqlite-index-store.ts";
import { validateBase } from "../../src/validation/validate-base.ts";
import { parser } from "./parser.ts";

export const fixtureRoot = join(import.meta.dirname, "../fixtures/documents");

/** A knowledge base in a temporary folder, deleted at the end of the test. */
export class TestBase {
  readonly root = mkdtempSync(join(tmpdir(), "holotyp-"));
  readonly files = new NodeFileStore(this.root);
  index = new SqliteIndexStore(this.indexPath);
  indexer = new Indexer(this.files, this.index, parser);

  constructor(files: Record<string, string> = {}) {
    for (const [path, content] of Object.entries(files)) this.write(path, content);
    onTestFinished(() => {
      this.index.close();
      rmSync(this.root, { recursive: true, force: true });
    });
  }

  static fromFixture(path: string): TestBase {
    const base = new TestBase();
    cpSync(join(fixtureRoot, path), base.root, {
      recursive: true,
      filter: (source) => !source.endsWith(".pkm"),
    });
    return base;
  }

  get indexPath(): string {
    return join(this.root, ".pkm/index.sqlite");
  }

  write(path: string, content: string): void {
    mkdirSync(dirname(join(this.root, path)), { recursive: true });
    writeFileSync(join(this.root, path), content);
  }

  remove(path: string): void {
    rmSync(join(this.root, path), { recursive: true });
  }

  /** Closes the index and opens it again, as when VSCode restarts. */
  reopen(): void {
    this.index.close();
    this.index = new SqliteIndexStore(this.indexPath);
    this.indexer = new Indexer(this.files, this.index, parser);
  }

  manifest(): Manifest {
    return JSON.parse(readFileSync(join(this.root, manifestPath), "utf8"));
  }

  /** Content of the index, without what depends on its history. */
  content(): unknown {
    const { index } = this;
    return {
      files: index.files(),
      notes: index.notes(),
      citations: index.citations(),
      diagnostics: [...index.diagnostics()],
    };
  }

  /** Diagnostic codes, by path. */
  async codes(): Promise<Record<string, string[]>> {
    const diagnostics = await validateBase(this.index, this.files);
    return Object.fromEntries(
      [...diagnostics].map(([path, items]) => [path, items.map(({ code }) => code)]),
    );
  }
}
