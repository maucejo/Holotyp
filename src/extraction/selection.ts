import type { Range } from "../domain/diagnostic.ts";
import type { ParsedFile } from "../domain/parsed-file.ts";
import { resolveResource } from "../domain/paths.ts";
import { childOf, isTrivia, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";
import { bodyStart } from "./insertion.ts";
import { levelOf } from "./presentation.ts";
import { plainText } from "./text.ts";
import { expressions, quote, readValue, NotStatic } from "./values.ts";

/** Content that can be moved from a note to a new one. */
export interface MovableContent {
  /** Part of the source to replace. The heading of a single section, and its anchor, are left in place. */
  range: Range;
  /** Title of this heading, or of the first one of the content. */
  title?: string;
  /** Content of the new note: headings start at the first level, and paths from the root of the base. */
  body: string;
  /** Difference between the levels of the headings in the source and in the new note. */
  offset: number;
  /** Whether the content is within a line of text, where only a reference can replace it. */
  isInline: boolean;
  /** Names that the content uses and the rest of the note defines, and the opposite. */
  missing: string[];
  needed: string[];
  /** Labels referred to from the other side. */
  labels: string[];
  /** Anchors that the note loses. */
  anchors: string[];
}

interface Edit extends Range {
  text: string;
}

/**
 * Reads the content of a selection.
 *
 * @param file Path of the note, from which relative paths are resolved.
 * @param keepsHeading Moves the heading of a single section too, as when the whole note is moved.
 * @throws If the selection cannot be moved, with a message for the user.
 */
export function readSelection(
  tree: SyntaxTree,
  parsed: ParsedFile,
  file: string,
  selection: Range,
  keepsHeading = false,
): MovableContent {
  const { source, root } = tree;
  const selected = source.slice(selection.start, selection.end);
  let start = selection.start + /^\s*/.exec(selected)![0].length;
  let end = selection.end - /\s*$/.exec(selected)![0].length;
  if (start >= end) throw new Error("Select the text to move to a new note.");
  if (!parsed.declaration || start < Math.max(bodyStart(tree), parsed.declaration.range.end)) {
    throw new Error("The selection must be in the text of a note, after its declaration.");
  }

  const overlaps = (node: SyntaxNode) => node.start < end && start < node.end;
  const first = root.children.findIndex(overlaps);
  // `#` is a node of its own, before the call.
  if (root.children[first]!.start === start && root.children[first - 1]?.kind === "Hash") {
    start = root.children[first - 1]!.start;
  }
  start = anchorBefore(tree, start) ?? start;
  end = withoutLastAnchor(tree, start, end);
  if (start >= end) throw new Error("Select the text to move to a new note.");
  const nodes = root.children.filter(overlaps);
  const isCut = nodes.some((node) => node.kind !== "Text" && (node.start < start || end < node.end));
  if (isCut || nodes.at(-1)!.kind === "Hash") {
    throw new Error("The selection cuts an element, such as a list item or a formula. Select whole elements.");
  }

  const lead = keepsHeading ? undefined : leadingHeading(tree, nodes);
  if (lead) start = lead.contentStart;
  const content = nodes.filter((node) => node.end > start);
  const isWithin = (range: Range) => start <= range.start && range.end <= end;

  const headings = content.flatMap((node) => descendants(node, (item) => item.kind === "Heading"));
  const offset = headings.length > 0 ? Math.min(...headings.map(levelOf)) - 1 : 0;
  const edits: Edit[] = headings.map((heading) => {
    const marker = childOf(heading, "HeadingMarker")!;
    return { start: marker.start, end: marker.start + offset, text: "" };
  });
  const others = root.children.filter((node) => !isWithin(node));
  for (const reference of parsed.references) {
    if (reference.kind === "resource") edits.push(...fromRoot(file, reference.path, reference.targetRange));
  }
  const imports = root.children.filter(({ kind }) => kind === "ModuleImport" || kind === "ModuleInclude");
  for (const node of imports) {
    const path = childOf(node, "Str");
    const value = path && readValue(tree, path);
    if (path && value && !(value instanceof NotStatic) && value.type === "string") {
      edits.push(...fromRoot(file, value.value, path));
    }
  }
  const render = (range: Range) => apply(source, range, edits);

  const used = namesUsed(tree, content);
  const usedElsewhere = namesUsed(tree, others);
  const definitions = (items: SyntaxNode[]) => items.filter(({ kind }) => kind === "LetBinding").flatMap((node) => boundNames(tree, node));
  const isPackage = (node: SyntaxNode) => /^"\/?(?:\.\.\/)*pkm\.typ"$/.test(textOf(tree, childOf(node, "Str") ?? node));
  const neededImports = others.filter(
    (node) =>
      node.kind === "ModuleImport" && !isPackage(node) &&
      // What a file exports is unknown: it may be used.
      (childOf(node, "Star") !== undefined || importedNames(tree, node).some((name) => used.has(name))),
  );

  const labelsIn = (items: SyntaxNode[], kind: "Label" | "RefMarker") =>
    items.flatMap((node) => descendants(node, (item) => item.kind === kind)).map((node) =>
      kind === "Label" ? textOf(tree, node).slice(1, -1) : textOf(tree, node).slice(1));
  const [inside, outside] = [new Set(labelsIn(content, "Label")), new Set(labelsIn(others, "Label"))];
  const references = labelsIn(content, "RefMarker");
  const labels = [
    ...references.filter((label) => outside.has(label)),
    ...labelsIn(others, "RefMarker").filter((label) => inside.has(label)),
  ];

  // A native reference without a label is a citation.
  const cites =
    parsed.references.some((item) => item.kind === "citation" && isWithin(item.range)) ||
    references.some((label) => !inside.has(label) && !outside.has(label));
  const bibliographies = (items: SyntaxNode[]) =>
    items.filter((node) => node.kind === "FuncCall" && textOf(tree, node.children[0]!) === "bibliography");
  const bibliography = cites && bibliographies(content).length === 0 ? bibliographies(others)[0] : undefined;

  const [heading] = headings;
  const title = lead?.title ?? (heading && plainText(tree, childOf(heading, "Markup") ?? heading));
  const lineStart = source.lastIndexOf("\n", start - 1) + 1;
  return {
    range: { start, end },
    ...(title && { title }),
    body: [
      ...(neededImports.length > 0 ? [neededImports.map((node) => `#${render(node)}`).join("\n")] : []),
      render({ start, end }),
      ...(bibliography ? [`#${render(bibliography)}`] : []),
    ].join("\n\n"),
    offset,
    isInline: source.slice(lineStart, start).trim() !== "" || /^[^\S\r\n]*[^\s]/.test(source.slice(end)),
    missing: unique(definitions(others).filter((name) => used.has(name))),
    needed: unique([
      ...definitions(content),
      ...content.filter(({ kind }) => kind === "ModuleImport").flatMap((node) => importedNames(tree, node)),
    ].filter((name) => usedElsewhere.has(name))),
    labels: unique(labels),
    anchors: [...parsed.sections, ...parsed.fragments].flatMap(({ anchor, range }) =>
      anchor !== undefined && isWithin(range) ? [anchor] : []),
  };
}

const unique = (items: string[]) => [...new Set(items)];

/** Start of a `#anchor("name")` just before a heading, which would be meaningless without it. */
function anchorBefore(tree: SyntaxTree, start: number): number | undefined {
  const siblings = tree.root.children;
  const index = siblings.findIndex((node) => node.start === start);
  if (siblings[index]?.kind !== "Heading") return undefined;
  const call = siblings.slice(0, index).findLastIndex((node) => !isTrivia(node) && node.kind !== "Semicolon");
  return isAnchor(tree, siblings[call]) ? siblings[call - 1]!.start : undefined;
}

/** End of a selection, without the anchor of the section that follows it. */
function withoutLastAnchor(tree: SyntaxTree, start: number, end: number): number {
  const nodes = tree.root.children.filter((node) => start <= node.start && node.end <= end);
  const last = nodes.findLastIndex((node) => !isTrivia(node) && node.kind !== "Semicolon");
  if (!isAnchor(tree, nodes[last])) return end;
  const previous = nodes.slice(0, last - 1).findLast((node) => !isTrivia(node));
  return previous?.end ?? start;
}

function isAnchor(tree: SyntaxTree, node: SyntaxNode | undefined): boolean {
  if (node?.kind !== "FuncCall" || textOf(tree, node.children[0]!) !== "anchor") return false;
  const args = childOf(node, "Args");
  return args !== undefined && expressions(args).length === 1;
}

/** Heading of a selection made of a single section, if it has some content. */
function leadingHeading(tree: SyntaxTree, nodes: SyntaxNode[]): { title: string; contentStart: number } | undefined {
  const meaningful = nodes.filter((node) => !isTrivia(node) && node.kind !== "Semicolon");
  const index = isAnchor(tree, meaningful[1]) ? 2 : 0;
  const heading = meaningful[index];
  const next = meaningful[index + 1];
  if (heading?.kind !== "Heading" || !next) return undefined;
  const isSection = meaningful
    .slice(index + 1)
    .every((node) => node.kind !== "Heading" || levelOf(node) > levelOf(heading));
  if (!isSection) return undefined;
  return { title: plainText(tree, childOf(heading, "Markup") ?? heading), contentStart: next.start };
}

export function descendants(node: SyntaxNode, matches: (node: SyntaxNode) => boolean): SyntaxNode[] {
  return [...(matches(node) ? [node] : []), ...node.children.flatMap((child) => descendants(child, matches))];
}

/** Identifiers read by some nodes, without the names of arguments and of fields. */
function namesUsed(tree: SyntaxTree, nodes: SyntaxNode[]): Set<string> {
  const names = new Set<string>();
  const visit = (node: SyntaxNode): void => {
    if (node.kind === "Ident" || node.kind === "MathIdent") names.add(textOf(tree, node));
    // The definition of a name does not use it.
    const [first] = expressions(node);
    const skipped = node.kind === "LetBinding"
      ? expressions(node).find(({ kind }) => kind === "Ident" || kind === "Destructuring")
      : node.kind === "Named" ? first : undefined;
    const children = ["FieldAccess", "MathFieldAccess"].includes(node.kind) ? [first] : node.children;
    for (const child of children) if (child && child !== skipped) visit(child);
  };
  for (const node of nodes) if (node.kind !== "ModuleImport") visit(node);
  return names;
}

/** Names defined by a `#let`. */
export function boundNames(tree: SyntaxTree, binding: SyntaxNode): string[] {
  const pattern = expressions(binding).find(({ kind }) => kind !== "Let");
  if (!pattern) return [];
  const name = pattern.kind === "Closure" ? pattern.children[0] : pattern;
  return name ? descendants(name, ({ kind }) => kind === "Ident").map((node) => textOf(tree, node)) : [];
}

function importedNames(tree: SyntaxTree, node: SyntaxNode): string[] {
  const names = descendants(node, ({ kind }) => kind === "Ident").map((item) => textOf(tree, item));
  // `import "@preview/cetz:0.3.0"` and `import "file.typ"` define `cetz` and `file`.
  const path = childOf(node, "Str");
  const module = path && /([^/"]+?)(?::[^/"]*|\.typ)?"$/.exec(textOf(tree, path))?.[1];
  return module ? [...names, module] : names;
}

/** Edit that makes a path of the base start from its root. */
function fromRoot(file: string, path: string, { start, end }: Range): Edit[] {
  if (path.startsWith("/") || path.startsWith("@")) return [];
  const resolved = resolveResource(file, path);
  return resolved === undefined ? [] : [{ start, end, text: quote(`/${resolved}`) }];
}

/** Text of a range, with the edits that it contains. */
function apply(source: string, { start, end }: Range, edits: Edit[]): string {
  let text = "";
  let position = start;
  for (const edit of edits.filter((item) => start <= item.start && item.end <= end).sort((a, b) => a.start - b.start)) {
    text += source.slice(position, edit.start) + edit.text;
    position = edit.end;
  }
  return text + source.slice(position, end);
}
