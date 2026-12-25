import type { Range } from "../domain/diagnostic.ts";
import { isAnchor } from "../domain/identifiers.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import type { IndexedNote } from "../domain/stores.ts";
import { slug } from "../domain/text.ts";
import { insertionPoint } from "../extraction/insertion.ts";
import type { ReferenceEdge } from "../graph/note-graph.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { titleOf } from "./note-groups.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface TextEdit {
  offset: number;
  text: string;
}

/** A section or a fragment that a document can include. */
export interface Part {
  kind: "section" | "fragment";
  anchor: string;
  title: string;
  /** Level of the highest heading, if there is one. */
  level?: number;
  /** Edit that adds the anchor to the source, if the section does not have one yet. */
  edit?: TextEdit;
}

export type InclusionMode = "transclude" | "embed";

/** An inclusion, seen from one of the two notes. */
export interface InclusionItem {
  /** The other note. */
  path: string;
  title: string;
  /** Section or fragment included. Absent for a whole note. */
  part?: string;
  /**
   * In the other note: the part included, or the call that includes. Its own inclusions are
   * those related to this range. Absent for a whole note.
   */
  range?: Range;
}

/** Composition of documents from notes, sections and fragments. */
export class CompositionService {
  readonly #syntaxParser: SyntaxParser;
  readonly #parser: NoteParser;
  readonly #snapshots: SnapshotProvider;

  constructor(syntaxParser: SyntaxParser, parser: NoteParser, snapshots: SnapshotProvider) {
    this.#syntaxParser = syntaxParser;
    this.#parser = parser;
    this.#snapshots = snapshots;
  }

  /** Notes that a document can include without creating a cycle, sorted by title. */
  candidates(path: string): IndexedNote[] {
    const { notes, note, inclusions, resolver } = this.#at(path);
    const excluded = new Set(note ? [note, ...inclusions.predecessors(note, true)] : []);
    const collator = new Intl.Collator(undefined, { numeric: true });
    return notes
      .filter((item) => item.path !== path && !excluded.has(item) && !resolver.isDuplicated(item.id))
      .sort((a, b) => collator.compare(titleOf(a), titleOf(b)));
  }

  /** Parts of a note that can be included, in document order. */
  parts(source: string): Part[] {
    const { sections, fragments } = this.#parser.parse(source);
    const anchors = new Set([...sections, ...fragments].flatMap(({ anchor }) => anchor ?? []));
    const parts = [
      ...sections.map(({ anchor, title, level, range }) => {
        const name = anchor ?? newAnchor(title, anchors);
        const part: Part = { kind: "section", anchor: name, title: title || name, level };
        if (anchor === undefined) part.edit = { offset: range.start, text: `#anchor("${name}")\n` };
        return { part, range };
      }),
      ...fragments.map(({ anchor, range }) => {
        const part: Part = { kind: "fragment", anchor, title: anchor };
        return { part, range };
      }),
    ];
    return parts.sort((a, b) => a.range.start - b.range.start).map(({ part }) => part);
  }

  /**
   * Edit that includes a note, or one of its parts, in a document. With `transclude`, its
   * headings are placed under the one that contains the insertion point.
   *
   * @param source Current content of the document, saved or not.
   */
  insert(source: string, cursor: number, target: { note: IndexedNote; part?: Part; mode: InclusionMode }): TextEdit {
    const { note, part, mode } = target;
    const { offset, level, before, after } = insertionPoint(this.#syntaxParser, source, cursor);
    const highest = part ? part.level : note.sections.reduce<number | undefined>(
      (found, section) => Math.min(found ?? section.level, section.level),
      undefined,
    );
    // Typst cannot raise the level of a heading.
    const shift = mode === "transclude" && highest !== undefined ? Math.max(0, level + 1 - highest) : 0;
    const args = [
      `"${note.id}"`,
      ...(part ? [`anchor: "${part.anchor}"`] : []),
      ...(shift > 0 ? [`offset: ${shift}`] : []),
    ];
    return { offset, text: `${before}#${mode}(${args.join(", ")})${after}` };
  }

  /** What a note, or a range of it, includes, in document order. */
  includes(path: string, within?: Range): InclusionItem[] {
    const { note, inclusions } = this.#at(path);
    return (note ? inclusions.outgoing(note) : [])
      .filter(({ to, reference }) => to !== note && (!within || contains(within, reference.range)))
      .map((edge) => {
        const part = this.#partOf(edge);
        return { path: edge.to.path, title: titleOf(edge.to), ...part };
      });
  }

  /** Notes that include a note, or the part of it that contains a range. */
  includedIn(path: string, containing?: Range): InclusionItem[] {
    const { note, inclusions } = this.#at(path);
    return (note ? inclusions.incoming(note) : []).flatMap((edge): InclusionItem[] => {
      const { part, range } = this.#partOf(edge);
      if (edge.from === note || (containing && range && !contains(range, containing))) return [];
      return [
        {
          path: edge.from.path,
          title: titleOf(edge.from),
          ...(part !== undefined && { part }),
          range: edge.reference.range,
        },
      ];
    });
  }

  #partOf({ reference }: ReferenceEdge): { part?: string; range?: Range } {
    if (reference.kind === "resource" || reference.kind === "citation") return {};
    const target = this.#snapshots.current().resolver.resolve(reference.id, reference.anchor);
    if (!target.found) return {};
    const { section, fragment } = target;
    if (section) return { part: section.title || section.anchor!, range: section.range };
    return fragment ? { part: fragment.anchor, range: fragment.range } : {};
  }

  #at(path: string) {
    const snapshot = this.#snapshots.current();
    const { notes, inclusions, resolver } = snapshot;
    return { notes, inclusions, resolver, note: snapshot.note(path) };
  }
}

function contains(outer: Range, inner: Range): boolean {
  return outer.start <= inner.start && inner.end <= outer.end;
}

/** Anchor derived from the title of a section. It is added to the known ones. */
export function newAnchor(title: string, known: Set<string>): string {
  const words = slug(title).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const name = title.trim() !== "" && isAnchor(words) ? words : "section";
  let anchor = name;
  for (let suffix = 2; known.has(anchor); suffix++) anchor = `${name}-${suffix}`;
  known.add(anchor);
  return anchor;
}
