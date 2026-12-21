import { isMap, isScalar, parseDocument } from "yaml";
import type { FileEntry } from "./entries.ts";

// Hayagriva is the YAML format of the bibliographies of Typst: each key of the top-level mapping
// is an entry. See https://github.com/typst/hayagriva/blob/main/docs/file-format.md.

/** Fields of which an entry has at least one: other YAML files, such as data, give no entry. */
const entryFields = ["type", "title", "author", "editor", "date", "parent"];

/**
 * Entries of a Hayagriva file, in order. Entries that are not mappings with one of the usual
 * fields are skipped, so that other YAML files of the base are not taken for bibliographies.
 */
export function hayagrivaEntries(source: string): FileEntry[] {
  // A syntax error leaves the entries read before it.
  const { contents } = parseDocument(source, { uniqueKeys: false, prettyErrors: false });
  if (!isMap(contents)) return [];
  return contents.items.flatMap(({ key, value }) => {
    const name = isScalar(key) ? text(key.value) : undefined;
    if (name === undefined || !isMap(value) || !key.range || !value.range) return [];
    const fields = value.toJSON() as Record<string, unknown>;
    if (!entryFields.some((field) => field in fields)) return [];
    return [{ key: name, ...describe(fields), start: key.range[0], end: value.range[1] }];
  });
}

function describe(fields: Record<string, unknown>): Omit<FileEntry, "key" | "start" | "end"> {
  const parent = parents(fields)[0];
  const title = formattable(fields.title);
  const authors = people(fields.author) ?? people(fields.editor) ?? (parent && people(parent.author ?? parent.editor));
  const year = /\d{4}/.exec(text(fields.date) ?? text(parent?.date) ?? "")?.[0];
  return {
    type: text(fields.type)?.toLowerCase() ?? "misc",
    ...(title !== undefined && { title }),
    authors: authors ?? [],
    ...(year !== undefined && { year }),
  };
}

function parents({ parent }: Record<string, unknown>): Record<string, unknown>[] {
  return (Array.isArray(parent) ? parent : [parent]).filter(
    (item): item is Record<string, unknown> => typeof item === "object" && item !== null,
  );
}

/** A string, or a mapping with its `value`. */
function formattable(value: unknown): string | undefined {
  const result = typeof value === "object" && value !== null && !Array.isArray(value)
    ? text((value as Record<string, unknown>).value)
    : text(value);
  return result?.replace(/\s+/g, " ").trim() || undefined;
}

/** Family names of a person or a list of persons. */
function people(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  const names = (Array.isArray(value) ? value : [value]).map(familyName).filter((name) => name !== "");
  return names.length > 0 ? names : undefined;
}

/** `Family, Given`, `prefix Family, Given`, or a mapping with `name` and `prefix`. */
function familyName(person: unknown): string {
  if (typeof person === "object" && person !== null) {
    const { name, prefix } = person as Record<string, unknown>;
    return [text(prefix), text(name)].filter(Boolean).join(" ");
  }
  return (text(person) ?? "").split(",")[0]!.trim();
}

function text(value: unknown): string | undefined {
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}
