import type { Diagnostic, Range } from "./diagnostic.ts";

/** Plain form of a static Typst value. Dates are written `YYYY-MM-DD`. */
export type Value = string | number | boolean | null | Value[] | { [key: string]: Value };

/** A semantic relation declared by a note towards another one. */
export interface Relation {
  /** Such as `supports`: the note that declares the relation is its subject. */
  type: string;
  /** UUID of the other note. */
  target: string;
  /** String literal of the target. */
  range: Range;
}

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
  /** Empty if the note uses the author of the base. */
  authors: string[];
  tags: string[];
  aliases: string[];
  description?: string;
  projects: string[];
  /** In the order of the declaration. */
  relations: Relation[];
  extra: Record<string, Value>;
}

/** Source ranges of a `note(...)` call, used to report and edit its arguments. */
export interface Declaration {
  range: Range;
  /** Content between the parentheses. */
  body: Range;
  args: { name: string; range: Range; value: Range }[];
  /** String literals of `projects`, in the same order as those of the metadata. */
  projectRanges: Range[];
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

export type Priority = "high" | "low";

/** A list item that starts with `[ ]` or `[x]`. */
export interface Task {
  /** Without its details. U+FFFC stands for the text of a `note-ref` or a `citation`. */
  text: string;
  done: boolean;
  /** `YYYY-MM-DD` */
  due?: string;
  /** Absent for a normal priority. */
  priority?: Priority;
  /** `YYYY-MM-DD` */
  completed?: string;
  /** From `[` to the end of its text, without the items it contains. */
  range: Range;
}

export type NoteReferenceKind = "link" | "ref" | "transclude" | "embed";

export type Reference = {
  /** The whole call. */
  range: Range;
  /** The string literal of the identifier, path or key. */
  targetRange: Range;
} & (
  | { kind: NoteReferenceKind; id: string; anchor?: string }
  | { kind: "resource"; path: string }
  /** `supplement`: place cited in the reference, such as `p. 12`, without markup. */
  | { kind: "citation"; key: string; supplement?: string }
);

export const listOrders = ["title", "created", "modified"] as const;

/** Notes requested by a call to `note-list`. An empty filter accepts every note. */
export interface ListQuery {
  /** UUIDs of projects. */
  project: string[];
  tag: string[];
  type: string[];
  status: string[];
  sort: (typeof listOrders)[number];
  /** String literals of the projects, in the same order. */
  projectRanges: Range[];
}

/** Everything the index needs to know about a file. */
export interface ParsedFile {
  /** Absent if the file has no declaration, or if its `id` is invalid. */
  note?: NoteMetadata;
  declaration?: Declaration;
  /** In document order. */
  sections: Section[];
  fragments: Fragment[];
  references: Reference[];
  tasks: Task[];
  lists: ListQuery[];
  /** Searchable text. */
  text: string;
  diagnostics: Diagnostic[];
}

export interface NoteParser {
  /** Never throws because of the content of the source. */
  parse(source: string): ParsedFile;
}
