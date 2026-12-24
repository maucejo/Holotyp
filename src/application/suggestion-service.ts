import type { Range } from "../domain/diagnostic.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import type { FileStore, IndexedNote, IndexStore } from "../domain/stores.ts";
import { bodyStart } from "../extraction/insertion.ts";
import { proseRanges } from "../extraction/prose.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { findNames, isMeaningful, namesOf, type Names } from "../search/mentions.ts";
import { stopWords } from "../search/stop-words.ts";
import { distinctiveWords, foldedWords, relatedNotes, textWords } from "../search/related.ts";
import type { TextEdit } from "./composition-service.ts";
import { excerptAround } from "./excerpt.ts";
import type { IncomingReference, LinkService } from "./link-service.ts";
import { titleOf } from "./note-groups.ts";
import type { Snapshot, SnapshotProvider } from "./snapshot.ts";

export interface LinkSuggestion {
  note: IndexedNote;
  /** Title or alias of the note that the text contains. */
  mention?: string;
  /** Words in common, the most significant first. */
  words: string[];
}

/** Title or alias of another note in a text, without a link to this note. */
export interface Mention {
  range: Range;
  /** Several notes can have the same title or alias. */
  notes: IndexedNote[];
}

/** Files read to look for the mentions of a note. */
const maxFiles = 200;

/** Finds notes close to another one that are not connected to it, from the words of the index. */
export class SuggestionService {
  readonly #syntaxParser: SyntaxParser;
  readonly #parser: NoteParser;
  readonly #index: Pick<IndexStore, "wordCounts" | "wordOccurrences">;
  readonly #files: Pick<FileStore, "read">;
  readonly #snapshots: SnapshotProvider;
  readonly #links: Pick<LinkService, "destinations">;
  /** Kept until the index changes: a text is searched again after each modification. */
  #names: { snapshot: Snapshot; names: Names } | undefined;

  constructor(options: {
    syntaxParser: SyntaxParser;
    parser: NoteParser;
    index: Pick<IndexStore, "wordCounts" | "wordOccurrences">;
    files: Pick<FileStore, "read">;
    snapshots: SnapshotProvider;
    links: Pick<LinkService, "destinations">;
  }) {
    this.#syntaxParser = options.syntaxParser;
    this.#parser = options.parser;
    this.#index = options.index;
    this.#files = options.files;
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
            item.path !== path && !connected.has(item.path) && !resolver.isDuplicated(item.id) && isSuggested(item),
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
    const edit = this.#replace(source, { start: cursor, end: cursor }, `#note-ref("${note.id}")`);
    return edit && { offset: cursor, text: edit.text };
  }

