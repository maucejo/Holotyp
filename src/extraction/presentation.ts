import { childOf, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";
import { expressions } from "./values.ts";

/**
 * Function applied by `#show: theme`, `#show: theme.with(..)` or `#show: appendix`, the rules
 * that the package removes from included notes.
 */
export function presentationOf(tree: SyntaxTree, rule: SyntaxNode): "theme" | "appendix" | undefined {
  if (rule.kind !== "ShowRule") return undefined;
  const [keyword, transform, ...others] = expressions(rule);
  if (keyword?.kind !== "Show" || !transform || others.length > 0) return undefined;
  if (transform.kind === "Ident") {
    const name = textOf(tree, transform);
    return name === "theme" || name === "appendix" ? name : undefined;
  }
  const callee = transform.kind === "FuncCall" ? transform.children[0] : undefined;
  return callee?.kind === "FieldAccess" && textOf(tree, callee) === "theme.with" ? "theme" : undefined;
}

/** Level of a heading written with `=`. */
export function levelOf(heading: SyntaxNode): number {
  const marker = childOf(heading, "HeadingMarker");
  return marker ? marker.end - marker.start : 1;
}
