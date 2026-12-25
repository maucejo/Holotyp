import type { Range } from "../domain/diagnostic.ts";
import type { NoteParser, Reference } from "../domain/parsed-file.ts";
import { resolveResource } from "../domain/paths.ts";
import { childOf, isTrivia, textOf, type SyntaxNode, type SyntaxParser, type SyntaxTree } from "../parser/syntax.ts";
import { presentationOf } from "./presentation.ts";
import { descendants } from "./selection.ts";
import { expressions, NotStatic, quote, readPair, readValue } from "./values.ts";

interface Edit extends Range {
  text: string;
}

/** How the references to a note that disappears are changed. */
export interface Redirection {
  from: { id: string; path: string };
  to: { id: string; path: string };
  /** What a reference to the whole note leads to. Absent for the whole destination. */
  anchor?: string;
  /** New names of the anchors of the note that have changed. */
  anchors: Map<string, string>;
  /** Number of levels added to the headings of the note. */
  shift: number;
  /** Whether its content is under a heading that it did not have. */
  hasNewHeading: boolean;
}

export function applyEdits(source: string, edits: Edit[]): string {
  let result = "";
  let position = 0;
  for (const { start, end, text } of edits.toSorted((a, b) => a.start - b.start)) {
    result += source.slice(position, start) + text;
    position = end;
  }
  return result + source.slice(position);
}

/** Adds levels to every heading. */
export function shiftHeadings(parser: SyntaxParser, source: string, levels: number): string {
  const headings = descendants(parser.parse(source).root, ({ kind }) => kind === "Heading");
  return applyEdits(source, headings.map(({ start }) => ({ start, end: start, text: "=".repeat(levels) })));
}

/** Changes the names of anchors where they are defined. */
export function renameAnchors(parser: SyntaxParser, source: string, names: Map<string, string>): string {
  const tree = parser.parse(source);
  return applyEdits(source, topLevelCalls(tree, "anchor").flatMap((call): Edit[] => {
    const node = argumentsOf(tree, call).positional[0];
    const value = node && readValue(tree, node);
    const name = value && !(value instanceof NotStatic) && value.type === "string" ? names.get(value.value) : undefined;
    return node && name !== undefined ? [{ start: node.start, end: node.end, text: quote(name) }] : [];
  }));
}

/** Level that a call adds to the headings it includes, or `undefined` if it is computed. */
export function offsetOf(tree: SyntaxTree, call: Range): number | undefined {
  const node = callAt(tree, call);
  const offset = node && argumentsOf(tree, node).named.get("offset");
  if (!offset) return 0;
  const value = readValue(tree, offset);
  return !(value instanceof NotStatic) && value.type === "integer" ? value.value : undefined;
}

/** Range of a call of the top level, with its `#`, if nothing else is on its lines. */
export function aloneAtTopLevel(tree: SyntaxTree, call: Range): Range | undefined {
  const siblings = tree.root.children;
  const index = siblings.findIndex(({ start, end }) => start === call.start && end === call.end);
  if (siblings[index - 1]?.kind !== "Hash") return undefined;
  const start = siblings[index - 1]!.start;
  const end = siblings[index + 1]?.kind === "Semicolon" ? siblings[index + 1]!.end : call.end;
  const before = tree.source.slice(tree.source.lastIndexOf("\n", start - 1) + 1, start);
  const after = /^[^\r\n]*/.exec(tree.source.slice(end))![0];
  return before.trim() === "" && after.trim() === "" ? { start, end } : undefined;
}

/** Changes what refers to a note, in the text and in the declaration of another one or of its destination. */
export function redirect(
  syntaxParser: SyntaxParser,
  parser: NoteParser,
  source: string,
  file: string,
  redirection: Redirection,
): string {
  const { from, to } = redirection;
  const tree = syntaxParser.parse(source);
  const { note, declaration, references, lists } = parser.parse(source);
  const edits = references.flatMap((reference): Edit[] => {
    if (reference.kind === "citation") return [];
    if (reference.kind === "resource") {
      const isFile = resolveResource(file, reference.path) === from.path;
      return isFile ? [{ ...reference.targetRange, text: quote(`/${to.path}`) }] : [];
    }
    return reference.id === from.id ? retarget(tree, reference, redirection) : [];
  });
  // A note cannot be related to itself, nor belong to itself.
  const isDestination = note?.id === to.id;
  const located = (ids: string[], ranges: Range[]) => ids.map((id, index) => ({ id, range: ranges[index]! }));
  const inDeclaration = [
    ...(note?.relations ?? []).map(({ target: id, range }) => ({ id, range })),
    ...located(note?.projects ?? [], declaration?.projectRanges ?? []),
  ];
  edits.push(
    ...replaceItems(tree, inDeclaration, from.id, isDestination ? undefined : to.id),
    ...replaceItems(tree, lists.flatMap(({ project, projectRanges }) => located(project, projectRanges)), from.id, to.id),
  );
  return applyEdits(source, edits);
}

