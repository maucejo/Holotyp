import {
  diagnostic,
  type Diagnostic,
  type DiagnosticCode,
  type Range,
} from "../domain/diagnostic.ts";
import { isAnchor, isTypeName, isUuid, statuses } from "../domain/identifiers.ts";
import {
  listOrders,
  type Fragment,
  type ListQuery,
  type NoteParser,
  type NoteReferenceKind,
  type ParsedFile,
  type Reference,
  type Section,
  type Task,
} from "../domain/parsed-file.ts";
import {
  childOf,
  isTrivia,
  textOf,
  type SyntaxNode,
  type SyntaxParser,
  type SyntaxTree,
} from "../parser/syntax.ts";
import { readDeclaration } from "./metadata.ts";
import { levelOf, presentationOf } from "./presentation.ts";
import { detailNames, findTasks } from "./tasks.ts";
import { plainText, searchableText } from "./text.ts";
import { expressions, NotStatic, readPair, readValue } from "./values.ts";

const noteReferences: Record<string, NoteReferenceKind> = {
  "note-link": "link",
  "note-ref": "ref",
  transclude: "transclude",
  embed: "embed",
};

const apiNames = new Set([
  "note", "anchor", "resource-link", "citation", "note-list", "image", ...detailNames, ...Object.keys(noteReferences),
]);

/**
 * Functions of Typst that read a file of the base, given by its first argument. Their redefinition
 * is not reported, and a target that is not a literal, such as bytes, is ignored.
 */
const fileCalls = new Set(["image", "bibliography", "read", "json", "yaml", "csv", "toml", "xml", "cbor"]);

/** Such as `https:`, which is not a file of the base. */
const isUrl = (target: string) => /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target);

const isDetail = (name: string) => (detailNames as readonly string[]).includes(name);

/** Recognizes the PKM constructs of a Typst file, by name and without evaluating it. */
export class NoteExtractor implements NoteParser {
  readonly #parser: SyntaxParser;

  constructor(parser: SyntaxParser) {
    this.#parser = parser;
  }

  parse(source: string): ParsedFile {
    return new Extraction(this.#parser.parse(source)).run();
  }
}

interface Call {
  name: string;
  node: SyntaxNode;
  topLevel: boolean;
}

interface Arguments {
  positional: SyntaxNode[];
  named: Map<string, SyntaxNode>;
}

class Extraction {
  readonly #tree: SyntaxTree;
  readonly #diagnostics: Diagnostic[] = [];
  readonly #sections: Section[] = [];
  readonly #fragments: Fragment[] = [];
  readonly #references: Reference[] = [];
  readonly #tasks: Task[] = [];
  readonly #lists: ListQuery[] = [];
  /** Anchors of sections, by heading. */
  readonly #headingAnchors = new Map<SyntaxNode, string>();
  readonly #anchors = new Set<string>();

  constructor(tree: SyntaxTree) {
    this.#tree = tree;
  }

  run(): ParsedFile {
    for (const { message: error, range } of this.#tree.errors) {
      this.#report("PKM001", `Invalid Typst syntax: ${error}.`, range);
    }

    const calls = this.#findCalls();
    const declarations = calls.filter((call) => call.name === "note");
    const main = declarations.find((call) => call.topLevel) ?? declarations[0];
    if (!main) {
      this.#report("PKM101", "This file does not declare a note.", { start: 0, end: 0 });
      return this.#result({});
    }

    for (const other of declarations) {
      if (other !== main) {
        this.#report("PKM102", "A file can only declare one note.", other.node);
      }
    }
    if (!main.topLevel || !this.#isFirst(main.node)) {
      this.#report(
        "PKM103",
        "`note` must be at the top level, preceded only by comments and imports.",
        main.node,
      );
    }
    const { diagnostics, type, ...declaration } = readDeclaration(this.#tree, main.node);
    this.#diagnostics.push(...diagnostics);

    for (const call of calls) {
      if (call.name === "anchor") this.#readAnchor(call);
      else if (call.name === "note-list") this.#readList(call);
      else if (call.name !== "note" && !isDetail(call.name)) this.#readReference(call);
    }
    this.#readSections();
    this.#readTasks(calls.filter(({ name }) => isDetail(name)));
    if (type !== undefined && type !== "composite") this.#checkStyles();
    this.#checkNames(this.#tree.root);
    return this.#result(declaration, searchableText(this.#tree, [main.node]));
  }

