import type { IndexedNote } from "../domain/stores.ts";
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

  /** Notes without any link or inclusion from or to another note. */
  orphans(): IndexedNote[] {
    const { notes, links, inclusions } = this.#snapshots.current();
    return notes.filter((note) =>
      [links, inclusions].every(
        (graph) =>
          graph.successors(note, false).length === 0 &&
          graph.predecessors(note, false).length === 0,
      ),
    );
  }

  #at(path: string) {
    const snapshot = this.#snapshots.current();
    return { inclusions: snapshot.inclusions, note: snapshot.note(path) };
  }
}