function retarget(
  tree: SyntaxTree,
  reference: Exclude<Reference, { kind: "resource" | "citation" }>,
  { to, anchor: whole, anchors, shift, hasNewHeading }: Redirection,
): Edit[] {
  const { targetRange, anchor: current } = reference;
  const call = callAt(tree, reference.range);
  const named = call ? argumentsOf(tree, call).named : new Map<string, SyntaxNode>();
  const added: string[] = [];
  const edits: Edit[] = [];
  const set = (name: string, text: string) => {
    const node = named.get(name);
    if (node) edits.push({ start: node.start, end: node.end, text });
    else added.push(`, ${name}: ${text}`);
  };
  const anchor = current === undefined ? whole : (anchors.get(current) ?? current);
  if (anchor !== current) set("anchor", quote(anchor!));
  if (reference.kind === "transclude" && !(current === undefined && hasNewHeading)) {
    const offset = offsetOf(tree, reference.range);
    // Typst cannot raise the level of a heading.
    const wanted = offset === undefined ? undefined : Math.max(0, offset - shift);
    if (wanted !== undefined && wanted !== offset) set("offset", String(wanted));
  }
  return [{ ...targetRange, text: quote(to.id) + added.join("") }, ...edits];
}

/** Replaces an identifier in arrays, where it must remain unique, or removes it. */
function replaceItems(
  tree: SyntaxTree,
  items: { id: string; range: Range }[],
  from: string,
  to: string | undefined,
): Edit[] {
  const arrays = descendants(tree.root, ({ kind }) => kind === "Array");
  const arrayOf = ({ start, end }: Range) =>
    arrays.find((array) => array.children.some((child) => child.start === start && child.end === end));
  return [...Map.groupBy(items, ({ range }) => arrayOf(range))].flatMap(([array, members]): Edit[] => {
    if (!members.some(({ id }) => id === from)) return [];
    const isKept = to !== undefined && !members.some(({ id }) => id === to);
    if (!array || isKept) {
      return members.filter(({ id }) => id === from).map(({ range }) => ({ ...range, text: quote(to ?? from) }));
    }
    const others = members.filter(({ id }) => id !== from).map(({ id }) => id);
    return [{ start: array.start, end: array.end, text: arrayLiteral(others) }];
  });
}

/** Adds strings to an array of the declaration, which is created if necessary. */
export function addToDeclaration(
  syntaxParser: SyntaxParser,
  parser: NoteParser,
  source: string,
  name: "tags" | "aliases" | "projects",
  items: string[],
): string {
  if (items.length === 0) return source;
  const tree = syntaxParser.parse(source);
  const node = argumentNode(tree, parser, name);
  return applyEdits(source, [node ? appendItems(node, items) : newArgument(parser, source, name, arrayLiteral(items))]);
}

export function addRelation(
  syntaxParser: SyntaxParser,
  parser: NoteParser,
  source: string,
  type: string,
  target: string,
): string {
  const tree = syntaxParser.parse(source);
  const node = argumentNode(tree, parser, "relations");
  const entry = `${type}: ${arrayLiteral([target])}`;
  if (!node) return applyEdits(source, [newArgument(parser, source, "relations", `(${entry})`)]);
  const pairs = expressions(node);
  const known = pairs.map((child) => readPair(child)).find((pair) => {
    const key = pair && textOf(tree, pair.key);
    return key === type || key === quote(type);
  });
  const last = pairs.at(-1);
  return applyEdits(source, [
    known ? appendItems(known.value, [target])
    : last ? { start: last.end, end: last.end, text: `, ${entry}` }
    : { start: node.start, end: node.end, text: `(${entry})` },
  ]);
}

function appendItems(array: SyntaxNode, items: string[]): Edit {
  const last = expressions(array).at(-1);
  return last
    ? { start: last.end, end: last.end, text: items.map((item) => `, ${quote(item)}`).join("") }
    : { start: array.start, end: array.end, text: arrayLiteral(items) };
}

/** With a single item, only the comma makes an array. */
function arrayLiteral(items: string[]): string {
  return `(${items.map(quote).join(", ")}${items.length === 1 ? "," : ""})`;
}

function argumentNode(tree: SyntaxTree, parser: NoteParser, name: string): SyntaxNode | undefined {
  const value = parser.parse(tree.source).declaration?.args.find((arg) => arg.name === name)?.value;
  return value && descendants(tree.root, ({ start, end }) => start === value.start && end === value.end)[0];
}

