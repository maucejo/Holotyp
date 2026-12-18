import type { IndexedNote } from "../domain/stores.ts";

export const groupings = ["type", "tag", "project", "status"] as const;
export type Grouping = (typeof groupings)[number];

export interface NoteGroup {
  /** Absent for the notes that have no value. */
  label?: string;
  /** Sorted by title. */
  notes: IndexedNote[];
}

/** Groups notes for display. A note with several tags or projects is in several groups. */
export function groupNotes(notes: IndexedNote[], by: Grouping): NoteGroup[] {
  const collator = new Intl.Collator(undefined, { numeric: true });
  const projects = new Map(
    notes.filter(({ type }) => type === "project").map((note) => [note.id, titleOf(note)]),
  );
  const valuesOf = (note: IndexedNote): { key: string; label: string }[] => {
    switch (by) {
      case "tag":
        return note.tags.map((tag) => ({ key: tag.toLowerCase(), label: tag }));
      case "project":
        return note.projects.flatMap((id) => {
          const label = projects.get(id);
          return label === undefined ? [] : [{ key: id, label }];
        });
      default: {
        const value = note[by];
        return value === undefined ? [] : [{ key: value, label: value }];
      }
    }
  };

  const groups = new Map<string, Required<NoteGroup>>();
  const others: IndexedNote[] = [];
  const sorted = notes.toSorted((a, b) => collator.compare(titleOf(a), titleOf(b)));
  for (const note of sorted) {
    const values = new Map(valuesOf(note).map(({ key, label }) => [key, label]));
    if (values.size === 0) others.push(note);
    for (const [key, label] of values) {
      const group = groups.get(key);
      if (group) group.notes.push(note);
      else groups.set(key, { label, notes: [note] });
    }
  }
  const result: NoteGroup[] = [...groups.values()].sort((a, b) => collator.compare(a.label, b.label));
  if (others.length > 0) result.push({ notes: others });
  return result;
}

export function titleOf(note: IndexedNote): string {
  return note.title ?? note.path;
}
