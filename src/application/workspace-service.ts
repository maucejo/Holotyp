import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { localDate, type Clock, type IdGenerator } from "../domain/environment.ts";
import { NoteExtractor } from "../extraction/note-extractor.ts";
import { Indexer } from "../indexing/indexer.ts";
import { WasmSyntaxParser } from "../parser/wasm-parser.ts";
import { GitHistory } from "../storage/git-history.ts";
import { NodeFileStore } from "../storage/node-file-store.ts";
import { SqliteIndexStore } from "../storage/sqlite-index-store.ts";
import { BibliographyService } from "./bibliography-service.ts";
import { CompletionService } from "./completion-service.ts";
import { CompositionService } from "./composition-service.ts";
import { DashboardService } from "./dashboard-service.ts";
import { GraphService } from "./graph-service.ts";
import { LinkService } from "./link-service.ts";
import { MergeService } from "./merge-service.ts";
import { NoteService } from "./note-service.ts";
import { updatePackage, type PackageUpdate } from "./package-update.ts";
import { ReviewService } from "./review-service.ts";
import { SearchService } from "./search-service.ts";
import { SnapshotProvider } from "./snapshot.ts";
import { SplitService } from "./split-service.ts";
import { SuggestionService } from "./suggestion-service.ts";
import { TaskService } from "./task-service.ts";
import { ValidationService } from "./validation-service.ts";

/** An open knowledge base. */
export interface Workspace {
  readonly root: string;
  readonly index: Indexer;
  readonly notes: NoteService;
  readonly links: LinkService;
  readonly graph: GraphService;
  readonly search: SearchService;
  readonly completion: CompletionService;
  readonly suggestions: SuggestionService;
  readonly split: SplitService;
  readonly merge: MergeService;
  readonly composition: CompositionService;
  readonly reviews: ReviewService;
  readonly bibliography: BibliographyService;
  readonly tasks: TaskService;
  readonly dashboard: DashboardService;
  readonly validation: ValidationService;
  /** Waits for the updates in progress. The workspace must not be used afterwards. */
  close(): Promise<void>;
}

export interface EngineOptions {
  /** Location of `typst-parser.wasm`, which depends on how the engine is packaged. */
  parserPath: string | URL;
  clock?: Clock;
  ids?: IdGenerator;
  /** Location of Git, or `undefined` if it is not available. Only used to date the changes of files. */
  git?: () => Promise<string | undefined>;
}

const systemClock: Clock = { today: () => localDate(new Date()) };

/** Entry point of the engine: chooses the implementations and assembles the services. */
export class WorkspaceService {
  readonly #syntaxParser: WasmSyntaxParser;
  readonly #parser: NoteExtractor;
  readonly #clock: Clock;
  readonly #ids: IdGenerator;
  readonly #git: () => Promise<string | undefined>;

  constructor({ parserPath, clock = systemClock, ids = { uuid: randomUUID }, git = async () => undefined }: EngineOptions) {
    this.#syntaxParser = WasmSyntaxParser.fromFile(parserPath);
    this.#parser = new NoteExtractor(this.#syntaxParser);
    this.#clock = clock;
    this.#ids = ids;
    this.#git = git;
  }

  /** Replaces the package of a base with the one in the folder `source`. */
  updatePackage(root: string, source: string, language?: string): Promise<PackageUpdate> {
    return updatePackage(root, source, this.#syntaxParser, language);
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
    const search = new SearchService(store, snapshots);
    const notes = new NoteService({
      files,
      parser: this.#parser,
      indexer,
      snapshots,
      clock: this.#clock,
      ids: this.#ids,
    });
    const tasks = new TaskService({
      syntaxParser: this.#syntaxParser,
      files,
      snapshots,
      clock: this.#clock,
    });
    const validation = new ValidationService(store, files);
    const graph = new GraphService(snapshots);
    const reviews = new ReviewService({
      syntaxParser: this.#syntaxParser,
      parser: this.#parser,
      files,
      snapshots,
      clock: this.#clock,
    });
    const links = new LinkService(this.#parser, files, store, snapshots, this.#syntaxParser);
    return {
      root,
      index: indexer,
      notes,
      links,
      graph,
      search,
      completion: new CompletionService({
        syntaxParser: this.#syntaxParser,
        index: store,
        files,
        snapshots,
        search,
      }),
      suggestions: new SuggestionService({
        syntaxParser: this.#syntaxParser,
        parser: this.#parser,
        index: store,
        files,
        snapshots,
        links,
      }),
      split: new SplitService(this.#syntaxParser, this.#parser, notes, snapshots),
      merge: new MergeService(this.#syntaxParser, this.#parser, store, snapshots),
      composition: new CompositionService(this.#syntaxParser, this.#parser, snapshots),
      reviews,
      bibliography: new BibliographyService(store, files, notes, snapshots),
      tasks,
      dashboard: new DashboardService({
        index: store,
        snapshots,
        tasks,
        graph,
        validation,
        reviews,
        history: new GitHistory(root, this.#git),
        clock: this.#clock,
      }),
      validation,
      async close() {
        await indexer.idle();
        store.close();
      },
    };
  }
}