  #result(declaration: Pick<ParsedFile, "note" | "declaration">, text = ""): ParsedFile {
    return {
      ...declaration,
      sections: this.#sections,
      fragments: this.#fragments,
      references: this.#references,
      tasks: this.#tasks,
      lists: this.#lists,
      text,
      diagnostics: this.#diagnostics.sort((a, b) => a.range.start - b.range.start),
    };
  }

  #report(code: DiagnosticCode, text: string, range: Range): void {
    this.#diagnostics.push(diagnostic(code, text, range));
  }

  /** Calls to the functions of the API, in document order. */
  #findCalls(): Call[] {
    const calls: Call[] = [];
    const visit = (node: SyntaxNode, topLevel: boolean): void => {
      if (node.kind === "FuncCall" || node.kind === "MathCall") {
        const callee = node.children[0];
        const name = callee && textOf(this.#tree, callee);
        const known = name !== undefined && (apiNames.has(name) || fileCalls.has(name));
        if (callee && ["Ident", "MathIdent"].includes(callee.kind) && known) {
          calls.push({ name, node, topLevel });
          if (name === "note") return;
        }
      }
      for (const child of node.children) visit(child, node === this.#tree.root);
    };
    visit(this.#tree.root, false);
    return calls;
  }

  #isFirst(declaration: SyntaxNode): boolean {
    const allowed = ["Hash", "ModuleImport", "Semicolon"];
    return this.#tree.root.children
      .slice(0, this.#tree.root.children.indexOf(declaration))
      .every((node) => isTrivia(node) || allowed.includes(node.kind));
  }

  #arguments(call: SyntaxNode): Arguments {
    const result: Arguments = { positional: [], named: new Map() };
    const args = childOf(call, "Args", "MathArgs");
    for (const node of args ? expressions(args) : []) {
      const pair = readPair(node);
      if (pair) result.named.set(textOf(this.#tree, pair.key), pair.value);
      else if (node.kind !== "Error") result.positional.push(node);
    }
    return result;
  }

  /** String literal, or `undefined` after reporting that the argument is dynamic. */
  #literal(node: SyntaxNode | undefined, call: Call): string | undefined {
    const value = node && readValue(this.#tree, node);
    if (value && !(value instanceof NotStatic) && value.type === "string") return value.value;
    this.#report(
      "PKM403",
      `The target of \`${call.name}\` is not a string literal: it is not indexed.`,
      node ?? call.node,
    );
    return undefined;
  }

  #readAnchor(call: Call): void {
    const { positional, named } = this.#arguments(call.node);
    const [idNode, body] = positional;
    const id = this.#literal(idNode, call);
    if (id === undefined || !idNode) return;
    if (!isAnchor(id)) {
      this.#report(
        "PKM301",
        "An anchor must be made of lowercase letters, digits and hyphens.",
        idNode,
      );
      return;
    }
    if (!call.topLevel) {
      this.#report("PKM303", "An anchor must be at the top level of the file.", call.node);
      return;
    }
    const heading = body ? undefined : this.#headingAfter(call.node);
    if (!body && !heading) {
      this.#report(
        "PKM303",
        "An anchor without content must be immediately followed by a heading.",
        call.node,
      );
      return;
    }
    if (this.#anchors.has(id)) {
      this.#report("PKM302", `The anchor \`${id}\` is already defined in this note.`, idNode);
      return;
    }
    this.#anchors.add(id);
    if (heading) {
      this.#headingAnchors.set(heading, id);
    } else if (body) {
      const uid = this.#readUid(named.get("uid"), call);
      this.#fragments.push({
        anchor: id,
        ...(uid && { uid: uid.value, uidRange: uid.range }),
        range: { start: body.start, end: body.end },
      });
    }
  }

  #readUid(
    node: SyntaxNode | undefined,
    call: Call,
  ): { value: string; range: Range } | undefined {
    if (!node || node.kind === "None") return undefined;
    const uid = this.#literal(node, call);
    if (uid === undefined) return undefined;
    if (isUuid(uid)) return { value: uid, range: { start: node.start, end: node.end } };
    this.#report("PKM106", `\`${"uid"}\` must be a lowercase UUID with hyphens.`, node);
    return undefined;
  }

  #headingAfter(anchor: SyntaxNode): SyntaxNode | undefined {
    const siblings = this.#tree.root.children;
    const next = siblings
      .slice(siblings.indexOf(anchor) + 1)
      .find((node) => !isTrivia(node) && node.kind !== "Semicolon");
    return next?.kind === "Heading" ? next : undefined;
  }

  #readReference(call: Call): void {
    const { positional, named } = this.#arguments(call.node);
    if (fileCalls.has(call.name)) {
      this.#readFiles(call, positional[0]);
      return;
    }
    const target = this.#literal(positional[0], call);
    if (target === undefined) return;
    const { start, end } = positional[0]!;
    const ranges = {
      range: { start: call.node.start, end: call.node.end },
      targetRange: { start, end },
    };
    const kind = noteReferences[call.name];
    if (kind) {
      const anchorNode = named.get("anchor");
      const hasAnchor = anchorNode !== undefined && anchorNode.kind !== "None";
      const anchor = hasAnchor ? this.#literal(anchorNode, call) : undefined;
      if (hasAnchor && anchor === undefined) return;
      this.#references.push({ kind, id: target, ...(anchor !== undefined && { anchor }), ...ranges });
    } else if (call.name === "citation") {
      const supplement = this.#readSupplement(named.get("supplement"));
      this.#references.push({ kind: "citation", key: target, ...(supplement && { supplement }), ...ranges });
    } else if (call.name === "resource-link" && !isUrl(target)) {
      this.#references.push({ kind: "resource", path: target, ...ranges });
    }
  }

  /** Text of a content or of a string. Anything else is displayed in the document, but is not known here. */
  #readSupplement(node: SyntaxNode | undefined): string | undefined {
    if (node?.kind === "ContentBlock") return plainText(this.#tree, node);
    const value = node && readValue(this.#tree, node);
    return value && !(value instanceof NotStatic) && value.type === "string" ? value.value.trim() : undefined;
  }

  /** Reads the filters of `note-list`. A list with an invalid one is not computed. */
  #readList(call: Call): void {
    const { named } = this.#arguments(call.node);
    let isValid = true;
    const read = (name: string, check: (value: string) => boolean, expected: string) => {
      const node = named.get(name);
      const value = node && readValue(this.#tree, node);
      if (!value) return [];
      if (value instanceof NotStatic) {
        isValid = false;
        this.#report("PKM403", `\`${name}\` is not a literal value: the list is not computed.`, value.node);
        return [];
      }
      if (value.type === "none") return [];
      return (value.type === "array" ? value.items : [value]).flatMap((item) => {
        if (item.type === "string" && check(item.value)) {
          return [{ value: item.value, range: { start: item.start, end: item.end } }];
        }
        isValid = false;
        this.#report("PKM410", `\`${name}\` must be ${expected}: the list is not computed.`, item);
        return [];
      });
    };
    const values = (items: { value: string }[]) => items.map(({ value }) => value);
    const projects = read("project", isUuid, "the identifier of a project");
    const tags = read("tag", (tag) => tag.trim() !== "", "a non-empty string");
    const types = read("type", isTypeName, "a type of note");
    const status = read("status", (item) => statuses.includes(item), "`draft`, `stable` or `archived`");
    const isOrder = (order: string): order is ListQuery["sort"] => (listOrders as readonly string[]).includes(order);
    const [sort = "title", ...others] = values(read("sort", isOrder, "`title`, `created` or `modified`"));
    if (!isValid || !isOrder(sort) || others.length > 0) return;
    this.#lists.push({
      project: values(projects), tag: values(tags), type: values(types), status: values(status), sort,
      projectRanges: projects.map(({ range }) => range),
    });
  }

  /** Paths read by a function of Typst: a string, or an array of strings for `bibliography`. */
  #readFiles(call: Call, node: SyntaxNode | undefined): void {
    const value = node && readValue(this.#tree, node);
    if (!value || value instanceof NotStatic) return;
    const items = value.type === "array" ? value.items : [value];
    for (const item of items) {
      if (item.type !== "string" || item.value === "" || isUrl(item.value)) continue;
      this.#references.push({
        kind: "resource",
        path: item.value,
        range: { start: call.node.start, end: call.node.end },
        targetRange: { start: item.start, end: item.end },
      });
    }
  }

  #readSections(): void {
    const siblings = this.#tree.root.children;
    const isSeparator = (index: number) => {
      const node = siblings[index]!;
      if (isTrivia(node) || node.kind === "Hash" || node.kind === "Semicolon") return true;
      const callee = node.kind === "FuncCall" ? node.children[0] : undefined;
      // The anchor of the next section is not part of this one.
      return (
        callee !== undefined &&
        textOf(this.#tree, callee) === "anchor" &&
        this.#arguments(node).positional.length < 2
      );
    };
    siblings.forEach((heading, index) => {
      if (heading.kind !== "Heading") return;
      const depth = levelOf(heading);
      let end = index + 1;
      while (end < siblings.length) {
        const node = siblings[end]!;
        if (node.kind === "Heading" && levelOf(node) <= depth) break;
        end++;
      }
      while (end > index + 1 && isSeparator(end - 1)) end--;
      const title = childOf(heading, "Markup");
      const anchor = this.#headingAnchors.get(heading);
      this.#sections.push({
        ...(anchor !== undefined && { anchor }),
        title: title ? plainText(this.#tree, title) : "",
        level: depth,
        range: { start: heading.start, end: siblings[end - 1]!.end },
      });
    });
  }

  /** @param details Calls to `due`, `priority` and `done`, wherever they are. */
  #readTasks(details: Call[]): void {
    const used = new Set<SyntaxNode>();
    for (const { task, details } of findTasks(this.#tree)) {
      this.#tasks.push(task);
      for (const { name, call, value } of details) {
        used.add(call);
        if (value !== undefined) continue;
        const text =
          name === "priority"
            ? "`priority` must be `high`, `normal` or `low`."
            : `\`${name}\` must be a date such as \`2027-01-15\`.`;
        this.#report("PKM601", text, call);
      }
    }
    for (const { name, node } of details) {
      if (used.has(node)) continue;
      this.#report("PKM602", `\`${name}\` must be in the text of a task: \`- [ ]\` or \`- [x]\`.`, node);
    }
  }

  #checkStyles(): void {
    for (const node of this.#tree.root.children) {
      if (node.kind === "SetRule" || (node.kind === "ShowRule" && !presentationOf(this.#tree, node))) {
        this.#report(
          "PKM501",
          "Global `set` and `show` rules are not applied when the note is included.",
          node,
        );
      }
    }
  }

  /** Reports definitions and imports that change the meaning of an API name. */
  #checkNames(node: SyntaxNode): void {
    for (const ident of definedNames(node)) {
      const name = textOf(this.#tree, ident);
      if (apiNames.has(name)) {
        this.#report(
          "PKM502",
          `\`${name}\` is redefined or renamed: its calls may not be indexed correctly.`,
          ident,
        );
      }
    }
    for (const child of node.children) this.#checkNames(child);
  }
}

