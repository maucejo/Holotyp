import type { Range } from "../domain/diagnostic.ts";
import { toIsoDate, type Clock, type IdGenerator } from "../domain/environment.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import { isNotePath } from "../domain/paths.ts";
import type { FileStore, IndexedNote } from "../domain/stores.ts";
import { slug } from "../domain/text.ts";
import { completeDeclaration, setModified } from "../extraction/complete-declaration.ts";
import { quote } from "../extraction/values.ts";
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
  /** Content added after that of the template. */
  body?: string;
  /** Custom properties of the note. */
  extra?: Record<string, string>;
}

/** A kind of note that can be created. */
export interface NoteKind {
  name: string;
  template: string;
  /** Absent if the template decides. */
  type?: string;
}

const standardTypes = ["concept", "literature", "capture", "daily", "project", "composite"];
/** Other types with a name and a color in the package: see `_palettes` in `packages/pkm/src/style.typ`. */
export const namedTypes = ["research", "technical", "method", "teaching", "collaboration"];
const defaultTemplate = "templates/note.typ";

/** See § 3.4 of the document format specification. */
const usualFolders = new Map([
  ["capture", "inbox"],
  ["daily", "daily"],
  ["project", "projects"],
  ["composite", "publications"],
]);

function folderOf(type: string): string {
  return usualFolders.get(type) ?? "notes";
}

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
    const completed = completeDeclaration(this.#parser, await this.#files.read(options.template), {
      id,
      title,
      created: this.#clock.today(),
      ...(options.type !== undefined && { type: options.type }),
      ...(options.extra && { extra: options.extra }),
    });
    const source = options.body === undefined ? completed : `${completed.trimEnd()}\n\n${options.body}\n`;
    const { note, diagnostics } = this.#parser.parse(source);
    if (!note?.type) {
      const error = diagnostics.find(({ severity }) => severity === "error");
      throw new Error(`The note would be invalid: ${error?.message ?? "unknown error."}`);
    }

    const folder = (options.folder ?? folderOf(note.type)).replace(/^\/+|\/+$/g, "");
    const prefix = folder === "" ? "" : `${folder}/`;
    if (!isNotePath(`${prefix}note.typ`)) {
      throw new Error(`Notes cannot be created in this folder: ${folder}`);
    }
    const path = await this.#createFile(`${prefix}${slug(title)}`, source);
    await this.#indexer.update([path]);
    return { path, id };
  }

  /** Today's daily note, created if necessary. */
  async daily(): Promise<{ path: string; created: boolean }> {
    const title = toIsoDate(this.#clock.today());
    const existing =
      this.get(`${folderOf("daily")}/${title}.typ`) ??
      this.list().find(({ type, created }) => type === "daily" && created === title);
    if (existing) return { path: existing.path, created: false };
    const { path } = await this.create({ title, ...(await this.standardKind("daily")) });
    return { path, created: true };
  }

  /** Edit that gives a note today's date as its modification date, or `undefined` if it has no declaration. */
  markModified(source: string): (Range & { text: string }) | undefined {
    return setModified(this.#parser, source, this.#clock.today());
  }

  /** Creates a note to be processed later. */
  async capture(title: string): Promise<{ path: string; id: string }> {
    return this.create({ title, ...(await this.standardKind("capture")) });
  }

  /**
   * What changes the type of a note. If the note is in the usual folder of its current type, it
   * also moves to that of the new one.
   *
   * @param source Current content of the note.
   */
  async convert(path: string, source: string, type: string): Promise<{ edit: Range & { text: string }; path: string }> {
    const { note, declaration } = this.#parser.parse(source);
    const value = declaration?.args.find(({ name }) => name === "type")?.value;
    if (!note?.type || !value) throw new Error("The type of this note cannot be changed.");
    const edit = { ...value, text: quote(type) };
    const folder = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    const destination = folderOf(type);
    if (folder !== folderOf(note.type) || folder === destination) return { edit, path };
    const base = `${destination}/${path.slice(folder.length + 1, -".typ".length)}`;
    for (let suffix = 1; ; suffix++) {
      const candidate = suffix === 1 ? `${base}.typ` : `${base}-${suffix}.typ`;
      if (!(await this.#files.stat(candidate))) return { edit, path: candidate };
    }
  }

  /** Template of a standard type. */
  async standardKind(type: string): Promise<{ template: string; type: string }> {
    const kind = (await this.kinds()).find(({ name }) => name === type);
    if (!kind) throw new Error("The `templates` folder has no template. Initialize the knowledge base again to restore them.");
    return { template: kind.template, type };
  }

  /** Paths of the available templates. */
  async templates(): Promise<string[]> {
    // A folder that cannot be read must not prevent the creation of notes.
    return (await this.#files.list(() => {}))
      .map(({ path }) => path)
      .filter((path) => path.startsWith("templates/") && path.endsWith(".typ"))
      .sort();
  }

  /**
   * Standard types, followed by the user's own templates. A template named after a type,
   * such as `templates/daily.typ`, is used for it instead of `templates/note.typ`.
   */
  async kinds(): Promise<NoteKind[]> {
    const templates = await this.templates();
    const pathOf = (type: string) => `templates/${type}.typ`;
    const standard = standardTypes.flatMap((type) => {
      const template = [pathOf(type), defaultTemplate].find((path) => templates.includes(path));
      // A composite document needs its own presentation.
      if (!template || (type === "composite" && template === defaultTemplate)) return [];
      return [{ name: type, template, type }];
    });
    const custom = templates
      .filter((path) => path !== defaultTemplate && !standard.some(({ template }) => template === path))
      .map((path) => ({ name: path.slice("templates/".length, -".typ".length), template: path }));
    return [...standard, ...custom];
  }

  /** Types that are not standard: those that the package names, then those already used in the base. */
  otherTypes(): string[] {
    const used = this.list().flatMap(({ type }) => type ?? []).sort();
    return [...new Set([...namedTypes, ...used])].filter((type) => !standardTypes.includes(type));
  }

  /**
   * `otherTypes` without those that have a template, which `kinds` lists. They use
   * `templates/note.typ`: the list is empty without it.
   */
  async otherKinds(): Promise<NoteKind[]> {
    const kinds = await this.kinds();
    if (!(await this.#files.stat(defaultTemplate))) return [];
    return this.otherTypes()
      .filter((type) => !kinds.some(({ name }) => name === type))
      .map((type) => ({ name: type, template: defaultTemplate, type }));
  }

  /** How to create a note of any type: with the template named after it, or else the default one. */
  async kindOf(type: string): Promise<NoteKind> {
    return (await this.kinds()).find(({ name }) => name === type) ?? { name: type, template: defaultTemplate, type };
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
