import type { Diagnostic, Range } from "./diagnostic.ts";

/** Plain form of a static Typst value. Dates are written `YYYY-MM-DD`. */
export type Value = string | number | boolean | null | Value[] | { [key: string]: Value };

export interface NoteMetadata {
  id: string;
  schemaVersion?: number;
  title?: string;
  type?: string;
  status?: string;
  /** `YYYY-MM-DD` */
  created?: string;
  /** `YYYY-MM-DD` */
  modified?: string;
  tags: string[];
  aliases: string[];
  description?: string;
  projects: string[];
  extra: Record<string, Value>;
}

/** Source ranges of a `note(...)` call, used to report and edit its arguments. */
export interface Declaration {
  range: Range;
  /** Content between the parentheses. */
  body: Range;
  args: { name: string; range: Range; value: Range }[];
}

export interface Section {
  anchor?: string;
  title: string;
  level: number;
  range: Range;
}

export interface Fragment {
  anchor: string;
  uid?: string;
  uidRange?: Range;
  range: Range;
}

export type NoteReferenceKind = "link" | "ref" | "transclude" | "embed";

export type Reference =
  | { kind: NoteReferenceKind; id: string; anchor?: string; range: Range }
  | { kind: "resource"; path: string; range: Range }
  | { kind: "citation"; key: string; range: Range };

/** Everything the index needs to know about a file. */
export interface ParsedFile {
  /** Absent if the file has no declaration, or if its `id` is invalid. */
  note?: NoteMetadata;
  declaration?: Declaration;
  /** In document order. */
  sections: Section[];
  fragments: Fragment[];
  references: Reference[];
  /** Searchable text. */
  text: string;
  diagnostics: Diagnostic[];
}

export interface NoteParser {
  /** Never throws because of the content of the source. */
  parse(source: string): ParsedFile;
}
