import { bibtexEntries } from "./bibtex.ts";
import { hayagrivaEntries } from "./hayagriva.ts";

/** Entry of a bibliography file, with its place in the file. */
export interface FileEntry {
  key: string;
  /** Such as `article`, in lowercase. */
  type: string;
  title?: string;
  /** Family names. */
  authors: string[];
  year?: string;
  start: number;
  end: number;
}

/** Entries of a BibTeX file (`.bib`) or of a Hayagriva file (`.yml`, `.yaml`), in order. */
export function bibliographyEntries(path: string, source: string): FileEntry[] {
  return path.endsWith(".bib") ? bibtexEntries(source) : hayagrivaEntries(source);
}