function definedNames(node: SyntaxNode): SyntaxNode[] {
  switch (node.kind) {
    case "LetBinding": {
      const pattern = expressions(node).find((child) => child.kind !== "Let");
      if (!pattern) return [];
      if (pattern.kind === "Ident") return [pattern];
      if (pattern.kind === "Closure") return pattern.children.slice(0, 1);
      if (pattern.kind === "Destructuring") return boundNames(pattern);
      return [];
    }
    case "RenamedImportItem": {
      const path = childOf(node, "ImportItemPath");
      const original = path?.children.filter((child) => child.kind === "Ident").at(-1);
      const renamed = childOf(node, "Ident");
      return [original, renamed].filter((ident) => ident !== undefined);
    }
    case "ModuleImport": {
      // `import "file.typ" as name`
      const alias = node.children.findIndex((child) => child.kind === "As");
      return alias < 0 ? [] : node.children.slice(alias).filter((child) => child.kind === "Ident");
    }
    default:
      return [];
  }
}

function boundNames(pattern: SyntaxNode): SyntaxNode[] {
  return expressions(pattern).flatMap((node) => {
    if (node.kind === "Ident") return [node];
    if (node.kind === "Named") return boundNames({ ...node, children: expressions(node).slice(1) });
    return ["Destructuring", "Parenthesized", "Spread"].includes(node.kind) ? boundNames(node) : [];
  });
}
