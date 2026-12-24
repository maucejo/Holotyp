import {
  diagnostic,
  type Diagnostic,
  type DiagnosticCode,
  type Range,
} from "../domain/diagnostic.ts";
import { resolveResource } from "../domain/paths.ts";
import { fold } from "../domain/text.ts";
import type { BibliographyEntry, FileStore, IndexStore } from "../domain/stores.ts";
import { components } from "../graph/components.ts";
import { includedNotes } from "../resolution/manifest.ts";
import { Resolver, type Resolution } from "../resolution/resolver.ts";

/** Diagnostics of every file of the base, by path, including those of the parser. */
export async function validateBase(
  index: Pick<IndexStore, "notes" | "citations" | "duplicateCitations" | "diagnostics">,
  files: Pick<FileStore, "stat">,
): Promise<Map<string, Diagnostic[]>> {
  const result = index.diagnostics();
  const notes = index.notes();
  const citations = new Map(index.citations().map((entry) => [entry.key, entry]));
  const resolver = new Resolver(notes);
  const cycles = components(notes, (note) => includedNotes(note, resolver));

  const resources = new Map<string, Promise<boolean>>();
  /** `path` is relative to the root. */
  const exists = (path: string) => {
    let known = resources.get(path);
    if (!known) {
      known = files.stat(path).then(
        (info) => info !== undefined,
        // An unreadable file exists.
        () => true,
      );
      resources.set(path, known);
    }
    return known;
  };

  for (const note of notes) {
    const report = (code: DiagnosticCode, text: string, range: Range) => {
      if (!result.has(note.path)) result.set(note.path, []);
      result.get(note.path)!.push(diagnostic(code, text, range));
    };

    if (resolver.isDuplicated(note.id)) {
      report("PKM405", `The identifier \`${note.id}\` is used more than once.`, note.idRange);
    }
    for (const { uid, uidRange, range } of note.fragments) {
      if (uid !== undefined && resolver.isDuplicated(uid)) {
        report("PKM405", `The identifier \`${uid}\` is used more than once.`, uidRange ?? range);
      }
    }

    const checkProject = (project: string, range: Range) => {
      const target = resolver.resolve(project);
      if (!target.found || target.fragment || target.note.type !== "project") {
        report("PKM407", `\`${project}\` is not a note of type \`project\`.`, range);
      }
    };
    for (const project of note.projects) checkProject(project, note.projectsRange ?? note.idRange);
    for (const { project, projectRanges } of note.lists) {
      project.forEach((id, index) => checkProject(id, projectRanges[index]!));
    }

    for (const { type, target: id, range } of note.relations) {
      const target = resolver.resolve(id);
      if (!target.found) {
        report("PKM401", unresolved(id, undefined, target.reason).text, range);
      } else if (target.fragment || target.note === note) {
        report("PKM408", `\`${type}\` must refer to another note.`, range);
      }
    }

    for (const reference of note.references) {
      const { kind, range } = reference;
      if (kind === "resource") {
        const path = resolveResource(note.path, reference.path);
        if (path === undefined) {
          report("PKM404", `The resource \`${reference.path}\` is outside the base.`, range);
        } else if (!(await exists(path))) {
          report("PKM404", `The resource \`${reference.path}\` does not exist.`, range);
        }
      } else if (kind === "citation") {
        if (!citations.has(reference.key)) {
          report("PKM404", `The bibliography has no entry \`${reference.key}\`.`, range);
        }
      } else {
        const target = resolver.resolve(reference.id, reference.anchor);
        if (!target.found) {
          const { code, text } = unresolved(reference.id, reference.anchor, target.reason);
          report(code, text, range);
        } else if (
          (kind === "transclude" || kind === "embed") &&
          cycles.get(target.note) === cycles.get(note)
        ) {
          const name = target.note.title ?? target.note.path;
          report("PKM406", `Circular inclusion of \`${name}\`.`, range);
        }
      }
    }
  }
  for (const entry of index.duplicateCitations()) {
    const { key, path, range: { start } } = entry;
    const used = citations.get(key)!;
    // The same reference can be in the bibliographies of several documents.
    if (used.path !== path && isSameReference(used, entry)) continue;
    const place = used.path === path ? "earlier in this file" : `in \`${used.path}\``;
    if (!result.has(path)) result.set(path, []);
    result.get(path)!.push(
      diagnostic("PKM409", `The key \`${key}\` is already used ${place}: this entry is ignored.`, { start, end: start }),
    );
  }
  for (const diagnostics of result.values()) {
    diagnostics.sort((a, b) => a.range.start - b.range.start);
  }
  return result;
}

function isSameReference(a: BibliographyEntry, b: BibliographyEntry): boolean {
  const describe = ({ title = "", authors, year }: BibliographyEntry) => fold(JSON.stringify([title, authors, year]));
  return describe(a) === describe(b);
}

function unresolved(
  id: string,
  anchor: string | undefined,
  reason: Extract<Resolution, { found: false }>["reason"],
): { code: DiagnosticCode; text: string } {
  switch (reason) {
    case "malformed":
      return { code: "PKM401", text: `\`${id}\` is not a valid identifier.` };
    case "not-found":
      return { code: "PKM401", text: `No note or fragment has the identifier \`${id}\`.` };
    case "duplicate":
      return { code: "PKM401", text: `The identifier \`${id}\` is ambiguous: it is used more than once.` };
    case "anchor-not-found":
      return { code: "PKM402", text: `The target has no anchor \`${anchor ?? ""}\`.` };
  }
}
