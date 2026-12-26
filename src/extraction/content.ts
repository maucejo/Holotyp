import type { Range } from "../domain/diagnostic.ts";
import type { ParsedFile } from "../domain/parsed-file.ts";
import { isTrivia, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";
import { presentationOf } from "./presentation.ts";
import { expressions } from "./values.ts";

/** What a note, or a part of it, brings to a document that includes it. */
export interface IncludedContent {
  /** Form of the source that only changes with the content. It is compared, never displayed. */
  text: string;
  /** Files read by the content, as they are written in the source and in the same order. */
  files: string[];
}

/**
 * Content of a note, or of one of its sections or fragments. Comments, the declaration, the design
 * and the anchors of sections are left out: they do not change what a document displays.
 *
 * @returns `undefined` if the note does not have this anchor.
 */
export function includedContent(tree: SyntaxTree, parsed: ParsedFile, anchor?: string): IncludedContent | undefined {
  const whole = { start: tree.root.start, end: tree.root.end };
  const range = anchor === undefined
    ? whole
    : [...parsed.sections, ...parsed.fragments].find((part) => part.anchor === anchor)?.range;
  if (!range) return undefined;
  const isInside = ({ start, end }: Range) => range.start <= start && end <= range.end;

  // A fragment is an argument of `anchor`, and anything else is made of nodes of the top level.
  const fragment = parsed.fragments.find((part) => part.anchor === anchor && anchor !== undefined);
  const nodes = fragment ? [nodeAt(tree.root, range)] : contentNodes(tree, parsed).filter(isInside);
  return {
    text: serialize(tree, nodes, true).trim(),
    files: parsed.references.flatMap((reference) => {
      if (reference.kind !== "resource" || !isInside(reference.range)) return [];
      // A link does not display its file, and the document has its own bibliography.
      const call = textOf(tree, reference.range);
      return /^(?:resource-link|bibliography)\b/.test(call) ? [] : [reference.path];
    }),
  };
}

/** Nodes of the top level that an inclusion keeps. */
function contentNodes(tree: SyntaxTree, { declaration }: ParsedFile): SyntaxNode[] {
  const result: SyntaxNode[] = [];
  for (const node of tree.root.children) {
    const isIgnored =
      (node.start === declaration?.range.start && node.end === declaration.range.end) ||
      presentationOf(tree, node) !== undefined ||
      isSectionAnchor(tree, node);
    if (!isIgnored) result.push(node);
    else if (result.at(-1)?.kind === "Hash") result.pop();
  }
  return result;
}

function isSectionAnchor(tree: SyntaxTree, node: SyntaxNode): boolean {
  const [callee, args] = node.children;
  return node.kind === "FuncCall" && callee !== undefined && args?.kind === "Args" &&
    textOf(tree, callee) === "anchor" && expressions(args).length === 1;
}

function nodeAt(root: SyntaxNode, { start, end }: Range): SyntaxNode {
  let node = root;
  while (node.start !== start || node.end !== end) {
    const child = node.children.find((item) => item.start <= start && end <= item.end);
    if (!child) return node;
    node = child;
  }
  return node;
}

/**
 * Source of some nodes, without comments. The limits of nodes are kept, as the indentation of a
 * list is not. Runs of spaces are equivalent to one, and spaces do not matter in code.
 */
function serialize(tree: SyntaxTree, nodes: SyntaxNode[], hasSpaces: boolean): string {
  let result = "";
  let space = "";
  for (const node of nodes) {
    if (isTrivia(node)) {
      if (node.kind === "Parbreak") space = "\n\n";
      else if (node.kind === "Space") space ||= " ";
      continue;
    }
    result += hasSpaces ? space : "\u0000";
    space = "";
    const isMarkupOrMath = node.kind === "Markup" || node.kind === "Equation" || node.kind.startsWith("Math");
    result += node.children.length === 0
      // Git can change the ends of lines from one computer to another.
      ? textOf(tree, node).replaceAll("\r\n", "\n")
      : `\u0001${node.kind}\u0002${serialize(tree, node.children, isMarkupOrMath)}\u0003`;
  }
  return hasSpaces ? result + space : result;
}
