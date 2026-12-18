import type { Clock, IdGenerator } from "../domain/environment.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import { isNotePath } from "../domain/paths.ts";
import type { FileStore, IndexedNote } from "../domain/stores.ts";
import { slug } from "../domain/text.ts";
import { completeDeclaration } from "../extraction/complete-declaration.ts";
import type { Indexer } from "../indexing/indexer.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface CreateNoteOptions {
  title: string;
  /** Path of the template, such as `templates/note.typ`. */
  template: string;
  /** Default: the type of the template. */
  type?: string;
  /** Default: the usual folder of the type. */
  folder?: string;
}

/** See § 3.4 of the document format specification. */
const usualFolders = new Map([
  ["capture", "inbox"],
  ["daily", "daily"],
  ["project", "projects"],
  ["composite", "publications"],
]);

export class NoteService {
  readonly #files: FileStore;
  readonly #parser: NoteParser;
  readonly #indexer: Indexer;
  readonly #snapshots: SnapshotProvider;
  readonly #clock: Clock;
  readonly #ids: IdGenerator;

  constructor(dependencies: {
    files: FileStore;
    parser: NoteParser;
    indexer: Indexer;
    snapshots: SnapshotProvider;
    clock: Clock;
    ids: IdGenerator;
  }) {
    this.#files = dependencies.files;
    this.#parser = dependencies.parser;
    this.#indexer = dependencies.indexer;
    this.#snapshots = dependencies.snapshots;
    this.#clock = dependencies.clock;
    this.#ids = dependencies.ids;
  }

  /** Creates and indexes a note. Never overwrites a file. */
  async create(options: CreateNoteOptions): Promise<{ path: string; id: string }> {
    const title = options.title.trim();
    if (title === "") throw new Error("A note must have a title.");
    if (!(await this.#files.stat(options.template))) {
      throw new Error(`The template does not exist: ${options.template}`);
    }
    const id = this.#ids.uuid();
    const source = completeDeclaration(this.#parser, await this.#files.read(options.template), {
      id,
      title,
      created: this.#clock.today(),
      ...(options.type !== undefined && { type: options.type }),
    });
    const { note, diagnostics } = this.#parser.parse(source);
    if (!note?.type) {
      const error = diagnostics.find(({ severity }) => severity === "error");
      throw new Error(`The note would be invalid: ${error?.message ?? "unknown error."}`);
    }

    const folder = (options.folder ?? usualFolders.get(note.type) ?? "notes").replace(/^\/+|\/+$/g, "");
    const prefix = folder === "" ? "" : `${folder}/`;
    if (!isNotePath(`${prefix}note.typ`)) {
      throw new Error(`Notes cannot be created in this folder: ${folder}`);
    }
    const path = await this.#createFile(`${prefix}${slug(title)}`, source);
    await this.#indexer.update([path]);
    return { path, id };
  }

  /** Paths of the available templates. */
  async templates(): Promise<string[]> {
    return (await this.#files.list())
      .map(({ path }) => path)
      .filter((path) => path.startsWith("templates/") && path.endsWith(".typ"))
      .sort();
  }

  /** Every note, sorted by path. */
  list(): IndexedNote[] {
    return this.#snapshots.current().notes;
  }

  get(path: string): IndexedNote | undefined {
    return this.#snapshots.current().note(path);
  }

  /** Returns `undefined` if the identifier is unknown or used more than once. */
  getById(id: string): IndexedNote | undefined {
    const target = this.#snapshots.current().resolver.resolve(id);
    return target.found && !target.fragment ? target.note : undefined;
  }

  async #createFile(base: string, source: string): Promise<string> {
    for (let suffix = 1; ; suffix++) {
      const path = suffix === 1 ? `${base}.typ` : `${base}-${suffix}.typ`;
      // `pkm.typ`, at the root, is reserved.
      if (isNotePath(path) && (await this.#files.create(path, source))) return path;
    }
  }
}
