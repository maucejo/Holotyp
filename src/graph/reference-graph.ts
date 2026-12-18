import type { NoteReferenceKind, Reference } from "../domain/parsed-file.ts";
import type { IndexedNote } from "../domain/stores.ts";
import type { Resolver } from "../resolution/resolver.ts";

/** A resolved reference from one note to another, or to itself. */
export interface Edge {
  from: IndexedNote;
  to: IndexedNote;
  reference: Reference;
}

/** Links between notes: `note-link` and `note-ref`. */
export const linkKinds: NoteReferenceKind[] = ["link", "ref"];
/** Inclusions: `transclude` and `embed`. */
export const inclusionKinds: NoteReferenceKind[] = ["transclude", "embed"];

/** Graph of the resolved references of some kinds. Links and inclusions are kept separate. */
export class ReferenceGraph {
  readonly #outgoing = new Map<IndexedNote, Edge[]>();
  readonly #incoming = new Map<IndexedNote, Edge[]>();

  constructor(notes: IndexedNote[], resolver: Resolver, kinds: NoteReferenceKind[]) {
    for (const note of notes) {
      this.#outgoing.set(note, []);
      this.#incoming.set(note, []);
    }
    for (const from of notes) {
      for (const reference of from.references) {
        if (reference.kind === "resource" || reference.kind === "citation") continue;
        if (!kinds.includes(reference.kind)) continue;
        const target = resolver.resolve(reference.id, reference.anchor);
        if (!target.found) continue;
        const edge = { from, to: target.note, reference };
        this.#outgoing.get(from)!.push(edge);
        this.#incoming.get(target.note)!.push(edge);
      }
    }
  }

  outgoing(note: IndexedNote): Edge[] {
    return this.#outgoing.get(note) ?? [];
  }

  incoming(note: IndexedNote): Edge[] {
    return this.#incoming.get(note) ?? [];
  }

  /** Notes that the given one leads to, directly or not. It is never part of the result. */
  successors(note: IndexedNote, recursive: boolean): IndexedNote[] {
    return reach(note, recursive, (from) => this.outgoing(from).map(({ to }) => to));
  }

  /** Notes that lead to the given one, directly or not. It is never part of the result. */
  predecessors(note: IndexedNote, recursive: boolean): IndexedNote[] {
    return reach(note, recursive, (to) => this.incoming(to).map(({ from }) => from));
  }
}

function reach(
  start: IndexedNote,
  recursive: boolean,
  next: (note: IndexedNote) => IndexedNote[],
): IndexedNote[] {
  const reached = new Set(next(start));
  // Notes added to a set during its iteration are visited too.
  if (recursive) for (const note of reached) for (const other of next(note)) reached.add(other);
  reached.delete(start);
  return [...reached];
}
