import type { Reference } from "../domain/parsed-file.ts";
import type { Edge } from "../graph/reference-graph.ts";
import type { Resolution } from "../resolution/resolver.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export class LinkService {
  readonly #snapshots: SnapshotProvider;

  constructor(snapshots: SnapshotProvider) {
    this.#snapshots = snapshots;
  }

  resolve(id: string, anchor?: string): Resolution {
    return this.#snapshots.current().resolver.resolve(id, anchor);
  }

  /**
   * References of a note, in document order. Those to notes, including inclusions, have a
   * resolution; resources and citations do not.
   */
  outgoing(path: string): { reference: Reference; target?: Resolution }[] {
    const references = this.#snapshots.current().note(path)?.references ?? [];
    return references.map((reference) =>
      reference.kind === "resource" || reference.kind === "citation"
        ? { reference }
        : { reference, target: this.resolve(reference.id, reference.anchor) },
    );
  }

  /** Links to a note, its sections and its fragments, from other notes. */
  backlinks(path: string): Edge[] {
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    return note ? snapshot.links.incoming(note).filter(({ from }) => from !== note) : [];
  }
}
