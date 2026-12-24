import type { ListQuery } from "../domain/parsed-file.ts";
import type { IndexedNote } from "../domain/stores.ts";

/**
 * Name of a list in the manifest. The package builds the same one from the arguments of
 * `note-list`: see `list-key` in `packages/pkm/src/manifest.typ`.
 */
export function listKey(query: ListQuery): string {
  const escape = (value: string) => value.replaceAll("%", "%25").replaceAll("&", "%26").replaceAll(",", "%2C");
  const filters = (["project", "tag", "type", "status"] as const)
    .filter((name) => query[name].length > 0)
    .map((name) => `${name}=${query[name].map(escape).join(",")}`);
  return [...filters, `sort=${query.sort}`].join("&");
}

/** Notes that match every filter, in order. A filter accepts any of its values. */
export function selectNotes(notes: IndexedNote[], query: ListQuery): IndexedNote[] {
  const tags = query.tag.map((tag) => tag.toLowerCase());
  const accepts = (values: string[], value: string | undefined) =>
    values.length === 0 || (value !== undefined && values.includes(value));
  const selected = notes.filter(
    (note) =>
      accepts(query.type, note.type) &&
      accepts(query.status, note.status) &&
      (tags.length === 0 || note.tags.some((tag) => tags.includes(tag.toLowerCase()))) &&
      (query.project.length === 0 || note.projects.some((project) => query.project.includes(project))),
  );
  // A fixed language: the manifest must not depend on the computer.
  const collator = new Intl.Collator("en", { numeric: true });
  const title = (note: IndexedNote) => note.title ?? note.path;
  const date = ({ created = "", modified = created }: IndexedNote) => (query.sort === "created" ? created : modified);
  return selected.sort((a, b) => {
    // The most recent first, and notes without a date last.
    const byDate = query.sort === "title" || date(a) === date(b) ? 0 : date(a) < date(b) ? 1 : -1;
    return byDate || collator.compare(title(a), title(b)) || (a.path < b.path ? -1 : 1);
  });
}
