import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import type { Clock, IdGenerator } from "../domain/environment.ts";
import { NoteExtractor } from "../extraction/note-extractor.ts";
import { Indexer } from "../indexing/indexer.ts";
import { WasmSyntaxParser } from "../parser/wasm-parser.ts";
import { NodeFileStore } from "../storage/node-file-store.ts";
import { SqliteIndexStore } from "../storage/sqlite-index-store.ts";
import { GraphService } from "./graph-service.ts";
import { LinkService } from "./link-service.ts";
import { NoteService } from "./note-service.ts";
import { SearchService } from "./search-service.ts";
import { SnapshotProvider } from "./snapshot.ts";
import { ValidationService } from "./validation-service.ts";

/** An open knowledge base. */
export interface Workspace {
  readonly root: string;
  readonly index: Indexer;
  readonly notes: NoteService;
  readonly links: LinkService;
  readonly graph: GraphService;
  readonly search: SearchService;
  readonly validation: ValidationService;
  /** Waits for the updates in progress. The workspace must not be used afterwards. */
  close(): Promise<void>;
}

export interface EngineOptions {
  /** Location of `typst-parser.wasm`, which depends on how the engine is packaged. */
  parserPath: string | URL;
  clock?: Clock;
  ids?: IdGenerator;
}

const systemClock: Clock = {
  today() {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  },
};

/** Entry point of the engine: chooses the implementations and assembles the services. */
export class WorkspaceService {
  readonly #parser: NoteExtractor;
  readonly #clock: Clock;
  readonly #ids: IdGenerator;

  constructor({ parserPath, clock = systemClock, ids = { uuid: randomUUID } }: EngineOptions) {
    this.#parser = new NoteExtractor(WasmSyntaxParser.fromFile(parserPath));
    this.#clock = clock;
    this.#ids = ids;
  }

  /**
   * Opens the knowledge base in a folder. The index may be outdated: call
   * `index.updateAll()` to update it, which can be done in the background.
   */
  async open(root: string): Promise<Workspace> {
    if (!(await stat(root)).isDirectory()) throw new Error(`Not a folder: ${root}`);
    const files = new NodeFileStore(root);
    const store = new SqliteIndexStore(join(root, ".pkm", "index.sqlite"));
    const indexer = new Indexer(files, store, this.#parser);
    const snapshots = new SnapshotProvider(store);
    return {
      root,
      index: indexer,
      notes: new NoteService({
        files,
        parser: this.#parser,
        indexer,
        snapshots,
        clock: this.#clock,
        ids: this.#ids,
      }),
      links: new LinkService(snapshots),
      graph: new GraphService(snapshots),
      search: new SearchService(store, snapshots),
      validation: new ValidationService(store, files),
      async close() {
        await indexer.idle();
        store.close();
      },
    };
  }
}
