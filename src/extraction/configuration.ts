import { childOf, textOf, type SyntaxNode, type SyntaxParser, type SyntaxTree } from "../parser/syntax.ts";
import { expressions, readPair } from "./values.ts";

interface Configuration {
  names: SyntaxNode;
  args: SyntaxNode;
}

/**
 * Adds to a `pkm.typ` file the names and the arguments of `setup` that only the reference
 * file has. Everything else is kept, including the values chosen by the user.
 *
 * @returns `undefined` if the file does not have the expected structure.
 */
export function completeConfiguration(
  parser: SyntaxParser,
  source: string,
  reference: string,
): { source: string; added: string[] } | undefined {
  const current = parser.parse(source);
  const expected = parser.parse(reference);
  const from = findConfiguration(expected);
  const to = findConfiguration(current);
  if (current.errors.length > 0 || !from || !to) return undefined;

  const added: string[] = [];
  let result = source;
  // The arguments come after the names: editing them first keeps the other offsets valid.
  for (const key of ["args", "names"] as const) {
    const known = new Set(items(current, to[key]).map(({ name }) => name));
    const missing = items(expected, from[key]).filter(({ name }) => !known.has(name));
    if (missing.length === 0) continue;
    const list = to[key];
    const close = childOf(list, "RightParen")!;
    const last = expressions(list).at(-1);
    const hasComma = list.children.findLast(({ kind }) => kind === "Comma");
    const separator = last && !(hasComma && hasComma.start >= last.end) ? "," : "";
    const lines = missing.map(({ text }) => `  ${text},\n`).join("");
    // Keeps comments that follow the last item.
    const before = source.slice(0, last?.end ?? close.start);
    const between = source.slice(last?.end ?? close.start, close.start).trimEnd();
    result = `${before}${separator}${between}\n${lines}${result.slice(close.start)}`;
    added.unshift(...missing.map(({ name }) => name));
  }
  return { source: result, added };
}

/** Names that a `pkm.typ` file takes from `setup`, if it has the expected structure. */
export function definedNames(parser: SyntaxParser, source: string): string[] | undefined {
  const tree = parser.parse(source);
  const configuration = findConfiguration(tree);
  return configuration && items(tree, configuration.names).map(({ name }) => name);
}

/** Finds `let (..) = setup(..)`. */
function findConfiguration(tree: SyntaxTree): Configuration | undefined {
  for (const node of tree.root.children) {
    if (node.kind !== "LetBinding") continue;
    const names = childOf(node, "Destructuring");
    const call = childOf(node, "FuncCall");
    const callee = call?.children[0];
    const args = call && childOf(call, "Args");
    if (!names || !callee || !args || !childOf(args, "RightParen")) continue;
    if (textOf(tree, callee) === "setup") return { names, args };
  }
  return undefined;
}

/** Names of a list, with the source of each item and the comments that precede it. */
function items(tree: SyntaxTree, list: SyntaxNode): { name: string; text: string }[] {
  return expressions(list).map((node) => {
    const name = textOf(tree, readPair(node)?.key ?? node);
    let first = list.children.indexOf(node);
    while (["Space", "LineComment"].includes(list.children[first - 1]?.kind ?? "")) first--;
    const start = list.children[first]!.start;
    return { name, text: tree.source.slice(start, node.end).trim() };
  });
}
