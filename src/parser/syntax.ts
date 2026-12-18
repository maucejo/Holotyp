import type { Range } from "../domain/diagnostic.ts";

/** Node of a Typst syntax tree. Kinds are those of `typst-syntax`, such as `FuncCall`. */
export interface SyntaxNode extends Range {
  kind: string;
  children: SyntaxNode[];
}

export interface SyntaxTree {
  source: string;
  root: SyntaxNode;
  errors: { message: string; range: Range }[];
}

export interface SyntaxParser {
  parse(source: string): SyntaxTree;
}

export function textOf(tree: SyntaxTree, node: Range): string {
  return tree.source.slice(node.start, node.end);
}

export function childOf(node: SyntaxNode, ...kinds: string[]): SyntaxNode | undefined {
  return node.children.find((child) => kinds.includes(child.kind));
}

const trivia = new Set(["Space", "Parbreak", "LineComment", "BlockComment", "Shebang"]);

export function isTrivia(node: SyntaxNode): boolean {
  return trivia.has(node.kind);
}
