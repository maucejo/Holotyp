import type { Range } from "../domain/diagnostic.ts";
import { childOf, textOf, type SyntaxNode, type SyntaxParser } from "../parser/syntax.ts";
import { expressions, NotStatic, readPair, readValue } from "./values.ts";

/** A string argument that is being typed. */
export interface StringArgument {
  /** Name of the function called. */
  call: string;
  /** Name of the argument, or `undefined` for the first positional one. */
  name?: string;
  /** Whether the string is in a dictionary, as for `relations`. */
  nested?: boolean;
  /** Value of the first positional argument, when it is another one. */
  target?: string;
  /** Text between the opening quote and the cursor. */
  typed: string;
  /** Content of the string, which a completion replaces. */
  range: Range;
}

/** Finds the argument that contains the cursor. The source may be incomplete or invalid. */
export function stringArgumentAt(
  parser: SyntaxParser,
  source: string,
  offset: number,
): StringArgument | undefined {
  // Closing the string at the cursor gives a tree where it ends the last node of each level,
  // whatever follows and even if the string is not closed yet.
  const tree = parser.parse(`${source.slice(0, offset)}"`);
  const path: SyntaxNode[] = [];
  let node: SyntaxNode | undefined = tree.root;
  while (node) {
    path.push(node);
    node = node.children.findLast(({ start, end }) => start < end && end === offset + 1);
  }
  const string = path.at(-1)!;
  if (string.kind !== "Str") return undefined;

  const index = path.findLastIndex(({ kind }) => kind === "FuncCall" || kind === "MathCall");
  const [call, args, ...inside] = path.slice(index);
  const callee = call?.children[0];
  if (index < 0 || !callee || !args || !["Args", "MathArgs"].includes(args.kind)) return undefined;
  if (callee.kind !== "Ident" && callee.kind !== "MathIdent") return undefined;

  const start = string.start + 1;
  const result: StringArgument = {
    call: textOf(tree, callee),
    typed: source.slice(start, offset),
    range: { start, end: offset + (/^[^"\s]*(?=")/.exec(source.slice(offset))?.[0].length ?? 0) },
  };
  const first = expressions(args).find((item) => !readPair(item) && item.kind !== "Error");
  if (inside[0] === string) return first === string ? result : undefined;

  // `name: "..."` or, for lists, `name: ("..", "..")`
  const named = inside[0];
  const list = inside.length === 3 && ["Array", "Parenthesized"].includes(inside[1]!.kind);
  // `name: (key: ("..", ".."))`
  const nested = inside.length >= 4 && inside.some(({ kind }, index) => index > 0 && ["Named", "Keyed"].includes(kind));
  const key = named?.kind === "Named" ? childOf(named, "Ident") : undefined;
  if (!key || (inside.length !== 2 && !list && !nested)) return undefined;
  const target = first && readValue(tree, first);
  return {
    ...result,
    name: textOf(tree, key),
    ...(nested && { nested }),
    ...(target && !(target instanceof NotStatic) && target.type === "string" && {
      target: target.value,
    }),
  };
}
