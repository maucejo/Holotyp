import type { Range } from "../domain/diagnostic.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import { readSelection, type MovableContent } from "../extraction/selection.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import type { NoteKind, NoteService } from "./note-service.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface Selection extends MovableContent {
  /** What will no longer work once the content is in another note, for the user. */
  warnings: string[];
}

/** What takes the place of the content moved to a new note. */
export type Replacement = "reference" | "inclusion";

/** Moves a part of a note to a new one. */
export class SplitService {
  readonly #syntaxParser: SyntaxParser;
  readonly #parser: NoteParser;
  readonly #notes: NoteService;
  readonly #snapshots: SnapshotProvider;

  constructor(syntaxParser: SyntaxParser, parser: NoteParser, notes: NoteService, snapshots: SnapshotProvider) {
    this.#syntaxParser = syntaxParser;
    this.#parser = parser;
    this.#notes = notes;
    this.#snapshots = snapshots;
  }

  /**
   * Checks a selection of a source, saved or not, and describes what can be moved.
   *
   * @throws If the selection cannot be moved.
   */
  select(source: string, path: string, selection: Range): Selection {
    const parsed = this.#parser.parse(source);
    const content = readSelection(this.#syntaxParser.parse(source), parsed, path, selection);
    const edited = this.#parser.parse(this.#replace(source, content, "#note-ref(\"00000000-0000-4000-8000-000000000000\")"));
    if (edited.diagnostics.length > parsed.diagnostics.length) {
      throw new Error("The rest of the note would not be valid without this selection. Select whole paragraphs or sections.");
    }

    const { missing, needed, labels, anchors } = content;
    const list = (names: string[]) => names.map((name) => `“${name}”`).join(", ");
    const broken = this.#brokenReferences(path, anchors);
    return {
      ...content,
      warnings: [
        ...(missing.length > 0 ? [`The selection uses ${list(missing)}, defined in the rest of the note.`] : []),
        ...(needed.length > 0 ? [`The rest of the note uses ${list(needed)}, defined in the selection.`] : []),
        ...(labels.length > 0 ? [`References to the labels ${list(labels)} would lead to the other note.`] : []),
        ...(broken > 0 ? [`References to the anchors of the selection would be broken: ${broken}.`] : []),
      ],
    };
  }

  /** Creates the note, and gives the edit that replaces the content in the source. */
  async extract(
    source: string,
    selection: Selection,
    { title, kind, replacement }: { title: string; kind: NoteKind; replacement: Replacement },
  ): Promise<{ path: string; edit: Range & { text: string } }> {
    const { template, type } = kind;
    const { path, id } = await this.#notes.create({
      title, template, body: selection.body, ...(type !== undefined && { type }),
    });
    const offset = selection.offset > 0 ? `, offset: ${selection.offset}` : "";
    const call = replacement === "reference" ? `#note-ref("${id}")` : `#transclude("${id}"${offset})`;
    return { path, edit: { ...selection.range, text: this.#call(source, selection, call) } };
  }

  #replace(source: string, content: MovableContent, call: string): string {
    const { start, end } = content.range;
    return source.slice(0, start) + this.#call(source, content, call) + source.slice(end);
  }

  /** Without a semicolon, what follows could continue the call. */
  #call(source: string, { range }: MovableContent, call: string): string {
    return /^(?:[([]|\.[\p{L}_])/u.test(source.slice(range.end)) ? `${call};` : call;
  }

  /** Number of references of the base, as saved, that lead to anchors of a note. */
  #brokenReferences(path: string, anchors: string[]): number {
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    if (!note || anchors.length === 0) return 0;
    return [...snapshot.links.incoming(note), ...snapshot.inclusions.incoming(note)].filter(
      ({ reference }) => "anchor" in reference && reference.anchor !== undefined && anchors.includes(reference.anchor),
    ).length;
  }
}
