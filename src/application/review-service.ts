import { createHash } from "node:crypto";
import { isDate, toIsoDate, type Clock } from "../domain/environment.ts";
import type { NoteParser } from "../domain/parsed-file.ts";
import { resolveResource } from "../domain/paths.ts";
import type { FileStore, IndexedNote } from "../domain/stores.ts";
import { includedContent, type IncludedContent } from "../extraction/content.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { contains } from "./composition-service.ts";
import { partOf, type IncludedPart } from "./parts.ts";
import type { SnapshotProvider } from "./snapshot.ts";

/** Unlike the other files of `.pkm/`, it cannot be computed again. */
export const reviewsPath = ".pkm/reviews.json";

/** Version of the file and of the rules of fingerprints. */
const reviewsVersion = 1;

interface StoredReview {
  /** `YYYY-MM-DD` */
  reviewed: string;
  /** Commit that contains what was reviewed. */
  commit?: string;
  /** Fingerprints, by key of part. */
  parts: Record<string, string>;
}

/** A part that a document includes, directly or not, to be read again. */
export interface OutdatedPart {
  key: string;
  note: IndexedNote;
  state: "changed" | "added";
}

/** A document that has been marked as reviewed. */
export interface DocumentReview {
  document: IndexedNote;
  /** `YYYY-MM-DD` */
  reviewed: string;
  commit?: string;
  /** In document order. Empty if nothing has changed since the review. */
  outdated: OutdatedPart[];
}

interface Inclusion extends IncludedPart {
  note: IndexedNote;
}

/** Tells which contents of a composite document have changed since the user read it through. */
export class ReviewService {
  readonly #syntaxParser: SyntaxParser;
  readonly #parser: NoteParser;
  readonly #files: FileStore;
  readonly #snapshots: SnapshotProvider;
  readonly #clock: Clock;
  /** Contents of the last version read of each note, by anchor. */
  readonly #contents = new Map<string, { source: string; parts: Map<string | undefined, IncludedContent | undefined> }>();
  readonly #digests = new Map<string, { mtime: number; size: number; digest: string | undefined }>();
  /** Files other than notes, such as images, that the last fingerprints depend on. */
  readonly #resources = new Set<string>();

  constructor(options: {
    syntaxParser: SyntaxParser;
    parser: NoteParser;
    files: FileStore;
    snapshots: SnapshotProvider;
    clock: Clock;
  }) {
    this.#syntaxParser = options.syntaxParser;
    this.#parser = options.parser;
    this.#files = options.files;
    this.#snapshots = options.snapshots;
    this.#clock = options.clock;
  }

  /** Why the reviews cannot be read, if this is the case. They are then ignored, and never overwritten. */
  async problem(): Promise<string | undefined> {
    try {
      await this.#load();
      return undefined;
    } catch (error) {
      return (error as Error).message;
    }
  }

  /** Whether a change of a file that is not a note can change the state of a document. */
  dependsOn(path: string): boolean {
    return this.#resources.has(path);
  }

