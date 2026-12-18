import {
  diagnostic,
  type Diagnostic,
  type DiagnosticCode,
  type Range,
} from "../domain/diagnostic.ts";
import { isDocumentType, isUuid, schemaVersion, statuses } from "../domain/identifiers.ts";
import type { Declaration, NoteMetadata } from "../domain/parsed-file.ts";
import { childOf, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";
import { expressions, NotStatic, readPair, readValue, toPlain, type StaticValue } from "./values.ts";

const required = ["schema-version", "id", "title", "type", "status", "created"];
const optional = ["modified", "tags", "aliases", "description", "projects", "extra"];

export interface DeclarationResult {
  declaration: Declaration;
  note?: NoteMetadata;
  /** Declared type, even if the note cannot be indexed. */
  type?: string;
  diagnostics: Diagnostic[];
}

/** Reads and checks the arguments of a `note(...)` call. */
export function readDeclaration(tree: SyntaxTree, call: SyntaxNode): DeclarationResult {
  const diagnostics: Diagnostic[] = [];
  const report = (code: DiagnosticCode, message: string, range: Range) => {
    diagnostics.push(diagnostic(code, message, range));
  };
  const { start, end } = call;
  const args = childOf(call, "Args");
  const open = args && childOf(args, "LeftParen");
  const close = args && childOf(args, "RightParen");
  const declaration: Declaration = {
    range: { start, end },
    body: { start: open?.end ?? end, end: close?.start ?? end },
    args: [],
  };

  const declared = new Set<string>();
  const values = new Map<string, StaticValue>();
  for (const node of args ? expressions(args) : []) {
    if (node.kind === "Error") continue;
    const pair = readPair(node);
    if (!pair) {
      report("PKM104", "Arguments of `note` must be named and static.", node);
      continue;
    }
    const name = textOf(tree, pair.key);
    if (declared.has(name)) continue;
    declared.add(name);
    declaration.args.push({
      name,
      range: { start: node.start, end: node.end },
      value: { start: pair.value.start, end: pair.value.end },
    });
    const value = readValue(tree, pair.value);
    if (value instanceof NotStatic) {
      report("PKM104", `\`${name}\` must be a literal value.`, value.node);
    } else {
      values.set(name, value);
    }
  }

  const callee = { start, end: start + "note".length };
  for (const name of required) {
    if (!declared.has(name)) report("PKM201", `Missing required property \`${name}\`.`, callee);
  }

  /** Value of a property if it has the expected type. */
  const typed = <T extends StaticValue["type"]>(name: string, type: T, label: string) => {
    const value = values.get(name);
    if (!value) return undefined;
    if (value.type === type) return value as Extract<StaticValue, { type: T }>;
    const hint =
      type === "array" && value.parenthesized
        ? " An array with a single item requires a trailing comma: `(\"a\",)`."
        : "";
    report("PKM105", `\`${name}\` must be ${label}.${hint}`, value);
    return undefined;
  };

  const string = (name: string, check?: (value: string) => boolean, expected?: string) => {
    const value = typed(name, "string", "a string");
    if (!value) return undefined;
    if (check && !check(value.value)) {
      report("PKM106", `\`${name}\` must be ${expected}.`, value);
      return undefined;
    }
    return value.value;
  };

  const strings = (name: string, check: (value: string) => boolean, expected: string) => {
    const result: string[] = [];
    for (const item of typed(name, "array", "an array of strings")?.items ?? []) {
      if (item.type !== "string") {
        report("PKM105", `Items of \`${name}\` must be strings.`, item);
      } else if (!check(item.value)) {
        report("PKM106", `Items of \`${name}\` must be ${expected}.`, item);
      } else {
        result.push(item.value);
      }
    }
    return result;
  };

  const date = (name: string) => {
    const value = typed(name, "date", "a date: `datetime(year: .., month: .., day: ..)`");
    if (value && !value.valid) {
      report("PKM106", `\`${name}\` is not a valid date.`, value);
      return undefined;
    }
    return value?.value;
  };

  const version = typed("schema-version", "integer", "an integer");
  const isNewer = version !== undefined && version.value > schemaVersion;
  if (version && isNewer) {
    report(
      "PKM108",
      `Schema version ${version.value} is newer than the supported version (${schemaVersion}).`,
      version,
    );
  } else if (version && version.value < 1) {
    report("PKM106", "`schema-version` must be positive.", version);
  }
  if (!isNewer) {
    for (const { name, range } of declaration.args) {
      if (!required.includes(name) && !optional.includes(name)) {
        report("PKM107", `Unknown property \`${name}\`. Custom properties belong in \`extra\`.`, range);
      }
    }
  }

  const isFilled = (value: string) => value.trim() !== "";
  const id = string("id", isUuid, "a lowercase UUID with hyphens");
  const type = string("type", isDocumentType, "made of lowercase letters, digits and hyphens");
  const extra = typed("extra", "dictionary", "a dictionary");
  const metadata = defined({
    schemaVersion: version?.value,
    title: string("title", isFilled, "a non-empty string"),
    type,
    status: string("status", (value) => statuses.includes(value), "`draft`, `stable` or `archived`"),
    created: date("created"),
    modified: date("modified"),
    tags: strings("tags", isFilled, "non-empty strings"),
    aliases: strings("aliases", isFilled, "non-empty strings"),
    description: string("description"),
    projects: strings("projects", isUuid, "lowercase UUIDs with hyphens"),
    extra: extra ? (toPlain(extra) as NoteMetadata["extra"]) : {},
  });

  return {
    declaration,
    ...(id !== undefined && { note: { id, ...metadata } }),
    ...(type !== undefined && { type }),
    diagnostics,
  };
}

type Defined<T> = { [K in keyof T as undefined extends T[K] ? never : K]: T[K] } & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};

/** Removes undefined properties. */
function defined<T extends object>(value: T): Defined<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Defined<T>;
}