const order = [
  "schema-version", "id", "title", "author", "type", "status", "created", "modified",
  "tags", "aliases", "description", "projects", "relations", "extra",
];

function newArgument(parser: NoteParser, source: string, name: string, value: string): Edit {
  const args = parser.parse(source).declaration!.args;
  // The properties that every note has come before.
  const previous = order.slice(0, order.indexOf(name)).flatMap((other) => args.find((arg) => arg.name === other) ?? []).at(-1)!;
  const { start, end } = previous.range;
  const indent = /\n[^\S\n]*$/.exec(source.slice(0, start))?.[0] ?? " ";
  return { start: end, end, text: `,${indent}${name}: ${value}` };
}

/** Bibliography of a document. `files` is absent if they are not literals. */
export interface Bibliography {
  /** The call, with its `#`. */
  range: Range;
  /** First argument. */
  files?: string[];
  argument?: Range;
}

export function bibliographyOf(tree: SyntaxTree): Bibliography | undefined {
  const [call] = topLevelCalls(tree, "bibliography");
  if (!call) return undefined;
  const siblings = tree.root.children;
  const next = siblings[siblings.indexOf(call) + 1];
  const range = {
    start: siblings[siblings.indexOf(call) - 1]?.start ?? call.start,
    end: next?.kind === "Semicolon" ? next.end : call.end,
  };
  const node = argumentsOf(tree, call).positional[0];
  const value = node && readValue(tree, node);
  if (!node || !value || value instanceof NotStatic) return { range };
  const items = value.type === "array" ? value.items : [value];
  const files = items.flatMap((item) => (item.type === "string" ? [item.value] : []));
  return files.length === items.length ? { range, files, argument: { start: node.start, end: node.end } } : { range };
}

/** Edit that adds files to a bibliography. */
export function addFiles({ files = [], argument }: Bibliography, added: string[]): Edit[] {
  return argument ? [{ ...argument, text: arrayLiteral([...files, ...added]) }] : [];
}

/** Adds paragraphs at the end of a document, before its appendices and its final bibliography. */
export function appendContent(tree: SyntaxTree, content: string): string {
  const { source, root } = tree;
  const siblings = root.children;
  const appendix = siblings.findIndex((node) => presentationOf(tree, node) === "appendix");
  const bibliography = bibliographyOf(tree)?.range;
  const isLast = bibliography && siblings.every((node) => node.start < bibliography.end || isTrivia(node));
  const place = appendix >= 0 ? siblings[appendix - 1]!.start : isLast ? bibliography.start : source.length;
  const after = source.slice(place).trim();
  return `${source.slice(0, place).trimEnd()}\n\n${content}\n${after === "" ? "" : `\n${after}\n`}`;
}

/** Title of a note, written as the text of a heading. */
export function headingText(tree: SyntaxTree, parser: NoteParser): string {
  const { declaration, note } = parser.parse(tree.source);
  const range = declaration?.args.find(({ name }) => name === "title")?.value;
  const literal = range ? textOf(tree, range) : "";
  // Content is already markup.
  if (literal.startsWith("[")) return literal.slice(1, -1).replace(/\s+/g, " ").trim();
  return (note?.title ?? "").replace(/\s+/g, " ").trim().replace(/[\\*_`$#@<>[\]~]|\/(?=[/*])/g, "\\$&");
}

/** Style rules of the top level, which apply to everything that follows them. */
export function hasStyleRules(tree: SyntaxTree): boolean {
  return tree.root.children.some(({ kind }) => kind === "SetRule" || kind === "ShowRule");
}

export function labelsOf(tree: SyntaxTree): string[] {
  return descendants(tree.root, ({ kind }) => kind === "Label").map((node) => textOf(tree, node));
}

function topLevelCalls(tree: SyntaxTree, name: string): SyntaxNode[] {
  return tree.root.children.filter((node) => node.kind === "FuncCall" && textOf(tree, node.children[0]!) === name);
}

function callAt(tree: SyntaxTree, { start, end }: Range): SyntaxNode | undefined {
  return descendants(
    tree.root,
    (node) => ["FuncCall", "MathCall"].includes(node.kind) && node.start === start && node.end === end,
  )[0];
}

function argumentsOf(tree: SyntaxTree, call: SyntaxNode) {
  const positional: SyntaxNode[] = [];
  const named = new Map<string, SyntaxNode>();
  const args = childOf(call, "Args", "MathArgs");
  for (const node of args ? expressions(args) : []) {
    const pair = readPair(node);
    if (pair) named.set(textOf(tree, pair.key), pair.value);
    else positional.push(node);
  }
  return { positional, named };
}
