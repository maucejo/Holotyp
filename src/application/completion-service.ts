import type { Range } from "../domain/diagnostic.ts";
import { isInside } from "../domain/paths.ts";
import type { FileStore, IndexedNote, IndexStore } from "../domain/stores.ts";
import { fold } from "../domain/text.ts";
import { stringArgumentAt, type StringArgument } from "../extraction/cursor.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { describeEntry } from "./bibliography-service.ts";
import type { SearchService } from "./search-service.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface Suggestion {
  kind: "note" | "section" | "fragment" | "citation" | "resource";
  label: string;
  /** Where the target is. */
  detail?: string;
  /** Replaces the content of the string. */
  text: string;
}

export interface Suggestions {
  range: Range;
  /** Best first. */
  items: Suggestion[];
}

const noteCalls = ["note-link", "note-ref", "transclude", "embed"];
const inclusionCalls = ["transclude", "embed"];
const limit = 50;
/** Formats that `image` reads. */
const isImage = (file: string) => /\.(?:png|jpe?g|gif|svg|webp|pdf)$/i.test(file);

/** Suggests the targets of references while they are typed. */
export class CompletionService {
  readonly #parser: SyntaxParser;
  readonly #index: Pick<IndexStore, "citations">;
  readonly #files: Pick<FileStore, "list">;
  readonly #snapshots: SnapshotProvider;
  readonly #search: SearchService;

  constructor(dependencies: {
    syntaxParser: SyntaxParser;
    index: Pick<IndexStore, "citations">;
    files: Pick<FileStore, "list">;
    snapshots: SnapshotProvider;
    search: SearchService;
  }) {
    this.#parser = dependencies.syntaxParser;
    this.#index = dependencies.index;
    this.#files = dependencies.files;
    this.#snapshots = dependencies.snapshots;
    this.#search = dependencies.search;
  }

  /**
   * @param path File being edited, which may not be a note yet.
   * @param source Its current content, saved or not.
   */
  async complete(path: string, source: string, offset: number): Promise<Suggestions | undefined> {
    const argument = stringArgumentAt(this.#parser, source, offset);
    const items = argument && (await this.#suggest(argument, path));
    return items && { range: argument.range, items };
  }

  async #suggest(argument: StringArgument, path: string): Promise<Suggestion[] | undefined> {
    const { call, name, nested, target, typed } = argument;
    // Only `relations` contains a dictionary of identifiers.
    if ((name === "relations") !== (nested ?? false)) return undefined;
    if (noteCalls.includes(call)) {
      if (name === "anchor") return this.#anchors(target, typed);
      if (name !== undefined) return undefined;
      // A note cannot include itself.
      return this.#notes(typed, (note) => !inclusionCalls.includes(call) || note.path !== path);
    }
    if (call === "note" && name === "projects") {
      return this.#notes(typed, ({ type }) => type === "project");
    }
    if (call === "note" && name === "relations") {
      return this.#notes(typed, (note) => note.path !== path);
    }
    if (name !== undefined) return undefined;
    if (call === "citation") {
      return this.#index
        .citations()
        .filter((entry) => fold(`${entry.key} ${describeEntry(entry)}`).includes(fold(typed)))
        .slice(0, limit)
        .map((entry) => ({
          kind: "citation",
          label: entry.key,
          detail: describeEntry(entry) || entry.path,
          text: entry.key,
        }));
    }
    if (call === "resource-link" || call === "image") {
      return this.#resources(path, typed, call === "image" ? isImage : () => true);
    }
    return undefined;
  }

  /**
   * Files of the base, from the root if the text starts with `/`, or else from the folder of the
   * note, as Typst resolves them. Notes and bibliographies are left out.
   */
  async #resources(path: string, typed: string, accepts: (file: string) => boolean): Promise<Suggestion[]> {
    const bibliographies = new Set(this.#index.citations().map((entry) => entry.path));
    const fromRoot = typed.startsWith("/");
    const folder = path.split("/").slice(0, -1).join("/");
    // What cannot be read is not suggested.
    return (await this.#files.list(() => {}))
      .map((file) => file.path)
      .filter((file) => !/\.(typ|bib)$/.test(file) && !bibliographies.has(file) && accepts(file))
      .flatMap((file) => {
        if (fromRoot) return [`/${file}`];
        if (folder === "") return [file];
        return isInside(file, folder) ? [file.slice(folder.length + 1)] : [];
      })
      .filter((file) => fold(file).includes(fold(typed)))
      .sort()
      .slice(0, limit)
      .map((file) => ({ kind: "resource", label: file, text: file }));
  }

  #notes(typed: string, accepts: (note: IndexedNote) => boolean): Suggestion[] {
    return this.#search
      .complete(typed, { limit: Infinity })
      .filter(({ note }) => accepts(note))
      .slice(0, limit)
      .map(({ note, label }) => ({
        kind: "note",
        label,
        detail: label === note.title || note.title === undefined ? note.path : `${note.title} (${note.path})`,
        text: note.id,
      }));
  }

  #anchors(id: string | undefined, typed: string): Suggestion[] {
    const target = id === undefined ? undefined : this.#snapshots.current().resolver.resolve(id);
    if (!target?.found || target.fragment) return [];
    const { sections, fragments } = target.note;
    const searched = fold(typed);
    return [
      ...sections.flatMap(({ anchor, title }): Suggestion[] =>
        anchor === undefined ? [] : [{ kind: "section", label: title || anchor, detail: anchor, text: anchor }],
      ),
      ...fragments.map(({ anchor }): Suggestion => ({ kind: "fragment", label: anchor, text: anchor })),
    ].filter(({ label, text }) => fold(label).includes(searched) || text.includes(searched));
  }
}