  /**
   * First mention of each note that a source, saved or not, does not refer to in any way. A name
   * shared with the note itself, or with one that is already linked, is ignored.
   */
  mentions(source: string, path: string): Mention[] {
    const snapshot = this.#snapshots.current();
    if (this.#names?.snapshot !== snapshot) {
      this.#names = { snapshot, names: namesOf(snapshot.notes.filter(isSuggested)) };
    }
    const tree = this.#syntaxParser.parse(source);
    const start = bodyStart(tree);
    // Without a declaration, the file is not a note.
    if (start === 0) return [];
    const ranges = proseRanges(tree).filter((range) => range.start >= start);
    const found = findNames(source, ranges, this.#names.names);
    if (found.length === 0) return [];
    const known = new Set([path, ...this.#links.destinations(source, path).map((item) => item.path)]);
    return found.filter(({ notes }) => {
      if (notes.some((note) => known.has(note.path) || snapshot.resolver.isDuplicated(note.id))) return false;
      for (const note of notes) known.add(note.path);
      return true;
    });
  }

  /**
   * Mentions of a note in the others, as saved, with the text around them. They are those that
   * `mentions` gives for each of these notes, except the archived ones.
   */
  async mentionedIn(path: string, { limit = 20 } = {}): Promise<{ references: IncomingReference[]; hasMore: boolean }> {
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    const references: IncomingReference[] = [];
    if (!note || !isSuggested(note)) return { references, hasMore: false };
    const referring = this.#referring(note);
    const collator = new Intl.Collator(undefined, { numeric: true });
    const candidates = this.#containing(note)
      .flatMap((file) => snapshot.note(file) ?? [])
      .filter((item) => item !== note && item.status !== "archived" && !referring.has(item.path))
      .sort((a, b) => collator.compare(titleOf(a), titleOf(b)));
    // The words may be in another order, or in code: only the text can tell.
    for (const candidate of candidates.slice(0, maxFiles)) {
      // The file may have been deleted since the last update.
      const source = await this.#files.read(candidate.path).catch(() => "");
      const mention = this.mentions(source, candidate.path).find(({ notes }) => notes.some(({ id }) => id === note.id));
      if (!mention) continue;
      if (references.length === limit) return { references, hasMore: true };
      const text = source.slice(mention.range.start, mention.range.end).replace(/\s+/g, " ");
      references.push({
        path: candidate.path,
        title: titleOf(candidate),
        range: mention.range,
        excerpt: excerptAround(source, mention.range, text),
      });
    }
    return { references, hasMore: candidates.length > maxFiles };
  }

  /** Files that contain every significant word of the title, or of an alias, of a note. */
  #containing(note: IndexedNote): string[] {
    const found = new Set<string>();
    for (const name of [note.title, ...note.aliases]) {
      const words = foldedWords(name ?? "");
      if (!isMeaningful(words)) continue;
      const paths = [...new Set(words)]
        .filter((word) => !stopWords.has(word))
        .map((word) => new Set(this.#index.wordOccurrences([word]).map((item) => item.path)))
        .reduce((a, b) => new Set([...a].filter((path) => b.has(path))));
      for (const path of paths) found.add(path);
    }
    return [...found];
  }

  /** Edit that turns a mention into a link, without changing the text displayed. */
  link(source: string, range: Range, note: IndexedNote): (Range & { text: string }) | undefined {
    const text = source.slice(range.start, range.end);
    return this.#replace(source, range, `#note-link("${note.id}")[${text}]`);
  }

  /** Edit that writes a call, if Typst reads it as content. */
  #replace(source: string, { start, end }: Range, call: string): (Range & { text: string }) | undefined {
    if (start < bodyStart(this.#syntaxParser.parse(source))) return undefined;
    // Without a semicolon, what follows could continue the call.
    const text = /^(?:[([]|\.[\p{L}_])/u.test(source.slice(end)) ? `${call};` : call;
    const edited = this.#parser.parse(source.slice(0, start) + text + source.slice(end));
    const isRead = edited.references.some(({ range }) => range.start === start + 1);
    const isValid = edited.diagnostics.length <= this.#parser.parse(source).diagnostics.length;
    return isRead && isValid ? { start, end, text } : undefined;
  }

  /** Notes linked to a source in any way and in any direction. */
  #connected(source: string, path: string): Set<string> {
    const snapshot = this.#snapshots.current();
    const saved = snapshot.note(path);
    return new Set([
      ...this.#links.destinations(source, path).map((destination) => destination.path),
      ...(saved ? this.#referring(saved) : []),
    ]);
  }

  /** Notes that refer to another one in any way, as saved. */
  #referring(note: IndexedNote): Set<string> {
    const { notes, links, inclusions, relations } = this.#snapshots.current();
    return new Set([
      ...[links, inclusions, relations].flatMap((graph) => graph.incoming(note).map(({ from }) => from.path)),
      ...notes.filter(({ projects }) => projects.includes(note.id)).map((item) => item.path),
    ]);
  }
}

/** Archived notes belong to the past, and the titles of daily notes are dates. */
function isSuggested({ status, type }: IndexedNote): boolean {
  return status !== "archived" && type !== "daily";
}

/** Title or alias of a note that a text contains, as whole words. */
function mentionOf(note: IndexedNote, content: string): string | undefined {
  return [note.title, ...note.aliases].find((name) => {
    const words = foldedWords(name ?? "");
    return isMeaningful(words) && content.includes(` ${words.join(" ")} `);
  });
}
