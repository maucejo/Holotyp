import type { Diagnostic, Range } from "./diagnostic.ts";
import type { Fragment, ListQuery, NoteMetadata, ParsedFile, Reference, Section, Task } from "./parsed-file.ts";

export interface FileInfo {
  path: string;
  /** Modification time, in whole milliseconds. */
  mtime: number;
  size: number;
}

/** Files of a knowledge base. Paths are those described in `paths.ts`. */
export interface FileStore {
  /**
   * Every file, except those in hidden folders.
   *
   * @param onFailure Receives the files and folders that cannot be read, which are then left out.
   *   Without it, the first one makes the call fail.
   */
  list(onFailure?: (path: string, error: unknown) => void): Promise<FileInfo[]>;
  /** Returns `undefined` if the path is not a file of the base. */
  stat(path: string): Promise<FileInfo | undefined>;
  /**
   * Paths of existing files as they are written on the disk, by given path. They only differ where
   * the file system ignores case or Unicode normalization, as on macOS and Windows.
   */
  actualPaths(paths: string[]): Promise<Map<string, string>>;
  read(path: string): Promise<string>;
  /** SHA-256 of the content of a file of any kind, or `undefined` if the path is not a file of the base. */
  digest(path: string): Promise<string | undefined>;
  /** Replaces a file atomically, creating its folder if necessary. */
  write(path: string, content: string): Promise<void>;
  /** Creates a file and its folder. Returns `false`, without writing, if it already exists. */
  create(path: string, content: string): Promise<boolean>;
  /** Copies a file of any kind, creating the folder of the copy. */
  copy(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
}

/** What a version control system knows about the files of a base. */
export interface FileHistory {
  /**
   * Time of the last recorded change of each file, in milliseconds, by path. Files with changes that
   * are not recorded yet are left out. Empty if there is no history.
   */
  changes(): Promise<Map<string, number>>;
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
  tasks: Task[];
  lists: ListQuery[];
}

export type IndexChange =
  | { type: "replace"; file: FileState; parsed: ParsedFile }
  /** The file has been rewritten with the same content. */
  | { type: "touch"; file: FileState }
  | { type: "delete"; path: string };

/** Entry of a bibliography file. */
export interface BibliographyEntry {
  key: string;
  /** Such as `article`. */
  type: string;
  title?: string;
  /** Family names. */
  authors: string[];
  year?: string;
  /** Bibliography file, and place of the entry in it. */
  path: string;
  range: Range;
}

export interface SearchFilters {
  type?: string;
  status?: string;
  /** Compared without case. */
  tag?: string;
  /** UUIDs of projects: selects these notes and those that belong to one of them. */
  projects?: string[];
}

export interface SearchQuery extends SearchFilters {
  /**
   * Terms that must all be present, each with its spelling variants. A term is the beginning
   * of a word. Without any term, every note is selected.
   */
  terms: string[][];
  limit: number;
}

export interface SearchResult {
  path: string;
  id: string;
  title?: string;
  type?: string;
  status?: string;
  /** Extract of the content, with the position of the matches. */
  excerpt: { text: string; matches: Range[] };
}

/** Presence of a word in a note. */
export interface WordOccurrence {
  word: string;
  path: string;
  /** Number of occurrences. Those in the title, the aliases, the tags and the description count more. */
  weight: number;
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
  /** Sorted by key. If several entries have the same key, only the first one is given. */
  citations(): BibliographyEntry[];
  /** Entries left out of `citations`, as their key is that of a previous one. */
  duplicateCitations(): BibliographyEntry[];
  /** Replaces every entry. The first ones have priority. */
  setCitations(citations: BibliographyEntry[]): void;
  /** Best results first. */
  search(query: SearchQuery): SearchResult[];
  /** Number of notes that contain each word, without those that only the note at `path` contains. Words are without case or diacritics. */
  wordCounts(words: string[], path: string): Map<string, number>;
  /** Notes that contain the words, in the same form. */
  wordOccurrences(words: string[]): WordOccurrence[];
  /** Changes whenever the index is modified, including by another process. */
  revision(): string;
  clear(): void;
  close(): void;
}
