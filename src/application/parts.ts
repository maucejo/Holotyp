import type { Range } from "../domain/diagnostic.ts";
import type { ReferenceEdge } from "../graph/note-graph.ts";
import type { Resolver } from "../resolution/resolver.ts";

/** What an inclusion takes from a note. */
export interface IncludedPart {
  /** UUID of the note, followed by `#` and the anchor of the section or of the fragment. */
  key: string;
  anchor?: string;
  /** Name displayed. Absent for a whole note. */
  name?: string;
  range?: Range;
}

export function partOf({ to, reference }: ReferenceEdge, resolver: Resolver): IncludedPart {
  const target = reference.kind === "resource" || reference.kind === "citation"
    ? undefined
    : resolver.resolve(reference.id, reference.anchor);
  const part = target?.found ? (target.section ?? target.fragment) : undefined;
  if (part?.anchor === undefined) return { key: to.id };
  const title = "title" in part ? part.title : "";
  return { key: `${to.id}#${part.anchor}`, anchor: part.anchor, name: title || part.anchor, range: part.range };
}
