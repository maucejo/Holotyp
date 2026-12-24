import type { NoteParser } from "../domain/parsed-file.ts";
import type { IndexedNote, IndexStore } from "../domain/stores.ts";
import { bodyStart } from "../extraction/insertion.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { distinctiveWords, foldedWords, relatedNotes, textWords } from "../search/related.ts";
import { stopWords } from "../search/stop-words.ts";
import type { TextEdit } from "./composition-service.ts";
import type { LinkService } from "./link-service.ts";
import { titleOf } from "./note-groups.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface LinkSuggestion {
  note: IndexedNote;
  /** Title or alias of the note that the text contains. */
  mention?: string;
  /** Words in common, the most significant first. */
  words: string[];
}

/** Finds notes close to another one that are not connected to it, from the words of the index. */
export class SuggestionService {
  readonly #syntaxParser: SyntaxParser;
  readonly #parser: NoteParser;
  readonly #index: Pick<IndexStore, "wordCounts" | "wordOccurrences">;
  readonly #snapshots: SnapshotProvider;
  readonly #links: Pick<LinkService, "destinations">;

  constructor(options: {
    syntaxParser: SyntaxParser;
    parser: NoteParser;
    index: Pick<IndexStore, "wordCounts" | "wordOccurrences">;
    snapshots: SnapshotProvider;
    links: Pick<LinkService, "destinations">;
  }) {
    this.#syntaxParser = options.syntaxParser;
    this.#parser = options.parser;
    this.#index = options.index;
    this.#snapshots = options.snapshots;
    this.#links = options.links;
  }

  /**
   * Notes to link from a source, saved or not: first those whose title is in its text, then those
   * that share the most distinctive words with it.
   */
  links(source: string, path: string, { limit = 10 } = {}): LinkSuggestion[] {
    const { note, text } = this.#parser.parse(source);
    if (!note) return [];
    const { notes, resolver } = this.#snapshots.current();
    const connected = this.#connected(source, path);
    const candidates = new Map(
      notes
        .filter(
          (item) =>
            item.path !== path && !connected.has(item.path) && !resolver.isDuplicated(item.id) &&
            item.status !== "archived" && item.type !== "daily",
        )
        .map((item) => [item.path, item]),
    );

    const words = textWords([
      { text: [note.title, ...note.aliases].join(" "), weight: 5 },
      { text: note.tags.join(" "), weight: 3 },
      { text: note.description ?? "", weight: 2 },
      { text, weight: 1 },
    ]);
    const counts = this.#index.wordCounts(words.flatMap(({ forms }) => forms), path);
    const distinctive = distinctiveWords(words, counts, notes.length);
    const occurrences = this.#index.wordOccurrences(distinctive.flatMap(({ forms }) => forms));
    const lengths = new Map(notes.filter((item) => item.path !== path).map((item) => [item.path, item.wordCount]));
    const related = new Map(relatedNotes(distinctive, occurrences, lengths).map((item) => [item.path, item]));

    const content = ` ${foldedWords(text).join(" ")} `;
    const collator = new Intl.Collator(undefined, { numeric: true });
    return [...candidates.values()]
      .flatMap((item) => {
        const mention = mentionOf(item, content);
        const { score = 0, words: common = [] } = related.get(item.path) ?? {};
        // A single word in common is most often a coincidence.
        if (mention === undefined && common.length < 2) return [];
        return [{ note: item, score, words: common, ...(mention !== undefined && { mention }) }];
      })
      .sort(
        (a, b) =>
          Number(b.mention !== undefined) - Number(a.mention !== undefined) ||
          b.score - a.score ||
          collator.compare(titleOf(a.note), titleOf(b.note)),
      )
      .slice(0, limit)
      .map(({ note: item, mention, words: common }) => ({
        note: item, words: common, ...(mention !== undefined && { mention }),
      }));
  }

  /**
   * Edit that adds a reference at a position, or `undefined` where Typst would not read it as
   * content: in the declaration, in code, in a comment...
   */
  insert(source: string, cursor: number, note: IndexedNote): TextEdit | undefined {
    if (cursor < bodyStart(this.#syntaxParser.parse(source))) return undefined;
    const call = `#note-ref("${note.id}")`;
    // Without a semicolon, what follows could continue the call.
    const text = /^(?:[([]|\.[\p{L}_])/u.test(source.slice(cursor)) ? `${call};` : call;
    const edited = this.#parser.parse(source.slice(0, cursor) + text + source.slice(cursor));
    const isRead = edited.references.some(({ range }) => range.start === cursor + 1);
    const isValid = edited.diagnostics.length <= this.#parser.parse(source).diagnostics.length;
    return isRead && isValid ? { offset: cursor, text } : undefined;
  }

  /** Notes linked to a source in any way and in any direction. */
  #connected(source: string, path: string): Set<string> {
    const snapshot = this.#snapshots.current();
    const saved = snapshot.note(path);
    const { links, inclusions, relations } = snapshot;
    return new Set([
      ...this.#links.destinations(source, path).map((destination) => destination.path),
      ...(saved
        ? [
            ...[links, inclusions, relations].flatMap((graph) => graph.incoming(saved).map(({ from }) => from.path)),
            ...snapshot.notes.filter(({ projects }) => projects.includes(saved.id)).map((item) => item.path),
          ]
        : []),
    ]);
  }
}

/** Title or alias of a note that a text contains, as whole words. */
function mentionOf(note: IndexedNote, content: string): string | undefined {
  return [note.title, ...note.aliases].find((name) => {
    const words = foldedWords(name ?? "");
    const isMeaningful = words.some((word) => word.length > 2 && !stopWords.has(word) && /\p{L}/u.test(word));
    return isMeaningful && content.includes(` ${words.join(" ")} `);
  });
}
