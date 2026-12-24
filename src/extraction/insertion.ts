import { textOf, type SyntaxNode, type SyntaxParser, type SyntaxTree } from "../parser/syntax.ts";
import { levelOf, presentationOf } from "./presentation.ts";

export interface InsertionPoint {
  offset: number;
  /** Level of the heading that contains this place, or 0. */
  level: number;
  /** Line breaks that separate the new paragraph from what surrounds it. */
  before: string;
  after: string;
}

/** End of the declaration and of the presentation of a note, or 0. */
export function bodyStart(tree: SyntaxTree): number {
  const isDeclaration = ({ kind, children: [callee] }: SyntaxNode) =>
    kind === "FuncCall" && callee !== undefined && textOf(tree, callee) === "note";
  return tree.root.children.findLast(
    (node) => isDeclaration(node) || presentationOf(tree, node) === "theme",
  )?.end ?? 0;
}

/**
 * Place of a new paragraph at the top level of a document, as close as possible to an offset:
 * never inside another element, nor before the declaration and the presentation of the note.
 */
export function insertionPoint(parser: SyntaxParser, source: string, cursor: number): InsertionPoint {
  const tree = parser.parse(source);
  const nodes = tree.root.children;
  const wanted = Math.max(cursor, bodyStart(tree));

  let offset = wanted;
  const line = source.slice(
    source.lastIndexOf("\n", wanted - 1) + 1,
    /\r?\n|$/.exec(source.slice(wanted))!.index + wanted,
  );
  const isInside = nodes.some(
    (node) => node.start < wanted && wanted < node.end && !["Space", "Parbreak"].includes(node.kind),
  );
  if (line.trim() !== "" || isInside) {
    // After the current paragraph, or just after the current heading.
    const index = Math.max(0, nodes.findLastIndex((node) => node.start < wanted));
    const next = nodes.findIndex(
      ({ kind }, i) => (i === index && kind === "Parbreak") || (i > index && ["Parbreak", "Heading"].includes(kind)),
    );
    const current = nodes[index];
    offset = current?.kind === "Heading" ? current.end : (nodes[next]?.start ?? source.length);
  }

  const count = (text: string | undefined) => text?.match(/\n/g)?.length ?? 0;
  const above = source.slice(0, offset);
  const below = source.slice(offset);
  const heading = nodes.findLast((node) => node.kind === "Heading" && node.start < offset);
  return {
    offset,
    level: heading ? levelOf(heading) : 0,
    before: above.trim() === "" ? "" : "\n".repeat(Math.max(0, 2 - count(/\s*$/.exec(above)?.[0]))),
    after: "\n".repeat(below.trim() === "" ? Number(count(below) === 0) : Math.max(0, 2 - count(/^\s*/.exec(below)?.[0]))),
  };
}
