import type { Network } from "../graph/network.ts";

export type Scope = "base" | "note";

/** Texts in the language of VSCode. Those of `graph.html` are placeholders with the same names. */
export interface GraphTexts {
  title: string;
  scope: string;
  wholeBase: string;
  aroundNote: string;
  distance: string;
  findNote: string;
  rearrange: string;
  rearrangeHelp: string;
  fit: string;
  fitHelp: string;
  filters: string;
  graphHelp: string;
  notes: string;
  connections: string;
  status: string;
  tag: string;
  project: string;
  orphansOnly: string;
  relations: string;
  links: string;
  inclusions: string;
  projects: string;
  anyStatus: string;
  anyTag: string;
  anyProject: string;
  noType: string;
  /** Visible notes, all notes, connections. */
  count: string;
  /** The same, and visible orphans. */
  countOrphans: string;
  emptyBase: string;
  noActiveNote: string;
  noMatch: string;
  orphan: string;
  linksTo: string;
  includes: string;
  belongsTo: string;
  /** Kind of connection, and number of occurrences. */
  times: string;
}

/** From the extension to the graph view. */
export type ToView =
  | { type: "network"; network: Network; active?: string }
  /** Path of the note of the active editor. */
  | { type: "active"; path: string }
  | { type: "scope"; scope: Scope };

/** From the graph view to the extension. */
export type FromView =
  | { type: "ready" }
  | { type: "open"; path: string }
  /** What is displayed after the filters, for the integration tests. */
  | { type: "rendered"; nodes: number; edges: number };
