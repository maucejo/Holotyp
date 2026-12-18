import type { Range } from "../domain/diagnostic.ts";
import { isDate } from "../domain/environment.ts";
import type { Priority, Task } from "../domain/parsed-file.ts";
import { isTrivia, textOf, type SyntaxNode, type SyntaxParser, type SyntaxTree } from "../parser/syntax.ts";
import { plainText } from "./text.ts";
import { expressions, NotStatic, readValue } from "./values.ts";

/** Functions that give details about the task that contains them. */
export const detailNames = ["due", "priority", "done"] as const;
export type DetailName = (typeof detailNames)[number];

interface Detail {
  name: DetailName;
  call: SyntaxNode;
  /** Absent if it is not a valid literal. `normal` is the default priority. */
  value?: string;
}

/** A list item that starts with `[ ]` or `[x]`, with the nodes that describe it. */
export interface TaskItem {
  /** The whole item, with the lists it contains. */
  item: SyntaxNode;
  task: Task;
  details: Detail[];
  /** Nodes of the item, without the lists and paragraphs that follow its text. */
  nodes: SyntaxNode[];
}

const blocks = ["ListItem", "EnumItem", "TermItem", "Parbreak"];
const isValid: Record<DetailName, (value: string) => boolean> = {
  due: isDate,
  done: isDate,
  priority: (value) => ["high", "normal", "low"].includes(value),
};

/** Tasks of a document, in order. A task can contain others. */
export function findTasks(tree: SyntaxTree): TaskItem[] {
  const result: TaskItem[] = [];
  const visit = (node: SyntaxNode): void => {
    const task = node.kind === "ListItem" ? readTask(tree, node) : undefined;
    if (task) result.push(task);
    node.children.forEach(visit);
  };
  visit(tree.root);
  return result;
}

function readTask(tree: SyntaxTree, item: SyntaxNode): TaskItem | undefined {
  const body = item.children.find(({ kind }) => kind === "Markup");
  const [open, mark, close, next] = body?.children ?? [];
  if (!body || !open || !mark || !close) return undefined;
  const state = tree.source.slice(open.start, close.end);
  if ((state !== "[ ]" && state !== "[x]") || (next && !isTrivia(next))) return undefined;

  const end = body.children.findIndex(({ kind }) => blocks.includes(kind));
  const nodes = body.children.slice(0, end < 0 ? undefined : end);
  while (nodes.length > 3 && isTrivia(nodes.at(-1)!)) nodes.pop();

  const details: Detail[] = [];
  const text: SyntaxNode[] = [];
  for (const node of nodes.slice(3)) {
    const name = callName(tree, node);
    if (isDetail(name)) {
      const value = firstString(tree, node);
      details.push({ name, call: node, ...(value !== undefined && isValid[name](value) && { value }) });
    } else {
      text.push(node);
    }
  }
  const value = (name: DetailName) => details.find((detail) => detail.name === name)?.value;
  const done = state === "[x]";
  const [due, priority, completed] = [value("due"), value("priority"), value("done")];
  return {
    item,
    details,
    nodes,
    task: {
      text: plainText(tree, { ...body, children: text }, (node) =>
        ["note-ref", "citation"].includes(callName(tree, node) ?? "") &&
        firstString(tree, node) !== undefined,
      ),
      done,
      ...(due !== undefined && { due }),
      ...(priority !== undefined && priority !== "normal" && { priority: priority as Priority }),
      ...(done && completed !== undefined && { completed }),
      range: { start: open.start, end: nodes.at(-1)!.end },
    },
  };
}

function callName(tree: SyntaxTree, node: SyntaxNode): string | undefined {
  const callee = node.kind === "FuncCall" ? node.children[0] : undefined;
  return callee?.kind === "Ident" ? textOf(tree, callee) : undefined;
}

function isDetail(name: string | undefined): name is DetailName {
  return (detailNames as readonly (string | undefined)[]).includes(name);
}

function firstString(tree: SyntaxTree, call: SyntaxNode): string | undefined {
  const args = call.children.find(({ kind }) => kind === "Args");
  const [first] = args ? expressions(args) : [];
  const value = first && readValue(tree, first);
  return value && !(value instanceof NotStatic) && value.type === "string" ? value.value : undefined;
}

export interface TaskEdit extends Range {
  text: string;
}

/**
 * Edits that check or uncheck a task.
 *
 * @param find Chooses the task.
 * @param today Date added to a task that is checked, unless `undefined`.
 */
export function toggleTask(
  parser: SyntaxParser,
  source: string,
  find: (tasks: TaskItem[]) => TaskItem | undefined,
  today: string | undefined,
): TaskEdit[] | undefined {
  const found = find(findTasks(parser.parse(source)));
  if (!found) return undefined;
  const { task, details, nodes } = found;
  const { start, end } = task.range;
  const edits: TaskEdit[] = [{ start: start + 1, end: start + 2, text: task.done ? " " : "x" }];
  const call = details.find(({ name }) => name === "done")?.call;
  if (call && (task.done || today === undefined)) {
    // With the `#` and the space that precede it.
    const before = nodes[nodes.indexOf(call) - 2];
    edits.push({ start: before?.kind === "Space" ? before.start : call.start - 1, end: call.end, text: "" });
  } else if (call) {
    edits.push({ start: call.start, end: call.end, text: `done("${today}")` });
  } else if (!task.done && today !== undefined) {
    edits.push({ start: end, end, text: ` #done("${today}")` });
  }
  return edits;
}
