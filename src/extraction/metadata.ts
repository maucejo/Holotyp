import {
  diagnostic,
  type Diagnostic,
  type DiagnosticCode,
  type Range,
} from "../domain/diagnostic.ts";
import { isTypeName, isUuid, schemaVersion, statuses } from "../domain/identifiers.ts";
import type { Declaration, NoteMetadata, Relation } from "../domain/parsed-file.ts";
import { childOf, textOf, type SyntaxNode, type SyntaxTree } from "../parser/syntax.ts";
import { plainText } from "./text.ts";
import { expressions, NotStatic, readPair, readValue, toPlain, type StaticValue } from "./values.ts";

const required = ["schema-version", "id", "title", "type", "status", "created"];
const optional = ["author", "modified", "tags", "aliases", "description", "projects", "relations", "extra"];

/** Messages about a property or a type of relation, given its name. */
const expected = {
  string: (name: string) => `\`${name}\` must be a string.`,
  title: (name: string) =>
    `\`${name}\` must be a string, or content in brackets such as \`[A *title*]\`.`,
  text: (name: string) => `\`${name}\` must contain text.`,
  integer: (name: string) => `\`${name}\` must be an integer.`,
  date: (name: string) =>
    `\`${name}\` must be a date: \`datetime(year: .., month: .., day: ..)\`.`,
  dictionary: (name: string) => `\`${name}\` must be a dictionary.`,
  relations: (name: string) =>
    `\`${name}\` must be a dictionary: \`(supports: ("<uuid>",))\`.`,
  strings: (name: string) => `\`${name}\` must be an array of strings.`,
  stringItem: (name: string) =>
    `\`${name}\` must be an array of strings. With a single item, it requires a trailing comma: \`("a",)\`.`,
  identifiers: (name: string) => `\`${name}\` must be an array of identifiers.`,
  identifierItem: (name: string) =>
    `\`${name}\` must be an array of identifiers. With a single item, it requires a trailing comma.`,
  filled: (name: string) => `\`${name}\` must be a non-empty string.`,
  uuid: (name: string) => `\`${name}\` must be a lowercase UUID with hyphens.`,
  typeName: (name: string) => `\`${name}\` must be made of lowercase letters, digits and hyphens.`,
  status: (name: string) => `\`${name}\` must be \`draft\`, \`stable\` or \`archived\`.`,
  filledItems: (name: string) => `Items of \`${name}\` must be non-empty strings.`,
  uuidItems: (name: string) => `Items of \`${name}\` must be lowercase UUIDs with hyphens.`,
};
type Expectation = (name: string) => string;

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
  const report = (code: DiagnosticCode, text: string, range: Range) => {
    diagnostics.push(diagnostic(code, text, range));
  };
  const { start, end } = call;
  const args = childOf(call, "Args");
  const open = args && childOf(args, "LeftParen");
  const close = args && childOf(args, "RightParen");
  const declaration: Declaration = {
    range: { start, end },
    body: { start: open?.end ?? end, end: close?.start ?? end },
    args: [],
    projectRanges: [],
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
    if (name === "title" && pair.value.kind === "ContentBlock") {
      // Displayed by the package as it is written. The engine only needs its text.
      const { start, end } = pair.value;
      values.set(name, { start, end, type: "string", value: plainText(tree, pair.value) });
      continue;
    }
    const value = readValue(tree, pair.value);
    if (value instanceof NotStatic) {
      const text = name === "title" ? expected.title(name) : `\`${name}\` must be a literal value.`;
      report("PKM104", text, value.node);
    } else {
      values.set(name, value);
    }
  }

  const callee = { start, end: start + "note".length };
  for (const name of required) {
    if (!declared.has(name)) report("PKM201", `Missing required property \`${name}\`.`, callee);
  }

  /** Value of a property if it has the expected type. */
  const typed = <T extends StaticValue["type"]>(name: string, type: T, expectation: Expectation) => {
    const value = values.get(name);
    if (!value) return undefined;
    if (value.type === type) return value as Extract<StaticValue, { type: T }>;
    const isItem = type === "array" && value.parenthesized;
    report("PKM105", (isItem ? expected.stringItem : expectation)(name), value);
    return undefined;
  };

  const isFilled = (value: string) => value.trim() !== "";
  const string = (
    name: string,
    check: (value: string) => boolean = () => true,
    expectation: Expectation = expected.string,
    typeExpectation: Expectation = expected.string,
  ) => {
    const value = typed(name, "string", typeExpectation);
    if (!value) return undefined;
    if (!check(value.value)) {
      report("PKM106", expectation(name), value);
      return undefined;
    }
    return value.value;
  };

  /** Valid items of an array of strings. */
  const valid = (
    name: string,
    items: StaticValue[],
    check: (value: string) => boolean,
    expectation: Expectation,
  ) =>
    items.filter((item): item is Extract<StaticValue, { type: "string" }> => {
      if (item.type !== "string") {
        report("PKM105", `Items of \`${name}\` must be strings.`, item);
        return false;
      }
      if (!check(item.value)) report("PKM106", expectation(name), item);
      return check(item.value);
    });

  const strings = (name: string, check: (value: string) => boolean, expectation: Expectation) => {
    const items = typed(name, "array", expected.strings)?.items ?? [];
    return valid(name, items, check, expectation).map(({ value }) => value);
  };

  const projects = () =>
    valid("projects", typed("projects", "array", expected.strings)?.items ?? [], isUuid, expected.uuidItems).map(
      ({ value, start, end }) => {
        declaration.projectRanges.push({ start, end });
        return value;
      },
    );

  const author = () => {
    const value = values.get("author");
    if (value?.type === "array") return valid("author", value.items, isFilled, expected.filledItems).map((item) => item.value);
    if (value && value.type !== "string") {
      report("PKM105", `\`${"author"}\` must be a string or an array of strings.`, value);
      return [];
    }
    const name = string("author", isFilled, expected.filled);
    return name === undefined ? [] : [name];
  };

  const relations = () => {
    const result: Relation[] = [];
    for (const [type, value] of typed("relations", "dictionary", expected.relations)?.entries ?? []) {
      if (!isTypeName(type)) {
        report("PKM106", expected.typeName(type), value);
      } else if (value.type !== "array") {
        const expectation = value.parenthesized ? expected.identifierItem : expected.identifiers;
        report("PKM105", expectation(type), value);
      } else {
        for (const { value: target, start, end } of valid(type, value.items, isUuid, expected.uuidItems)) {
          result.push({ type, target, range: { start, end } });
        }
      }
    }
    return result;
  };

  const date = (name: string) => {
    const value = typed(name, "date", expected.date);
    if (value && !value.valid) {
      report("PKM106", `\`${name}\` is not a valid date.`, value);
      return undefined;
    }
    return value?.value;
  };

  const version = typed("schema-version", "integer", expected.integer);
  const isNewer = version !== undefined && version.value > schemaVersion;
  if (version && isNewer) {
    report(
      "PKM108",
      `Schema version ${String(version.value)} is newer than the supported version (${String(schemaVersion)}).`,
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

  const id = string("id", isUuid, expected.uuid);
  const type = string("type", isTypeName, expected.typeName);
  const extra = typed("extra", "dictionary", expected.dictionary);
  const metadata = defined({
    schemaVersion: version?.value,
    title: string("title", isFilled, expected.text, expected.title),
    type,
    status: string("status", (value) => statuses.includes(value), expected.status),
    created: date("created"),
    modified: date("modified"),
    authors: author(),
    tags: strings("tags", isFilled, expected.filledItems),
    aliases: strings("aliases", isFilled, expected.filledItems),
    description: string("description"),
    projects: projects(),
    relations: relations(),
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
