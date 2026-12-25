import type { NoteParser, ParsedFile } from "../domain/parsed-file.ts";
import { resolveResource } from "../domain/paths.ts";
import type { IndexedNote, IndexStore } from "../domain/stores.ts";
import { fold } from "../domain/text.ts";
import { bodyStart } from "../extraction/insertion.ts";
import {
  addFiles, addRelation, addToDeclaration, aloneAtTopLevel, appendContent, applyEdits, bibliographyOf, hasStyleRules,
  headingText, labelsOf, offsetOf, redirect, renameAnchors, shiftHeadings, type Bibliography, type Redirection,
} from "../extraction/merging.ts";
import { boundNames, readSelection } from "../extraction/selection.ts";
import type { SyntaxParser, SyntaxTree } from "../parser/syntax.ts";
import { newAnchor } from "./composition-service.ts";
import { titleOf } from "./note-groups.ts";
import type { Snapshot, SnapshotProvider } from "./snapshot.ts";

/** What a merge would do. Nothing is written before the user accepts it. */
export interface MergePlan {
  /** New content of the notes that change, by path. The first one is the destination. */
  files: Map<string, string>;
  /** Section of the destination that has the content of the other note. */
  anchor?: string;
  /** What will be lost or will have to be checked, for the user. */
  warnings: string[];
}

/** Merges a note into another one, and redirects what refers to it. */
export class MergeService {
  readonly #syntaxParser: SyntaxParser;
  readonly #parser: NoteParser;
  readonly #index: Pick<IndexStore, "citations" | "duplicateCitations">;
  readonly #snapshots: SnapshotProvider;

  constructor(
    syntaxParser: SyntaxParser,
    parser: NoteParser,
    index: Pick<IndexStore, "citations" | "duplicateCitations">,
    snapshots: SnapshotProvider,
  ) {
    this.#syntaxParser = syntaxParser;
    this.#parser = parser;
    this.#index = index;
    this.#snapshots = snapshots;
  }

  /** Notes that can receive the content of another one, sorted by title. */
  destinations(path: string): IndexedNote[] {
    const { notes, resolver } = this.#snapshots.current();
    const collator = new Intl.Collator(undefined, { numeric: true });
    return notes
      .filter((note) => note.path !== path && !resolver.isDuplicated(note.id))
      .sort((a, b) => collator.compare(titleOf(a), titleOf(b)));
  }

