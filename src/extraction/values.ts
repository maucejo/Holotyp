import type { Range } from "../domain/diagnostic.ts";
import type { Value } from "../domain/parsed-file.ts";
import { childOf, isTrivia, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";

/** Static value, as defined in § 3.2 of the document format specification. */
export type StaticValue = Range & {
  /** Whether the value is written in parentheses that do not make it an array. */
  parenthesized?: boolean;
} & (
    | { type: "string"; value: string }
    | { type: "integer"; value: number }
    | { type: "float"; value: number }
    | { type: "boolean"; value: boolean }
    | { type: "none" }
    | { type: "date"; value: string; valid: boolean }
    | { type: "array"; items: StaticValue[] }
    | { type: "dictionary"; entries: [string, StaticValue][] }
  );

/** The expression that prevents a value from being read statically. */
export class NotStatic {
  readonly node: SyntaxNode;
  constructor(node: SyntaxNode) {
    this.node = node;
  }
}

/** Reads a literal without evaluating anything. */
export function readValue(tree: SyntaxTree, node: SyntaxNode): StaticValue | NotStatic {
  const range = { start: node.start, end: node.end };
  switch (node.kind) {
    case "Str":
      return { ...range, type: "string", value: unescape(textOf(tree, node)) };
    case "Int":
      return { ...range, type: "integer", value: Number(textOf(tree, node)) };
    case "Float":
      return { ...range, type: "float", value: Number(textOf(tree, node)) };
    case "Bool":
      return { ...range, type: "boolean", value: textOf(tree, node) === "true" };
    case "None":
      return { ...range, type: "none" };
    case "Unary": {
      const operand = expressions(node).at(-1);
      if (!childOf(node, "Minus") || !operand || !["Int", "Float"].includes(operand.kind)) break;
      const value = readValue(tree, operand);
      if (value instanceof NotStatic || (value.type !== "integer" && value.type !== "float")) break;
      return { ...range, type: value.type, value: -value.value };
    }
    case "Parenthesized": {
      const inner = expressions(node)[0];
      if (!inner) break;
      const value = readValue(tree, inner);
      return value instanceof NotStatic ? value : { ...value, ...range, parenthesized: true };
    }
    case "Array": {
      const items: StaticValue[] = [];
      for (const child of expressions(node)) {
        const item = readValue(tree, child);
        if (item instanceof NotStatic) return item;
        items.push(item);
      }
      return { ...range, type: "array", items };
    }
    case "Dict": {
      const entries: [string, StaticValue][] = [];
      for (const child of expressions(node)) {
        const entry = readPair(child);
        if (!entry) return new NotStatic(child);
        const value = readValue(tree, entry.value);
        if (value instanceof NotStatic) return value;
        const key = textOf(tree, entry.key);
        entries.push([entry.key.kind === "Str" ? unescape(key) : key, value]);
      }
      return { ...range, type: "dictionary", entries };
    }
    case "FuncCall":
      return readDate(tree, node) ?? new NotStatic(node);
  }
  return new NotStatic(node);
}

/** Key and value of a `Named` or `Keyed` node. */
export function readPair(node: SyntaxNode): { key: SyntaxNode; value: SyntaxNode } | undefined {
  if (node.kind !== "Named" && node.kind !== "Keyed") return undefined;
  const [key, value] = expressions(node);
  if (!key || !value || (key.kind !== "Ident" && key.kind !== "Str")) return undefined;
  return { key, value };
}

export function toPlain(value: StaticValue): Value {
  switch (value.type) {
    case "none":
      return null;
    case "array":
      return value.items.map(toPlain);
    case "dictionary":
      return Object.fromEntries(value.entries.map(([key, item]) => [key, toPlain(item)]));
    default:
      return value.value;
  }
}

/** Writes a string literal. */
export function quote(text: string): string {
  const escaped = text
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\r")
    .replaceAll("\t", "\\t");
  return `"${escaped}"`;
}

const punctuation = new Set([
  "LeftParen", "RightParen", "Comma", "Colon", "Minus", "Plus", "Semicolon",
]);

/** Children of a node, without punctuation, whitespace and comments. */
export function expressions(node: SyntaxNode): SyntaxNode[] {
  return node.children.filter((child) => !isTrivia(child) && !punctuation.has(child.kind));
}

function readDate(tree: SyntaxTree, node: SyntaxNode): StaticValue | undefined {
  const callee = childOf(node, "Ident");
  const args = childOf(node, "Args");
  if (!callee || !args || textOf(tree, callee) !== "datetime") return undefined;
  const parts = new Map<string, number>();
  for (const child of expressions(args)) {
    const pair = readPair(child);
    if (pair?.value.kind !== "Int") return undefined;
    parts.set(textOf(tree, pair.key), Number(textOf(tree, pair.value)));
  }
  const [year, month, day] = [parts.get("year"), parts.get("month"), parts.get("day")];
  if (parts.size !== 3 || year === undefined || month === undefined || day === undefined) {
    return undefined;
  }
  const pad = (value: number, length: number) => String(value).padStart(length, "0");
  return {
    start: node.start,
    end: node.end,
    type: "date",
    value: `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`,
    valid: year <= 9999 && month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month),
  };
}

function daysIn(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function unescape(literal: string): string {
  return literal.slice(1, -1).replace(/\\(?:u\{([0-9a-fA-F]+)\}|(.))/gs, (match, code, char) => {
    if (code !== undefined) {
      const point = Number.parseInt(code, 16);
      return point <= 0x10ffff ? String.fromCodePoint(point) : match;
    }
    const simple: Record<string, string> = { "\\": "\\", '"': '"', n: "\n", r: "\r", t: "\t" };
    return simple[char] ?? match;
  });
}
