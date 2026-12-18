import type { BibliographyEntry, IndexedNote, IndexStore } from "../domain/stores.ts";
import { fold } from "../domain/text.ts";
import { quote } from "../extraction/values.ts";
import type { NoteService } from "./note-service.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export interface Reference extends BibliographyEntry {
  /** Number of notes that cite it. */
  citedBy: number;
  /** Literature note with the title of the reference. */
  readingNote?: IndexedNote;
}

/** Entries of the bibliography files, and the notes about them. */
export class BibliographyService {
  readonly #index: Pick<IndexStore, "citations">;
  readonly #notes: NoteService;
  readonly #snapshots: SnapshotProvider;

  constructor(index: Pick<IndexStore, "citations">, notes: NoteService, snapshots: SnapshotProvider) {
    this.#index = index;
    this.#notes = notes;
    this.#snapshots = snapshots;
  }

  /** Every entry, sorted by authors and year. */
  list(): Reference[] {
    const { notes } = this.#snapshots.current();
    const citing = new Map<string, number>();
    const reading = new Map<string, IndexedNote>();
    for (const note of notes) {
      const keys = note.references.flatMap((item) => (item.kind === "citation" ? [item.key] : []));
      for (const key of new Set(keys)) citing.set(key, (citing.get(key) ?? 0) + 1);
      if (note.type === "literature" && note.title) reading.set(fold(note.title), note);
    }
    const collator = new Intl.Collator(undefined, { numeric: true });
    return this.#index
      .citations()
      .map((entry) => {
        const readingNote = reading.get(fold(titleOfEntry(entry)));
        return { ...entry, citedBy: citing.get(entry.key) ?? 0, ...(readingNote && { readingNote }) };
      })
      .sort((a, b) => collator.compare(describeEntry(a) || a.key, describeEntry(b) || b.key));
  }

  /** Creates a literature note that cites an entry, so that it compiles on its own. */
  async createReadingNote(entry: BibliographyEntry): Promise<{ path: string; id: string }> {
    return this.#notes.create({
      title: titleOfEntry(entry),
      ...(await this.#notes.standardKind("literature")),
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