  /**
   * Prepares the merge of a note, which will have to be deleted, into another one.
   *
   * @param read Gives the current content of a note.
   * @throws If the notes cannot be merged, with a message for the user.
   */
  async plan(fromPath: string, toPath: string, read: (path: string) => Promise<string>): Promise<MergePlan> {
    const snapshot = this.#snapshots.current();
    const [from, to] = [snapshot.note(fromPath), snapshot.note(toPath)];
    if (!from || !to || from === to) throw new Error("Choose two different notes to merge.");
    for (const note of [from, to]) {
      if (snapshot.resolver.isDuplicated(note.id)) {
        throw new Error(`Another file has the same identifier as ${note.path}. Correct it first.`);
      }
    }
    checkInclusions(snapshot, from, to);
    const source = await read(from.path);
    const target = await read(to.path);
    const parsed = this.#valid(source, from.path);
    const parsedTarget = this.#valid(target, to.path);
    const tree = this.#syntaxParser.parse(source);
    const targetTree = this.#syntaxParser.parse(target);

    // Anchors must remain unique in the destination.
    const known = new Set([...anchorsOf(parsedTarget), ...anchorsOf(parsed)]);
    const anchors = new Map(
      anchorsOf(parsed)
        .filter((anchor) => anchorsOf(parsedTarget).includes(anchor))
        .map((anchor) => [anchor, newAnchor(anchor, known)]),
    );

    const { body, level, bibliography } = this.#bodyOf(renameAnchors(this.#syntaxParser, source, anchors), from.path);
    const inclusion = this.#inclusionIn(snapshot, parsedTarget, targetTree, from);
    let merged = target;
    let anchor: string | undefined;
    /** Levels added to the headings. */
    let shift = 0;
    if (inclusion) {
      // The content takes the place of its inclusion, as if it had never been moved to another note.
      shift = inclusion.offset;
      const { start } = inclusion.range;
      const section = parsedTarget.sections.findLast(({ range }) => range.start <= start && start < range.end);
      const edits = [{ ...inclusion.range, text: shiftHeadings(this.#syntaxParser, body, level - 1 + shift) }];
      if (section && body !== "") {
        anchor = section.anchor ?? newAnchor(section.title, known);
        if (section.anchor === undefined) {
          edits.push({ start: section.range.start, end: section.range.start, text: `#anchor("${anchor}")\n` });
        }
      }
      merged = applyEdits(target, edits);
    } else if (body !== "") {
      shift = 2 - level;
      anchor = newAnchor(titleOf(from), known);
      const heading = `#anchor("${anchor}")\n= ${headingText(tree, this.#parser)}`;
      merged = appendContent(targetTree, `${heading}\n\n${shiftHeadings(this.#syntaxParser, body, 1)}`);
    }

    const redirection: Redirection = {
      from, to, anchors, shift, hasNewHeading: !inclusion && body !== "", ...(anchor !== undefined && { anchor }),
    };
    const redirected = (text: string, path: string) =>
      redirect(this.#syntaxParser, this.#parser, text, path, redirection);
    merged = this.#mergeDeclaration(redirected(merged, to.path), parsed, parsedTarget);
    const references = this.#mergeBibliography(merged, to.path, bibliography, parsed);
    merged = references.text;
    this.#valid(merged, to.path, "The merged note would not be valid");

    const files = new Map([[to.path, merged]]);
    /** Documents that cannot display exactly what they did. */
    const changedDocuments: string[] = [];
    for (const note of snapshot.notes) {
      if (note === from || note === to || !refersTo(note, from)) continue;
      const text = await read(note.path);
      const changed = redirected(text, note.path);
      if (changed !== text) files.set(note.path, changed);
      if (this.#includesDifferently(text, from, shift)) changedDocuments.push(titleOf(note));
    }
    return {
      files,
      ...(anchor !== undefined && { anchor }),
      warnings: [
        ...lostProperties(parsed, parsedTarget),
        ...conflicts(this.#syntaxParser.parse(body), targetTree),
        ...references.warnings,
        ...(hasStyleRules(this.#syntaxParser.parse(body))
          ? ["Its style rules (#set, #show) will also apply to what follows its content."]
          : []),
        ...(changedDocuments.length > 0
          ? [`Check the headings of the documents that include this note, now a section of the other: ${list(changedDocuments)}.`]
          : []),
        ...(from.type === "project" && to.type !== "project" && snapshot.notes.some((note) => note.projects.includes(from.id))
          ? [`Notes belong to this project, but “${titleOf(to)}” is not a project.`]
          : []),
      ],
    };
  }

  #valid(source: string, path: string, message = `Correct the errors of ${path} first`): ParsedFile {
    const parsed = this.#parser.parse(source);
    const error = parsed.diagnostics.find(({ severity }) => severity === "error");
    if (error || !parsed.note) throw new Error(`${message}: ${error?.message ?? "it does not declare a note."}`);
    return parsed;
  }

  /** Content of a note, whose headings start at the first level, without its bibliography. */
  #bodyOf(source: string, path: string): { body: string; level: number; bibliography?: Bibliography & { text: string } } {
    const tree = this.#syntaxParser.parse(source);
    const start = bodyStart(tree) + (source[bodyStart(tree)] === ";" ? 1 : 0);
    if (source.slice(start).trim() === "") return { body: "", level: 1 };
    const { body, offset } = readSelection(tree, this.#parser.parse(source), path, { start, end: source.length }, true);
    const bibliography = bibliographyOf(this.#syntaxParser.parse(body));
    if (!bibliography) return { body, level: offset + 1 };
    const { range } = bibliography;
    return {
      body: [body.slice(0, range.start).trimEnd(), body.slice(range.end).trimStart()].filter((part) => part).join("\n\n"),
      level: offset + 1,
      bibliography: { ...bibliography, text: body.slice(range.start, range.end) },
    };
  }

  /** Where a note includes the whole of another one, if it does. */
  #inclusionIn(snapshot: Snapshot, parsed: ParsedFile, tree: SyntaxTree, from: IndexedNote) {
    const inclusions = parsed.references.filter((reference) => {
      if (reference.kind !== "transclude" && reference.kind !== "embed") return false;
      const target = snapshot.resolver.resolve(reference.id, reference.anchor);
      return target.found ? target.note === from : reference.id === from.id;
    });
    const [inclusion, other] = inclusions;
    if (!inclusion) return undefined;
    const range = aloneAtTopLevel(tree, inclusion.range);
    const offset = offsetOf(tree, inclusion.range);
    const isWhole = inclusion.kind === "transclude" && inclusion.id === from.id && inclusion.anchor === undefined;
    if (other || !isWhole || !range || offset === undefined || offset < 0) {
      throw new Error(
        `The destination includes “${titleOf(from)}”, but not once, as a whole and in a paragraph of its own. Remove these inclusions first.`,
      );
    }
    return { range, offset };
  }

  /** Whether a document includes the whole of a note, or a part whose headings cannot keep their level. */
  #includesDifferently(source: string, { id }: IndexedNote, shift: number): boolean {
    const tree = this.#syntaxParser.parse(source);
    return this.#parser.parse(source).references.some((reference) => {
      if ((reference.kind !== "transclude" && reference.kind !== "embed") || reference.id !== id) return false;
      if (reference.anchor === undefined) return true;
      return reference.kind === "transclude" && (offsetOf(tree, reference.range) ?? 0) < shift;
    });
  }

  /** Adds the tags, aliases, projects and relations of a note. Its title becomes an alias. */
  #mergeDeclaration(source: string, { note: from }: ParsedFile, { note: to }: ParsedFile): string {
    const current = this.#parser.parse(source).note!;
    const missing = (items: string[], known: string[], key: (item: string) => string) => {
      const keys = new Set(known.map(key));
      return items.filter((item) => !keys.has(key(item)) && keys.add(key(item)));
    };
    const same = (item: string) => item;
    const isOther = (id: string) => id !== from!.id && id !== to!.id;
    const names = [...(from!.title === undefined ? [] : [from!.title]), ...from!.aliases];
    let result = source;
    for (const [name, items] of [
      ["tags", missing(from!.tags, current.tags, (tag) => tag.toLowerCase())],
      ["aliases", missing(names, [current.title ?? "", ...current.aliases], fold)],
      ["projects", missing(from!.projects.filter(isOther), current.projects, same)],
    ] as const) {
      result = addToDeclaration(this.#syntaxParser, this.#parser, result, name, items);
    }
    const relations = new Set(current.relations.map(({ type, target }) => `${type} ${target}`));
    for (const { type, target } of from!.relations) {
      if (!isOther(target) || relations.has(`${type} ${target}`)) continue;
      relations.add(`${type} ${target}`);
      result = addRelation(this.#syntaxParser, this.#parser, result, type, target);
    }
    return result;
  }

  /** Typst only accepts one bibliography, whose files cannot have a key in common. */
  #mergeBibliography(
    source: string,
    path: string,
    added: (Bibliography & { text: string }) | undefined,
    parsed: ParsedFile,
  ): { text: string; warnings: string[] } {
    if (!added) return { text: source, warnings: [] };
    const current = bibliographyOf(this.#syntaxParser.parse(source));
    if (!current) return { text: `${source.trimEnd()}\n\n${added.text}\n`, warnings: [] };
    if (!current.files || !added.files) {
      return { text: source, warnings: ["Its bibliography is not kept: only one of the two can be."] };
    }
    const resolved = current.files.map((file) => resolveResource(path, file));
    const files = added.files.filter((file) => !resolved.includes(resolveResource(path, file)));
    if (files.length === 0) return { text: source, warnings: [] };

    const entries = [...this.#index.citations(), ...this.#index.duplicateCitations()];
    const keysOf = (paths: (string | undefined)[]) =>
      new Set(entries.filter((entry) => paths.includes(entry.path)).map(({ key }) => key));
    const available = keysOf(resolved);
    const cited = parsed.references.flatMap((item) => (item.kind === "citation" ? [item.key] : []));
    if (cited.length > 0 && cited.every((key) => available.has(key))) return { text: source, warnings: [] };
    const shared = [...keysOf(files.map((file) => resolveResource(path, file)))].filter((key) => available.has(key));
    return {
      text: applyEdits(source, addFiles(current, files)),
      warnings: shared.length > 0
        ? [`The bibliography files of the two notes both have ${list(shared)}: Typst refuses to compile them together.`]
        : [],
    };
  }
}

const list = (names: string[]) =>
  [...names.slice(0, 5).map((name) => `“${name}”`), ...(names.length > 5 ? ["…"] : [])].join(", ");

const anchorsOf = ({ sections, fragments }: ParsedFile) =>
  [...sections, ...fragments].flatMap(({ anchor }) => anchor ?? []);

/** Refuses a merge after which a note would include itself, even through others. */
function checkInclusions({ inclusions }: Snapshot, from: IndexedNote, to: IndexedNote): void {
  const included = (note: IndexedNote) => inclusions.outgoing(note).map((edge) => edge.to);
  const direct = [...included(from), ...included(to).filter((note) => note !== from)];
  const reached = new Set(direct.flatMap((note) => [note, ...inclusions.successors(note, true)]));
  if (reached.has(from) || reached.has(to)) {
    throw new Error(`“${titleOf(from)}” cannot be merged into “${titleOf(to)}”: the result would include itself.`);
  }
}

function refersTo(note: IndexedNote, { id, path }: IndexedNote): boolean {
  return (
    note.projects.includes(id) ||
    note.relations.some(({ target }) => target === id) ||
    note.lists.some(({ project }) => project.includes(id)) ||
    note.references.some((reference) =>
      reference.kind === "resource" ? resolveResource(note.path, reference.path) === path
      : reference.kind !== "citation" && reference.id === id)
  );
}

function lostProperties({ note: from }: ParsedFile, { note: to }: ParsedFile): string[] {
  const { description, extra, authors } = from!;
  const lost = [
    ...(description ? ["description"] : []),
    ...(authors.some((author) => !to!.authors.includes(author)) ? ["author"] : []),
    ...Object.keys(extra),
  ];
  return lost.length > 0 ? [`These properties are not kept: ${list(lost)}.`] : [];
}

function conflicts(body: SyntaxTree, target: SyntaxTree): string[] {
  const names = (tree: SyntaxTree) => tree.root.children
    .filter(({ kind }) => kind === "LetBinding").flatMap((node) => boundNames(tree, node));
  const common = (a: string[], b: string[]) => [...new Set(a.filter((item) => b.includes(item)))];
  const defined = common(names(body), names(target));
  const labels = common(labelsOf(body), labelsOf(target));
  return [
    ...(defined.length > 0 ? [`Both notes define ${list(defined)}.`] : []),
    ...(labels.length > 0 ? [`Both notes have the labels ${list(labels)}: rename them in one of the two.`] : []),
  ];
}
