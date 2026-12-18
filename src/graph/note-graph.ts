import type { NoteReferenceKind, Reference, Relation } from "../domain/parsed-file.ts";
import type { IndexedNote } from "../domain/stores.ts";
import type { Resolver } from "../resolution/resolver.ts";

export interface Edge {
  from: IndexedNote;
  to: IndexedNote;
}

/** A resolved reference from one note to another, or to itself. */
export interface ReferenceEdge extends Edge {
  reference: Reference;
}

/** A resolved semantic relation from one note to another. */
export interface RelationEdge extends Edge {
  relation: Relation;
}

/** Links between notes: `note-link` and `note-ref`. */
export const linkKinds: NoteReferenceKind[] = ["link", "ref"];
/** Inclusions: `transclude` and `embed`. */
export const inclusionKinds: NoteReferenceKind[] = ["transclude", "embed"];

/** Resolved references of some kinds. Links and inclusions are kept separate. */
export function referenceEdges(
  notes: IndexedNote[],
  resolver: Resolver,
  kinds: NoteReferenceKind[],
): ReferenceEdge[] {
  return notes.flatMap((from) =>
    from.references.flatMap((reference) => {
      if (reference.kind === "resource" || reference.kind === "citation") return [];
      if (!kinds.includes(reference.kind)) return [];
      const target = resolver.resolve(reference.id, reference.anchor);
      return target.found ? [{ from, to: target.note, reference }] : [];
    }),
  );
}

/** Relations that lead to another note. The others are reported by the validation. */
export function relationEdges(notes: IndexedNote[], resolver: Resolver): RelationEdge[] {
  return notes.flatMap((from) =>
    from.relations.flatMap((relation) => {
      const target = resolver.resolve(relation.target);
      return target.found && !target.fragment && target.note !== from
        ? [{ from, to: target.note, relation }]
        : [];
    }),
  );
}

export class NoteGraph<E extends Edge> {
  readonly edges: E[];
  readonly #outgoing: Map<IndexedNote, E[]>;
  readonly #incoming: Map<IndexedNote, E[]>;

  constructor(edges: E[]) {
    this.edges = edges;
    this.#outgoing = Map.groupBy(edges, ({ from }) => from);
    this.#incoming = Map.groupBy(edges, ({ to }) => to);
  }

  outgoing(note: IndexedNote): E[] {
    return this.#outgoing.get(note) ?? [];
  }

  incoming(note: IndexedNote): E[] {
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
