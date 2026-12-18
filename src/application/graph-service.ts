import type { IndexedNote } from "../domain/stores.ts";
import { buildNetwork, type Network } from "../graph/network.ts";
import type { RelationEdge } from "../graph/note-graph.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export class GraphService {
  readonly #snapshots: SnapshotProvider;

  constructor(snapshots: SnapshotProvider) {
    this.#snapshots = snapshots;
  }

  /** Notes included by the given one. */
  dependencies(path: string, { recursive = false } = {}): IndexedNote[] {
    const { inclusions, note } = this.#at(path);
    return note ? inclusions.successors(note, recursive) : [];
  }

  /** Notes that include the given one. */
  dependents(path: string, { recursive = false } = {}): IndexedNote[] {
    const { inclusions, note } = this.#at(path);
    return note ? inclusions.predecessors(note, recursive) : [];
  }

  /** Every note and every connection between two notes, for display. */
  network(): Network {
    const snapshot = this.#snapshots.current();
    return buildNetwork(snapshot.notes, snapshot);
  }

  /** Semantic relations that a note declares, and those that other notes declare towards it. */
  relations(path: string): { outgoing: RelationEdge[]; incoming: RelationEdge[] } {
    const { relations, note } = this.#at(path);
    return {
      outgoing: note ? relations.outgoing(note) : [],
      incoming: note ? relations.incoming(note) : [],
    };
  }

  /** Types of the relations of the base, standard or not, in alphabetical order. */
  relationTypes(): string[] {
    const { edges } = this.#snapshots.current().relations;
    return [...new Set(edges.map(({ relation }) => relation.type))].sort();
  }

  /** Notes without any link, inclusion or relation from or to another note. */
  orphans(): IndexedNote[] {
    const { notes, links, inclusions, relations } = this.#snapshots.current();
    return notes.filter((note) =>
      [links, inclusions, relations].every(
        (graph) =>
          graph.successors(note, false).length === 0 &&
          graph.predecessors(note, false).length === 0,
      ),
    );
  }

  #at(path: string) {
    const snapshot = this.#snapshots.current();
    return { inclusions: snapshot.inclusions, relations: snapshot.relations, note: snapshot.note(path) };
  }
}
