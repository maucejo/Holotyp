import type { BibliographyEntry, IndexedNote } from "../domain/stores.ts";
import { Resolver } from "./resolver.ts";

export const manifestPath = ".pkm/manifest.json";

/** See § 2 of the package specification. */
export interface Manifest {
  version: 1;
  notes: Record<string, ManifestNote>;
  fragments: Record<string, { note: string; anchor: string }>;
  citations: string[];
}

interface ManifestNote {
  path: string;
  title: string;
  type?: string;
  status?: string;
  tags: string[];
  aliases: string[];
  anchors: Record<string, ManifestAnchor>;
  includes: string[];
}

type ManifestAnchor = { kind: "section"; title: string } | { kind: "fragment" };

/** Content of the manifest. The same index always gives the same result. */
export function buildManifest(notes: IndexedNote[], citations: Pick<BibliographyEntry, "key">[]): Manifest {
  const resolver = new Resolver(notes);
  const unique = notes.filter((note) => !resolver.isDuplicated(note.id));
  return {
    version: 1,
    notes: sorted(
      unique.map((note) => [
        note.id,
        {
          path: note.path,
          title: note.title ?? note.path.split("/").at(-1)!.replace(/\.typ$/, ""),
          ...(note.type !== undefined && { type: note.type }),
          ...(note.status !== undefined && { status: note.status }),
          tags: note.tags,
          aliases: note.aliases,
          anchors: sorted<ManifestAnchor>([
            ...note.sections.flatMap(({ anchor, title }) =>
              anchor === undefined ? [] : [[anchor, { kind: "section", title }] as const],
            ),
            ...note.fragments.map(({ anchor }) => [anchor, { kind: "fragment" }] as const),
          ]),
          includes: includedNotes(note, resolver).map(({ id }) => id).sort(),
        },
      ]),
    ),
    fragments: sorted(
      unique.flatMap((note) =>
        note.fragments.flatMap(({ uid, anchor }) =>
          uid === undefined || resolver.isDuplicated(uid) ? [] : [[uid, { note: note.id, anchor }]],
        ),
      ),
    ),
    citations: citations.map(({ key }) => key).sort(),
  };
}

/** Notes that are the direct targets of inclusions, without repetition. */
export function includedNotes(note: IndexedNote, resolver: Resolver): IndexedNote[] {
  const included = new Set<IndexedNote>();
  for (const reference of note.references) {
    if (reference.kind !== "transclude" && reference.kind !== "embed") continue;
    const target = resolver.resolve(reference.id, reference.anchor);
    if (target.found) included.add(target.note);
  }
  return [...included];
}

function sorted<T>(entries: (readonly [string, T])[]): Record<string, T> {
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
