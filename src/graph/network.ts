import type { IndexedNote } from "../domain/stores.ts";
import type { Edge, NoteGraph, ReferenceEdge, RelationEdge } from "./note-graph.ts";

// Plain data for the graph view. This module also runs in the webview: it only imports types.

/** `project`: from a note to a project it belongs to (`projects` in its metadata). */
export type EdgeKind = "relation" | "link" | "inclusion" | "project";

export interface NetworkNode {
  path: string;
  title: string;
  type?: string;
  status?: string;
  tags: string[];
  /** Without any edge, whatever the filters. */
  orphan: boolean;
}

/** Edges of the same kind, type and direction between two notes are merged. */
export interface NetworkEdge {
  from: string;
  to: string;
  kind: EdgeKind;
  /** Type of a relation. */
  type?: string;
  count: number;
}

export interface Network {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
}

export interface NetworkFilter {
  kinds: EdgeKind[];
  /** Types, or `""` for notes without a valid one. */
  hiddenTypes?: string[];
  status?: string;
  /** Compared without case. */
  tag?: string;
  /** Path of a project: keeps its note and those that belong to it, whatever the kinds of edges. */
  project?: string;
  orphansOnly?: boolean;
  /** Restricts the network to the notes around this one, which is always displayed. */
  center?: string;
  /** Number of edges from the center, in any direction. */
  depth?: number;
}

export function buildNetwork(
  notes: IndexedNote[],
  graphs: {
    links: NoteGraph<ReferenceEdge>;
    inclusions: NoteGraph<ReferenceEdge>;
    relations: NoteGraph<RelationEdge>;
  },
): Network {
  const edges = new Map<string, NetworkEdge>();
  const add = ({ from, to }: Pick<Edge, "from" | "to">, kind: EdgeKind, type?: string) => {
    if (from === to) return;
    const key = JSON.stringify([from.path, to.path, kind, type]);
    const known = edges.get(key);
    if (known) known.count++;
    else edges.set(key, { from: from.path, to: to.path, kind, ...(type !== undefined && { type }), count: 1 });
  };
  for (const edge of graphs.relations.edges) add(edge, "relation", edge.relation.type);
  for (const edge of graphs.links.edges) add(edge, "link");
  for (const edge of graphs.inclusions.edges) add(edge, "inclusion");
  const projects = new Map(notes.filter(({ type }) => type === "project").map((note) => [note.id, note]));
  for (const note of notes) {
    for (const id of new Set(note.projects)) {
      const project = projects.get(id);
      if (project) add({ from: note, to: project }, "project");
    }
  }

  const connected = new Set([...edges.values()].flatMap(({ from, to }) => [from, to]));
  return {
    nodes: notes.map(({ path, title, type, status, tags }) => ({
      path,
      title: title ?? path,
      ...(type !== undefined && { type }),
      ...(status !== undefined && { status }),
      tags,
      orphan: !connected.has(path),
    })),
    edges: [...edges.values()],
  };
}

/** Part of a network selected by the user. */
export function filterNetwork({ nodes, edges }: Network, filter: NetworkFilter): Network {
  const { kinds, hiddenTypes = [], status, project, orphansOnly = false, center, depth = 1 } = filter;
  const tag = filter.tag?.toLowerCase();
  const isLocal = center !== undefined && nodes.some(({ path }) => path === center);
  const members = new Set(edges.filter(({ kind, to }) => kind === "project" && to === project).map(({ from }) => from));
  let selected = nodes.filter(
    (node) =>
      (isLocal && node.path === center) ||
      (!hiddenTypes.includes(node.type ?? "") &&
        (status === undefined || node.status === status) &&
        (tag === undefined || node.tags.some((item) => item.toLowerCase() === tag)) &&
        (project === undefined || node.path === project || members.has(node.path)) &&
        (!orphansOnly || node.orphan)),
  );
  const between = () => {
    const paths = new Set(selected.map(({ path }) => path));
    return edges.filter(({ from, to, kind }) => kinds.includes(kind) && paths.has(from) && paths.has(to));
  };
  if (isLocal) {
    const neighbors = new Map<string, string[]>();
    const connect = (a: string, b: string) => {
      const known = neighbors.get(a);
      if (known) known.push(b);
      else neighbors.set(a, [b]);
    };
    for (const { from, to } of between()) {
      connect(from, to);
      connect(to, from);
    }
    const reached = new Set([center]);
    let last = [center];
    for (let step = 0; step < depth; step++) {
      last = [...new Set(last.flatMap((path) => neighbors.get(path) ?? []))].filter((path) => !reached.has(path));
      for (const path of last) reached.add(path);
    }
    selected = selected.filter(({ path }) => reached.has(path));
  }
  return { nodes: selected, edges: between() };
}
