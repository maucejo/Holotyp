import type { IndexedNote, IndexStore } from "../domain/stores.ts";
import {
  inclusionKinds,
  linkKinds,
  NoteGraph,
  referenceEdges,
  relationEdges,
  type ReferenceEdge,
  type RelationEdge,
} from "../graph/note-graph.ts";
import { Resolver } from "../resolution/resolver.ts";

/** Notes of the index at a given time, with what is computed from them. */
export class Snapshot {
  readonly notes: IndexedNote[];
  readonly resolver: Resolver;
  readonly #byPath: Map<string, IndexedNote>;
  #links?: NoteGraph<ReferenceEdge>;
  #inclusions?: NoteGraph<ReferenceEdge>;
  #relations?: NoteGraph<RelationEdge>;

  constructor(notes: IndexedNote[]) {
    this.notes = notes;
    this.resolver = new Resolver(notes);
    this.#byPath = new Map(notes.map((note) => [note.path, note]));
  }

  note(path: string): IndexedNote | undefined {
    return this.#byPath.get(path);
  }

  get links(): NoteGraph<ReferenceEdge> {
    return (this.#links ??= new NoteGraph(referenceEdges(this.notes, this.resolver, linkKinds)));
  }

  get inclusions(): NoteGraph<ReferenceEdge> {
    return (this.#inclusions ??= new NoteGraph(
      referenceEdges(this.notes, this.resolver, inclusionKinds),
    ));
  }

  /** The knowledge graph. */
  get relations(): NoteGraph<RelationEdge> {
    return (this.#relations ??= new NoteGraph(relationEdges(this.notes, this.resolver)));
  }
}

/** Gives the current snapshot, read again only when the index has changed. */
export class SnapshotProvider {
  readonly #index: Pick<IndexStore, "notes" | "revision">;
  #cached: { revision: string; snapshot: Snapshot } | undefined;

  constructor(index: Pick<IndexStore, "notes" | "revision">) {
    this.#index = index;
  }

  current(): Snapshot {
    const revision = this.#index.revision();
    if (this.#cached?.revision !== revision) {
      this.#cached = { revision, snapshot: new Snapshot(this.#index.notes()) };
    }
    return this.#cached.snapshot;
  }
}
