import type { Diagnostic, Range } from "./diagnostic.ts";
import type { Fragment, NoteMetadata, ParsedFile, Reference, Section } from "./parsed-file.ts";

export interface FileInfo {
  path: string;
  /** Modification time, in whole milliseconds. */
  mtime: number;
  size: number;
}

/** Files of a knowledge base. Paths are those described in `paths.ts`. */
export interface FileStore {
  /** Every file, except those in hidden folders. */
  list(): Promise<FileInfo[]>;
  /** Returns `undefined` if the path is not a file of the base. */
  stat(path: string): Promise<FileInfo | undefined>;
  read(path: string): Promise<string>;
  /** Replaces a file atomically, creating its folder if necessary. */
  write(path: string, content: string): Promise<void>;
}

export interface FileState extends FileInfo {
  hash: string;
}

export interface IndexedNote extends NoteMetadata {
  path: string;
  wordCount: number;
  /** Value of the `id` argument. */
  idRange: Range;
  /** Value of the `projects` argument. */
  projectsRange?: Range;
  sections: Section[];
  fragments: Fragment[];
  references: Reference[];
}

export type IndexChange =
  | { type: "replace"; file: FileState; parsed: ParsedFile }
  /** The file has been rewritten with the same content. */
  | { type: "touch"; file: FileState }
  | { type: "delete"; path: string };

export interface CitationKey {
  key: string;
  /** Bibliography file. */
  path: string;
}

/** Derived data: it can be cleared and rebuilt from the files at any time. */
export interface IndexStore {
  /** Analyzed files, including those that are not notes. */
  files(): FileState[];
  /** Applies all changes, or none. */
  apply(changes: IndexChange[]): void;
  /** Sorted by path. */
  notes(): IndexedNote[];
  /** Diagnostics determined from each file alone, by path. */
  diagnostics(): Map<string, Diagnostic[]>;
  citations(): CitationKey[];
  setCitations(citations: CitationKey[]): void;
  clear(): void;
  close(): void;
}
