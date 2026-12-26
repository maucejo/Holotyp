import type { IndexedNote } from "../domain/stores.ts";
import { fold } from "../domain/text.ts";

export interface NoteCompletion {
  note: IndexedNote;
  /** Title or alias that matches. */
  label: string;
}

/**
 * Notes whose title or an alias contains the text, without case or diacritics. Labels that
 * start with the text come first, then those with a word that does.
 */
export function completeNotes(notes: IndexedNote[], text: string, limit: number): NoteCompletion[] {
  const searched = fold(text.trim());
  const collator = new Intl.Collator();
  return notes
    .flatMap((note) => {
      const labels = [note.title, ...note.aliases].filter((label) => label !== undefined);
      const [best] = labels
        .map((label) => ({ note, label, rank: rank(fold(label), searched) }))
        .sort((a, b) => a.rank - b.rank);
      return best && best.rank < Infinity ? [best] : [];
    })
    .sort((a, b) => a.rank - b.rank || collator.compare(a.label, b.label))
    .slice(0, limit)
    .map(({ note, label }) => ({ note, label }));
}

/** Projects that a text designates: by identifier, by exact title or alias, or else by a part of one. */
export function findProjects(notes: IndexedNote[], text: string): IndexedNote[] {
  const projects = notes.filter(({ type }) => type === "project");
  const searched = fold(text.trim());
  const exact = projects.filter(({ id, title, aliases }) =>
    id === searched || [title ?? "", ...aliases].some((label) => fold(label) === searched),
  );
  return exact.length > 0 ? exact : completeNotes(projects, text, Infinity).map(({ note }) => note);
}

function rank(label: string, searched: string): number {
  if (label.startsWith(searched)) return 0;
  let position = label.indexOf(searched);
  if (position < 0) return Infinity;
  for (; position >= 0; position = label.indexOf(searched, position + 1)) {
    if (!/[\p{L}\p{N}]/u.test(label[position - 1]!)) return 1;
  }
  return 2;
}
