import type { BibliographyEntry, FileStore, IndexedNote, IndexStore } from "../domain/stores.ts";
import { fold } from "../domain/text.ts";
import { quote } from "../extraction/values.ts";
import { excerptAround } from "./excerpt.ts";
import type { IncomingReference } from "./link-service.ts";
import { titleOf } from "./note-groups.ts";
import type { NoteService } from "./note-service.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface Reference extends BibliographyEntry {
  /** Number of notes that cite it. */
  citedBy: number;
  /** Literature note about it: the one that has its key, or else its title. */
  readingNote?: IndexedNote;
}

/** A passage that cites a reference. */
export interface Citation extends IncomingReference {
  /** Place cited in the reference, such as `p. 12`. */
  supplement?: string;
}

/** Custom property of a reading note: the key of its reference. The title can then be changed. */
const keyProperty = "citation-key";

/** Entries of the bibliography files, and the notes about them. */
export class BibliographyService {
  readonly #index: Pick<IndexStore, "citations">;
  readonly #files: Pick<FileStore, "read">;
  readonly #notes: NoteService;
  readonly #snapshots: SnapshotProvider;

  constructor(
    index: Pick<IndexStore, "citations">,
    files: Pick<FileStore, "read">,
    notes: NoteService,
    snapshots: SnapshotProvider,
  ) {
    this.#index = index;
    this.#files = files;
    this.#notes = notes;
    this.#snapshots = snapshots;
  }

  /** Every entry, sorted by authors and year. */
  list(): Reference[] {
    const { notes } = this.#snapshots.current();
    const citing = new Map<string, number>();
    const byKey = new Map<string, IndexedNote>();
    const byTitle = new Map<string, IndexedNote>();
    for (const note of notes) {
      const keys = note.references.flatMap((item) => (item.kind === "citation" ? [item.key] : []));
      for (const key of new Set(keys)) citing.set(key, (citing.get(key) ?? 0) + 1);
      if (note.type !== "literature") continue;
      const key = note.extra[keyProperty];
      if (typeof key === "string") byKey.set(key, note);
      else if (note.title) byTitle.set(fold(note.title), note);
    }
    const collator = new Intl.Collator(undefined, { numeric: true });
    return this.#index
      .citations()
      .map((entry) => {
        const readingNote = byKey.get(entry.key) ?? byTitle.get(fold(titleOfEntry(entry)));
        return { ...entry, citedBy: citing.get(entry.key) ?? 0, ...(readingNote && { readingNote }) };
      })
      .sort((a, b) => collator.compare(describeEntry(a) || a.key, describeEntry(b) || b.key));
  }

  /** Citations of a reference in every note, sorted by title, then in document order. */
  async citations(key: string): Promise<Citation[]> {
    const collator = new Intl.Collator(undefined, { numeric: true });
    const citing = this.#snapshots
      .current()
      .notes.map((note) => ({
        note,
        citations: note.references.flatMap((item) => (item.kind === "citation" && item.key === key ? [item] : [])),
      }))
      .filter(({ citations }) => citations.length > 0)
      .sort((a, b) => collator.compare(titleOf(a.note), titleOf(b.note)) || collator.compare(a.note.path, b.note.path));
    const found = await Promise.all(
      citing.map(async ({ note, citations }) => {
        // The file may have been deleted since the last update.
        const source = await this.#files.read(note.path).catch(() => undefined);
        return citations.map(({ range, supplement }): Citation => ({
          path: note.path,
          title: titleOf(note),
          range,
          excerpt: source === undefined ? "" : excerptAround(source, range, key),
          ...(supplement && { supplement }),
        }));
      }),
    );
    return found.flat();
  }

  /** Creates a literature note that cites an entry, so that it compiles on its own. */
  async createReadingNote(entry: BibliographyEntry): Promise<{ path: string; id: string }> {
    return this.#notes.create({
      title: titleOfEntry(entry),
      ...(await this.#notes.standardKind("literature")),
      extra: { [keyProperty]: entry.key },
      body: `#citation(${quote(entry.key)})\n\n#bibliography(${quote(`/${entry.path}`)})`,
    });
  }
}

export function titleOfEntry({ title, key }: BibliographyEntry): string {
  return title ?? key;
}

/** Such as `Rasmussen & Williams, 2006`. */
export function authorsOf({ authors, year }: BibliographyEntry): string {
  const names = authors.length > 2 ? `${authors[0]} et al.` : authors.join(" & ");
  return [names, year].filter((part) => part).join(", ");
}

/** Such as `Rasmussen & Williams, 2006 · Gaussian Processes`. */
export function describeEntry(entry: BibliographyEntry): string {
  return [authorsOf(entry), entry.title].filter((part) => part).join(" · ");
}
