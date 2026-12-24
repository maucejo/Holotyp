import type { Range } from "../domain/diagnostic.ts";
import { textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";

/** Literal text: its source is what is displayed. */
const literal = ["Text", "Space", "SmartQuote", "Shorthand"];
/** Elements where a link would be out of place, or without effect. */
const excluded = ["Heading", "Raw", "Equation", "Link", "Ref", "Label"];
const links = ["link", "note-link", "note-ref", "resource-link", "note"];

/** Ranges of continuous text in which a link can be added, in document order. */
export function proseRanges(tree: SyntaxTree): Range[] {
  const ranges: Range[] = [];
  const visit = (node: SyntaxNode): void => {
    if (excluded.includes(node.kind)) return;
    const callee = node.kind === "FuncCall" ? node.children[0] : undefined;
    if (callee && links.includes(textOf(tree, callee))) return;
    let current: Range | undefined;
    for (const child of node.children) {
      if (node.kind === "Markup" && literal.includes(child.kind)) {
        if (current) current.end = child.end;
        else ranges.push((current = { start: child.start, end: child.end }));
      } else {
        current = undefined;
        visit(child);
      }
    }
  };
  visit(tree.root);
  return ranges;
}
