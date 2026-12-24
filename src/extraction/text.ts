import { textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";

const shorthands: Record<string, string> = {
  "~": " ", "--": "–", "---": "—", "-?": "", "...": "…", "-": "−",
};

/**
 * Text of a heading or of a title, without markup. Equations keep their source, and U+FFFC replaces the nodes
 * chosen by `isPlaceholder`.
 */
export function plainText(
  tree: SyntaxTree,
  node: SyntaxNode,
  isPlaceholder: (node: SyntaxNode) => boolean = () => false,
): string {
  const replace = (item: SyntaxNode) => (isPlaceholder(item) ? "\uFFFC" : undefined);
  return collect(tree, node, true, new Set(), replace).replace(/\s+/g, " ").trim();
}

/**
 * Text of a node of a document, without markup. Equations keep their source.
 *
 * @param replace Text displayed in place of a node, or `undefined` to read its content.
 */
export function readableText(
  tree: SyntaxTree,
  node: SyntaxNode,
  replace: (node: SyntaxNode) => string | undefined,
): string {
  return collect(tree, node, true, new Set(), replace, false);
}

/** Text of a document, without comments, math and code. */
export function searchableText(tree: SyntaxTree, skipped: SyntaxNode[]): string {
  return collect(tree, tree.root, false, new Set(skipped))
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n\s*/g, "\n")
    .trim();
}

function collect(
  tree: SyntaxTree,
  root: SyntaxNode,
  keepMath: boolean,
  skipped = new Set<SyntaxNode>(),
  replace: (node: SyntaxNode) => string | undefined = () => undefined,
  inCode = root.kind !== "Markup",
): string {
  const parts: string[] = [];
  const visit = (node: SyntaxNode, inCode: boolean): void => {
    if (skipped.has(node)) return;
    const replacement = replace(node);
    if (replacement !== undefined) {
      parts.push(replacement);
      return;
    }
    switch (node.kind) {
      case "Markup":
        for (const child of node.children) visit(child, false);
        return;
      case "Raw":
        for (const child of node.children) {
          if (child.kind === "Text") parts.push(textOf(tree, child));
          if (child.kind === "RawTrimmed") parts.push("\n");
        }
        return;
      case "Equation":
        parts.push(keepMath ? textOf(tree, node).slice(1, -1).trim() : " ");
        if (!keepMath) break; // Content blocks may be nested in an equation.
        return;
    }
    if (!inCode) {
      switch (node.kind) {
        case "Text":
        case "SmartQuote":
        case "Link":
          parts.push(textOf(tree, node));
          return;
        case "Space":
        case "Linebreak":
          parts.push(" ");
          return;
        case "Parbreak":
          parts.push("\n");
          return;
        case "Escape":
          parts.push(readEscape(textOf(tree, node)));
          return;
        case "Shorthand":
          parts.push(shorthands[textOf(tree, node)] ?? textOf(tree, node));
          return;
      }
    }
    const block = ["Heading", "ListItem", "EnumItem", "TermItem", "ContentBlock"].includes(node.kind);
    const markup = ["Heading", "ListItem", "EnumItem", "TermItem", "Strong", "Emph"].includes(node.kind);
    if (block) parts.push(" ");
    for (const child of node.children) visit(child, !markup);
    if (block) parts.push(node.kind === "Heading" ? "\n" : " ");
  };
  visit(root, inCode);
  return parts.join("");
}

function readEscape(text: string): string {
  const code = /^\\u\{([0-9a-fA-F]+)\}$/.exec(text)?.[1];
  if (code === undefined) return text.slice(1);
  const point = Number.parseInt(code, 16);
  return point <= 0x10ffff ? String.fromCodePoint(point) : "";
}