  /** State of a document, or `undefined` if it has never been marked as reviewed. */
  async status(path: string): Promise<DocumentReview | undefined> {
    const document = this.#snapshots.current().note(path);
    const review = document && (await this.#loadIfValid()).get(document.id);
    return review && this.#compare(document, review);
  }

  /** Documents with parts to read again, without archived ones. The oldest reviews come first. */
  async outdated(): Promise<DocumentReview[]> {
    const reviews = await this.#loadIfValid();
    const result: DocumentReview[] = [];
    for (const document of this.#snapshots.current().notes) {
      const review = document.status === "archived" ? undefined : reviews.get(document.id);
      const state = review && (await this.#compare(document, review));
      if (state && state.outdated.length > 0) result.push(state);
    }
    return result.sort((a, b) => a.reviewed.localeCompare(b.reviewed));
  }

  /** Files whose content is recorded with a review: the document, the notes and what they read. */
  async files(path: string): Promise<string[]> {
    const result = new Set([path]);
    for (const { note, anchor } of this.#inclusions(this.#documentAt(path))) {
      result.add(note.path);
      for (const file of (await this.#content(note, anchor))?.files ?? []) {
        const resource = resolveResource(note.path, file);
        if (resource !== undefined && (await this.#files.stat(resource))) result.add(resource);
      }
    }
    return [...result];
  }

  /**
   * Records the current state of everything that a document includes.
   *
   * @param commit Commit that contains the saved version of all of `files(path)`.
   * @returns Number of parts recorded.
   */
  async mark(path: string, commit?: string): Promise<number> {
    const document = this.#documentAt(path);
    const inclusions = this.#inclusions(document);
    if (inclusions.length === 0) throw new Error("This note includes no other note.");
    const parts: [string, string][] = [];
    for (const { key, note, anchor } of inclusions) {
      const fingerprint = await this.#fingerprint(note, anchor);
      if (fingerprint === undefined) throw new Error(`${note.path} has changed: try again once it is indexed.`);
      parts.push([key, fingerprint]);
    }
    const reviews = await this.#load();
    reviews.set(document.id, {
      reviewed: toIsoDate(this.#clock.today()),
      ...(commit !== undefined && { commit }),
      parts: Object.fromEntries(parts.sort(byKey)),
    });
    // A stable order limits conflicts between two computers.
    const documents = Object.fromEntries([...reviews].sort(byKey));
    await this.#files.write(reviewsPath, `${JSON.stringify({ version: reviewsVersion, documents }, undefined, 2)}\n`);
    return parts.length;
  }

  #documentAt(path: string): IndexedNote {
    const snapshot = this.#snapshots.current();
    const note = snapshot.note(path);
    if (!note) throw new Error(`${path} is not a note.`);
    if (snapshot.resolver.isDuplicated(note.id)) throw new Error("Another note has the same identifier.");
    return note;
  }

  async #compare(document: IndexedNote, { reviewed, commit, parts }: StoredReview): Promise<DocumentReview | undefined> {
    // The review could be that of the other note.
    if (this.#snapshots.current().resolver.isDuplicated(document.id)) return undefined;
    const outdated: OutdatedPart[] = [];
    for (const { key, note, anchor } of this.#inclusions(document)) {
      const known = Object.hasOwn(parts, key) ? parts[key] : undefined;
      if (known === undefined) {
        outdated.push({ key, note, state: "added" });
        continue;
      }
      // A file that has just been deleted or cannot be read is reported elsewhere.
      const current = await this.#fingerprint(note, anchor).catch(() => undefined);
      if (current !== undefined && current !== known) outdated.push({ key, note, state: "changed" });
    }
    return { document, reviewed, ...(commit !== undefined && { commit }), outdated };
  }

  /** Every part that a document includes, once, following the inclusions of the parts themselves. */
  #inclusions(document: IndexedNote): Inclusion[] {
    const { inclusions, resolver } = this.#snapshots.current();
    const result = new Map<string, Inclusion>();
    const visit = (note: IndexedNote, within: IncludedPart["range"]): void => {
      for (const edge of inclusions.outgoing(note)) {
        if (edge.to === document || (within && !contains(within, edge.reference.range))) continue;
        const part = partOf(edge, resolver);
        if (result.has(part.key)) continue;
        result.set(part.key, { ...part, note: edge.to });
        visit(edge.to, part.range);
      }
    };
    visit(document, undefined);
    return [...result.values()];
  }

  /** `undefined` if the anchor is no longer in the file. */
  async #fingerprint(note: IndexedNote, anchor: string | undefined): Promise<string | undefined> {
    const content = await this.#content(note, anchor);
    if (!content) return undefined;
    const hash = createHash("sha256").update(content.text);
    for (const file of content.files) {
      const path = resolveResource(note.path, file);
      hash.update(`\u0000${(path !== undefined && (await this.#digest(path))) || "missing"}`);
    }
    return `sha256:${hash.digest("hex")}`;
  }

  async #content(note: IndexedNote, anchor: string | undefined): Promise<IncludedContent | undefined> {
    const source = await this.#files.read(note.path);
    let known = this.#contents.get(note.path);
    if (known?.source !== source) {
      known = { source, parts: new Map() };
      this.#contents.set(note.path, known);
    }
    if (!known.parts.has(anchor)) {
      known.parts.set(anchor, includedContent(this.#syntaxParser.parse(source), this.#parser.parse(source), anchor));
    }
    return known.parts.get(anchor);
  }

  async #digest(path: string): Promise<string | undefined> {
    this.#resources.add(path);
    const info = await this.#files.stat(path);
    if (!info) return undefined;
    const known = this.#digests.get(path);
    if (known && known.mtime === info.mtime && known.size === info.size) return known.digest;
    const digest = await this.#files.digest(path);
    this.#digests.set(path, { mtime: info.mtime, size: info.size, digest });
    return digest;
  }

  async #loadIfValid(): Promise<Map<string, StoredReview>> {
    try {
      return await this.#load();
    } catch {
      // See `problem`.
      return new Map();
    }
  }

  /** Reviews by UUID of document. Those of unknown notes are kept: they may be on another branch. */
  async #load(): Promise<Map<string, StoredReview>> {
    if (!(await this.#files.stat(reviewsPath))) return new Map();
    const source = await this.#files.read(reviewsPath);
    let content: unknown;
    try {
      content = JSON.parse(source);
    } catch {
      throw new Error(`${reviewsPath} is not valid JSON. Correct it, for instance if it contains a merge conflict, or delete it.`);
    }
    if (isRecord(content) && typeof content.version === "number" && content.version > reviewsVersion) {
      throw new Error(`${reviewsPath} was written by a newer version of Holotyp.`);
    }
    const documents = isRecord(content) && content.version === reviewsVersion ? content.documents : undefined;
    if (!isRecord(documents) || !Object.values(documents).every(isReview)) {
      throw new Error(`${reviewsPath} does not have the expected content. Correct it or delete it.`);
    }
    return new Map(Object.entries(documents as Record<string, StoredReview>));
  }
}

function byKey([a]: [string, unknown], [b]: [string, unknown]): number {
  return a < b ? -1 : Number(a > b);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isReview(value: unknown): value is StoredReview {
  return (
    isRecord(value) &&
    typeof value.reviewed === "string" && isDate(value.reviewed) &&
    (value.commit === undefined || (typeof value.commit === "string" && /^[0-9a-f]{7,64}$/.test(value.commit))) &&
    isRecord(value.parts) &&
    Object.values(value.parts).every((part) => typeof part === "string")
  );
}
