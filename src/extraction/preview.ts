import type { Range } from "../domain/diagnostic.ts";
import type { PreviewBlock } from "../domain/preview.ts";
import { childOf, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";
import { readableText } from "./text.ts";
import { expressions, NotStatic, readPair, readValue } from "./values.ts";

/** Statements that display nothing by themselves. */
const statements = ["ModuleImport", "ModuleInclude", "LetBinding", "SetRule", "ShowRule"];
const items = ["ListItem", "EnumItem", "TermItem"];
/** Calls displayed as the title of their target, unless they contain a text. */
const references = ["note-ref", "note-link", "transclude", "embed"];

/** Blocks and characters displayed. */
const maxBlocks = 8;
const maxLength = 400;

/**
 * Beginning of a note, or of the part of it in a range, without markup. Equations keep their source.
 *
 * @param titleOf Title of the target of a reference.
 */
export function previewBlocks(
  tree: SyntaxTree,
  range: Range | undefined,
  titleOf: (id: string, anchor?: string) => string,
): PreviewBlock[] {
  const blocks: PreviewBlock[] = [];
  let paragraph = "";
  let left = maxLength;
  const isFull = () => left <= 0 || blocks.length >= maxBlocks;
  const add = (kind: PreviewBlock["kind"], text: string) => {
    const content = kind === "code"
      ? text.replace(/^\s*\n|\s+$/g, "")
      // Contents of calls are surrounded with spaces.
      : text.replace(/\s+/g, " ").replace(/ ([,.)])(?= |$)/g, "$1").trim();
    if (content === "" || isFull()) return;
    blocks.push({ kind, text: content.length > left ? `${content.slice(0, left).trimEnd()}…` : content });
    left -= content.length;
  };
  const flush = () => {
    add("text", paragraph);
    paragraph = "";
  };
  const read = (node: SyntaxNode) => readableText(tree, node, (item) => replacement(tree, item, titleOf));

  for (const node of contentOf(tree, range)) {
    if (isFull()) break;
    if (statements.includes(node.kind)) continue;
    // The title of a section is displayed with that of its note.
    if (node.kind === "Heading" && node.start === range?.start) continue;
    const isCode = node.kind === "Raw" && textOf(tree, node).includes("\n");
    if (node.kind === "Heading" || items.includes(node.kind) || isCode) {
      flush();
      add(isCode ? "code" : node.kind === "Heading" ? "heading" : "item", read(node));
    } else if (node.kind === "Parbreak") {
      flush();
    } else {
      paragraph += read(node);
    }
  }
  flush();
  return blocks;
}

/** Nodes of a file, of a section, or of the content of a fragment. */
function contentOf(tree: SyntaxTree, range: Range | undefined): SyntaxNode[] {
  if (!range) return tree.root.children;
  const isWithin = ({ start, end }: Range) => range.start <= start && end <= range.end;
  const nodes = tree.root.children.filter(isWithin);
  if (nodes.length > 0) return nodes;
  const find = (node: SyntaxNode): SyntaxNode | undefined => {
    if (isWithin(node)) return node;
    const child = node.children.find(({ start, end }) => start <= range.start && range.end <= end);
    return child && find(child);
  };
  const body = find(tree.root);
  if (!body) return [];
  return (body.kind === "ContentBlock" && childOf(body, "Markup")?.children) || [body];
}

/** Text displayed in place of a call, or `undefined` to read its content. */
function replacement(
  tree: SyntaxTree,
  node: SyntaxNode,
  titleOf: (id: string, anchor?: string) => string,
): string | undefined {
  const callee = node.kind === "FuncCall" ? node.children[0] : undefined;
  if (!callee) return undefined;
  const name = textOf(tree, callee);
  if (name === "note") return "";
  if (name !== "citation" && !references.includes(name)) return undefined;
  const args = childOf(node, "Args");
  const values = args ? expressions(args) : [];
  if (values.some(({ kind }) => kind === "ContentBlock")) return undefined;
  const literal = (value: SyntaxNode | undefined) => {
    const result = value && readValue(tree, value);
    return result && !(result instanceof NotStatic) && result.type === "string" ? result.value : undefined;
  };
  const target = literal(values[0]);
  if (target === undefined) return "…";
  if (name === "citation") return `[${target}]`;
  const anchor = values.map(readPair).find((pair) => pair && textOf(tree, pair.key) === "anchor");
  return titleOf(target, literal(anchor?.value));
}
