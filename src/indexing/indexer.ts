import { createHash } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { bibliographyEntries } from "../bibliography/entries.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import { isBibliographyPath, isInside, isNotePath } from "../domain/paths.ts";
import type {
  BibliographyEntry,
  FileInfo,
  FileState,
  FileStore,
  IndexChange,
  IndexStore,
} from "../domain/stores.ts";
import { buildManifest, manifestPath } from "../resolution/manifest.ts";

export interface IndexResult {
  /** Files that have been parsed. */
  updated: string[];
  deleted: string[];
  /** Files that could not be processed. Their previous data is kept. */
  failures: { path: string; message: string }[];
}

type Failures = IndexResult["failures"];

/** Files processed between two pauses, so as not to block the host process. */
const batchSize = 50;

/** Keeps the index and the manifest consistent with the files. */
export class Indexer {
  readonly #files: FileStore;
  readonly #index: IndexStore;
  readonly #parser: NoteParser;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(files: FileStore, index: IndexStore, parser: NoteParser) {
    this.#files = files;
    this.#index = index;
    this.#parser = parser;
  }

  /** Processes the files whose date or size has changed. */
  updateAll(): Promise<IndexResult> {
    return this.#enqueue(() => this.#updateAll());
  }

  /** Processes the given files or folders, whether they have been changed, created or deleted. */
  update(paths: string[]): Promise<IndexResult> {
    return this.#enqueue(() => this.#update(paths));
  }

  rebuild(): Promise<IndexResult> {
    return this.#enqueue(() => {
      this.#index.clear();
      return this.#updateAll();
    });
  }

  /** Resolves when the updates already requested are finished. */
  async idle(): Promise<void> {
    await this.#queue;
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(task);
    this.#queue = result.catch(() => {});
    return result;
  }

  async #updateAll(): Promise<IndexResult> {
    const failures: Failures = [];
    const files = await this.#list(failures);
    const known = this.#knownFiles();
    const notes = files.filter(({ path }) => isNotePath(path));
    const present = new Set(notes.map(({ path }) => path));
    const changed = notes.filter(({ path, mtime, size }) => {
      const previous = known.get(path);
      return previous?.mtime !== mtime || previous.size !== size;
    });
    const deleted = [...known.keys()].filter((path) => !present.has(path) && !isUnread(path, failures));
    return this.#process(changed, deleted, files.filter(({ path }) => isBibliographyPath(path)), failures);
  }

  async #update(paths: string[]): Promise<IndexResult> {
    const known = this.#knownFiles();
    const changed = new Map<string, FileInfo>();
    const deleted = new Set<string>();
    let bibliography = paths.some(isBibliographyPath);
    let all: FileInfo[] | undefined;
    const failures: Failures = [];

    const existing = new Map<string, FileInfo>();
    const missing: string[] = [];
    for (const path of new Set(paths)) {
      try {
        const info = await this.#files.stat(path);
        if (info) existing.set(path, info);
        else missing.push(path);
      } catch (error) {
        failures.push(failure(path, error));
      }
    }
    // After `Note.typ` has been renamed to `note.typ`, some file systems still find the old path.
    for (const [path, actual] of await this.#files.actualPaths([...existing.keys()])) {
      if (actual !== path && known.has(path)) deleted.add(path);
      if (isNotePath(actual)) changed.set(actual, { ...existing.get(path)!, path: actual });
    }
    for (const path of missing) {
      // A deleted file, or a folder that has been created, deleted or renamed.
      all ??= await this.#list(failures);
      const contained = all.filter((file) => isInside(file.path, path));
      for (const file of contained) if (isNotePath(file.path)) changed.set(file.path, file);
      for (const file of known.keys()) {
        if ((file === path || isInside(file, path)) && !isUnread(file, failures)) deleted.add(file);
      }
      // The folder may contain bibliography files, or have contained some.
      bibliography ||=
        contained.some((file) => isBibliographyPath(file.path)) ||
        this.#entries().some((citation) => citation.path === path || isInside(citation.path, path));
    }
    for (const path of changed.keys()) deleted.delete(path);

    if (bibliography) all ??= await this.#list(failures);
    return this.#process(
      [...changed.values()],
      [...deleted],
      bibliography ? all?.filter(({ path }) => isBibliographyPath(path)) : undefined,
      failures,
    );
  }

  /** Files that can be read. The others are added to `failures`. */
  #list(failures: Failures): Promise<FileInfo[]> {
    return this.#files.list((path, error) => failures.push(failure(path, error)));
  }

  async #process(
    changed: FileInfo[],
    deleted: string[],
    bibliography: FileInfo[] | undefined,
    unread: Failures,
  ): Promise<IndexResult> {
    const result: IndexResult = { updated: [], deleted: [...deleted].sort(), failures: [...unread] };
    const fail = (path: string, error: unknown) => {
      result.failures.push(failure(path, error));
    };
    const known = this.#knownFiles();
    this.#index.apply(deleted.map((path) => ({ type: "delete", path })));

    for (let start = 0; start < changed.length; start += batchSize) {
      const changes: IndexChange[] = [];
      for (const info of changed.slice(start, start + batchSize)) {
        try {
          const source = await this.#files.read(info.path);
          const hash = createHash("sha256").update(source).digest("hex");
          const file = { ...info, hash };
          if (known.get(info.path)?.hash === hash) {
            changes.push({ type: "touch", file });
          } else {
            changes.push({ type: "replace", file, parsed: this.#parser.parse(source) });
            result.updated.push(info.path);
          }
        } catch (error) {
          fail(info.path, error);
        }
      }
      this.#index.apply(changes);
      await setImmediate();
    }

    if (bibliography) {
      const citations: BibliographyEntry[] = this.#entries().filter(({ path }) => isUnread(path, unread));
      for (const { path } of bibliography) {
        try {
          for (const { start, end, ...entry } of bibliographyEntries(path, await this.#files.read(path))) {
            citations.push({ ...entry, path, range: { start, end } });
          }
        } catch (error) {
          fail(path, error);
          citations.push(...this.#entries().filter((citation) => citation.path === path));
        }
      }
      // The entry used for a duplicated key must not depend on the order in which files are listed.
      citations.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.range.start - b.range.start));
      this.#index.setCitations(citations);
    }

    try {
      await this.#writeManifest();
    } catch (error) {
      fail(manifestPath, error);
    }
    result.updated.sort();
    return result;
  }

  /** Every entry of the bibliography files, including those whose key is duplicated. */
  #entries(): BibliographyEntry[] {
    return [...this.#index.citations(), ...this.#index.duplicateCitations()];
  }

  async #writeManifest(): Promise<void> {
    const manifest = buildManifest(this.#index.notes(), this.#index.citations());
    const content = `${JSON.stringify(manifest, null, 2)}\n`;
    const exists = (await this.#files.stat(manifestPath)) !== undefined;
    if (exists && (await this.#files.read(manifestPath)) === content) return;
    await this.#files.write(manifestPath, content);
  }

  #knownFiles(): Map<string, FileState> {
    return new Map(this.#index.files().map((file) => [file.path, file]));
  }
}

function failure(path: string, error: unknown): Failures[number] {
  return { path, message: error instanceof Error ? error.message : String(error) };
}

/** Whether a file, or a folder that contains it, could not be read: it may still exist. */
function isUnread(path: string, failures: Failures): boolean {
  return failures.some((item) => item.path === path || isInside(path, item.path));
}
