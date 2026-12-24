import type { Range } from "../domain/diagnostic.ts";
import { resolveResource } from "../domain/paths.ts";
import type { NoteParser, Reference } from "../domain/parsed-file.ts";
import type { NotePreview } from "../domain/preview.ts";
import type { BibliographyEntry, FileStore, IndexStore } from "../domain/stores.ts";
import { previewBlocks } from "../extraction/preview.ts";
import type { ReferenceEdge } from "../graph/note-graph.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import type { Resolution } from "../resolution/resolver.ts";
import { describeEntry } from "./bibliography-service.ts";
import { excerptAround } from "./excerpt.ts";
import type { SnapshotProvider } from "./snapshot.ts";

/** Place in the base that a reference leads to. */
export interface Destination {
  kind: "note" | "resource" | "citation";
  /** Literal of the identifier, path or key, in the source. */
  origin: Range;
  path: string;
  /** Section, fragment or entry in the target file. Absent for a whole file. */
  range?: Range;
  title: string;
}

/** A reference to a note, as displayed to the user. */
export interface IncomingReference {
  /** Note that contains the reference. */
  path: string;
  title: string;
  range: Range;
  /** Text around the reference. */
  excerpt: string;
}

export class LinkService {
  readonly #parser: NoteParser;
  readonly #files: Pick<FileStore, "read">;
  readonly #index: Pick<IndexStore, "citations">;
  readonly #snapshots: SnapshotProvider;
  readonly #syntaxParser: SyntaxParser;

  constructor(
    parser: NoteParser,
    files: Pick<FileStore, "read">,
    index: Pick<IndexStore, "citations">,
    snapshots: SnapshotProvider,
    syntaxParser: SyntaxParser,
  ) {
    this.#parser = parser;
    this.#files = files;
    this.#index = index;
    this.#snapshots = snapshots;
    this.#syntaxParser = syntaxParser;
  }

  resolve(id: string, anchor?: string): Resolution {
    return this.#snapshots.current().resolver.resolve(id, anchor);
  }

  /**
   * References of a note, in document order. Those to notes, including inclusions, have a
   * resolution; resources and citations do not.
   */
  outgoing(path: string): { reference: Reference; target?: Resolution }[] {
    const references = this.#snapshots.current().note(path)?.references ?? [];
    return references.map((reference) =>
      reference.kind === "resource" || reference.kind === "citation"
        ? { reference }
        : { reference, target: this.resolve(reference.id, reference.anchor) },
    );
  }

  /**
   * Destinations of the references of a source, saved or not, that lead to a file. They include
   * the relations and the projects of its declaration, and the projects of its lists of notes.
   *
   * @param file Path of the source, from which relative paths are resolved.
   */
  destinations(source: string, file: string): Destination[] {
    const { note, declaration, references, lists } = this.#parser.parse(source);
    const located = (ids: string[], ranges: Range[]) =>
      ids.map((target, index) => ({ target, range: ranges[index]! }));
    const projects = [
      ...located(note?.projects ?? [], declaration?.projectRanges ?? []),
      ...lists.flatMap(({ project, projectRanges }) => located(project, projectRanges)),
    ];
    const notes = [...(note?.relations ?? []), ...projects].flatMap(({ target: id, range }): Destination[] => {
      const target = this.resolve(id);
      if (!target.found || target.fragment) return [];
      const { path, title = path } = target.note;
      return [{ kind: "note", origin: range, path, title }];
    });
    // Read once: a note can have many citations, and the bibliography many entries.
    let entries: Map<string, BibliographyEntry> | undefined;
    const others = references.flatMap((reference): Destination[] => {
      const origin = reference.targetRange;
      if (reference.kind === "citation") {
        entries ??= new Map(this.#index.citations().map((item) => [item.key, item]));
        const entry = entries.get(reference.key);
        if (!entry) return [];
        const { path, range } = entry;
        return [{ kind: "citation", origin, path, range, title: describeEntry(entry) || entry.key }];
      }
      if (reference.kind === "resource") {
        const resolved = resolveResource(file, reference.path);
        return resolved === undefined ? [] : [{ kind: "resource", origin, path: resolved, title: reference.path }];
      }
      const target = this.resolve(reference.id, reference.anchor);
      if (!target.found) return [];
      const { note, section, fragment } = target;
      const part = section ?? fragment;
      const name = note.title ?? note.path;
      const label = section?.title ?? fragment?.anchor;
      return [
        {
          kind: "note",
          origin,
          path: note.path,
          ...(part && { range: part.range }),
          title: label ? `${name}, ${label}` : name,
        },
      ];
    });
    return [...notes, ...others];
  }

  /** What a destination contains, if it is a note or a part of one, as saved. */
  async preview({ kind, path, range, title }: Destination): Promise<NotePreview | undefined> {
    const note = kind === "note" ? this.#snapshots.current().note(path) : undefined;
    if (!note) return undefined;
    // The file may have been deleted since the last update.
    const source = await this.#files.read(path).catch(() => "");
    const blocks = previewBlocks(this.#syntaxParser.parse(source), range, (id, anchor) => {
      const target = this.resolve(id, anchor);
      return target.found ? (target.section?.title || target.note.title) ?? target.note.path : "…";
    });
    const { type, status, tags, description } = note;
    return {
      path,
      title,
      ...(type !== undefined && { type }),
      ...(status !== undefined && { status }),
      tags,
      ...(description !== undefined && !range && { description }),
      blocks,
    };
  }

  /** Links to a note, its sections and its fragments, from other notes. */
  backlinks(path: string): ReferenceEdge[] {
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    return note ? snapshot.links.incoming(note).filter(({ from }) => from !== note) : [];
  }

  /** Inclusions of a note, its sections and its fragments, in other notes. */
  inclusions(path: string): ReferenceEdge[] {
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    return note ? snapshot.inclusions.incoming(note).filter(({ from }) => from !== note) : [];
  }

  /**
   * Backlinks and inclusions, with the text around them, and relations declared by other notes,
   * with their type.
   */
  async incoming(path: string): Promise<{
    relations: IncomingReference[];
    backlinks: IncomingReference[];
    inclusions: IncomingReference[];
  }> {
    const sources = new Map<string, Promise<string | undefined>>();
    const read = (file: string) => {
      let source = sources.get(file);
      if (!source) {
        // The file may have been deleted since the last update.
        source = this.#files.read(file).catch(() => undefined);
        sources.set(file, source);
      }
      return source;
    };
    const describe = async ({ from, to, reference }: ReferenceEdge): Promise<IncomingReference> => {
      const source = await read(from.path);
      const anchor = "anchor" in reference ? reference.anchor : undefined;
      const section = to.sections.find((item) => item.anchor !== undefined && item.anchor === anchor);
      const target = section?.title ?? anchor ?? to.title ?? to.path;
      return {
        path: from.path,
        title: from.title ?? from.path,
        range: reference.range,
        excerpt: source === undefined ? "" : excerptAround(source, reference.range, target),
      };
    };
    const [backlinks, inclusions] = await Promise.all(
      [this.backlinks(path), this.inclusions(path)].map((edges) => Promise.all(edges.map(describe))),
    );
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    const relations = (note ? snapshot.relations.incoming(note) : []).map(({ from, relation }) => ({
      path: from.path,
      title: from.title ?? from.path,
      range: relation.range,
      excerpt: relation.type,
    }));
    return { relations, backlinks: backlinks!, inclusions: inclusions! };
  }
}
