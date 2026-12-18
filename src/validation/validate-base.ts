import {
  diagnostic,
  type Diagnostic,
  type DiagnosticCode,
  type Range,
} from "../domain/diagnostic.ts";
import type { FileStore, IndexStore } from "../domain/stores.ts";
import { components } from "../graph/components.ts";
import { includedNotes } from "../resolution/manifest.ts";
import { Resolver } from "../resolution/resolver.ts";

/** Diagnostics of every file of the base, by path, including those of the parser. */
export async function validateBase(
  index: Pick<IndexStore, "notes" | "citations" | "diagnostics">,
  files: Pick<FileStore, "stat">,
): Promise<Map<string, Diagnostic[]>> {
  const result = index.diagnostics();
  const notes = index.notes();
  const citations = new Set(index.citations().map(({ key }) => key));
  const resolver = new Resolver(notes);
  const cycles = components(notes, (note) => includedNotes(note, resolver));

  const resources = new Map<string, Promise<boolean>>();
  const exists = (path: string) => {
    if (!path.startsWith("/")) return Promise.resolve(false);
    let known = resources.get(path);
    if (!known) {
      known = files.stat(path.slice(1)).then(
        (info) => info !== undefined,
        // An unreadable file exists.
        () => true,
      );
      resources.set(path, known);
    }
    return known;
  };

  for (const note of notes) {
    const report = (code: DiagnosticCode, message: string, range: Range) => {
      if (!result.has(note.path)) result.set(note.path, []);
      result.get(note.path)!.push(diagnostic(code, message, range));
    };

    if (resolver.isDuplicated(note.id)) {
      report("PKM405", `The identifier \`${note.id}\` is used more than once.`, note.idRange);
    }
    for (const { uid, uidRange, range } of note.fragments) {
      if (uid !== undefined && resolver.isDuplicated(uid)) {
        report("PKM405", `The identifier \`${uid}\` is used more than once.`, uidRange ?? range);
      }
    }

    for (const project of note.projects) {
      const target = resolver.resolve(project);
      if (!target.found || target.fragment || target.note.type !== "project") {
        const range = note.projectsRange ?? note.idRange;
        report("PKM407", `\`${project}\` is not a note of type \`project\`.`, range);
      }
    }

    for (const reference of note.references) {
      const { kind, range } = reference;
      if (kind === "resource") {
        if (!(await exists(reference.path))) {
          const hint = reference.path.startsWith("/") ? "" : " Its path must start with `/`.";
          report("PKM404", `The resource \`${reference.path}\` does not exist.${hint}`, range);
        }
      } else if (kind === "citation") {
        if (!citations.has(reference.key)) {
          report("PKM404", `The bibliography has no entry \`${reference.key}\`.`, range);
        }
      } else {
        const target = resolver.resolve(reference.id, reference.anchor);
        if (!target.found) {
          const { id, anchor } = reference;
          const [code, message] = {
            malformed: ["PKM401", `\`${id}\` is not a valid identifier.`],
            "not-found": ["PKM401", `No note or fragment has the identifier \`${id}\`.`],
            duplicate: ["PKM401", `The identifier \`${id}\` is ambiguous: it is used more than once.`],
            "anchor-not-found": ["PKM402", `The target has no anchor \`${anchor}\`.`],
          }[target.reason] as [DiagnosticCode, string];
          report(code, message, range);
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
  for (const diagnostics of result.values()) {
    diagnostics.sort((a, b) => a.range.start - b.range.start);
  }
  return result;
}
