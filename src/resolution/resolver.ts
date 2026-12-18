import { isUuid } from "../domain/identifiers.ts";
import type { Fragment, Section } from "../domain/parsed-file.ts";
import type { IndexedNote } from "../domain/stores.ts";

export type Resolution =
  | { found: true; note: IndexedNote; section?: Section; fragment?: Fragment }
  | { found: false; reason: "malformed" | "not-found" | "duplicate" | "anchor-not-found" };

type Owner = { note: IndexedNote; fragment?: Fragment };

/** Resolves identifiers among the indexed notes. */
export class Resolver {
  /** Notes and fragments by global identifier: more than one is a conflict. */
  readonly #owners = new Map<string, Owner[]>();

  constructor(notes: Iterable<IndexedNote>) {
    for (const note of notes) {
      this.#add(note.id, { note });
      for (const fragment of note.fragments) {
        if (fragment.uid !== undefined) this.#add(fragment.uid, { note, fragment });
      }
    }
  }

  resolve(id: string, anchor?: string): Resolution {
    if (!isUuid(id)) return { found: false, reason: "malformed" };
    const [owner, other] = this.#owners.get(id) ?? [];
    if (!owner) return { found: false, reason: "not-found" };
    if (other) return { found: false, reason: "duplicate" };
    if (anchor === undefined) return { found: true, ...owner };
    if (!owner.fragment) {
      const section = owner.note.sections.find((item) => item.anchor === anchor);
      if (section) return { found: true, note: owner.note, section };
      const fragment = owner.note.fragments.find((item) => item.anchor === anchor);
      if (fragment) return { found: true, note: owner.note, fragment };
    }
    return { found: false, reason: "anchor-not-found" };
  }

  isDuplicated(id: string): boolean {
    return (this.#owners.get(id)?.length ?? 0) > 1;
  }

  #add(id: string, owner: Owner): void {
    const owners = this.#owners.get(id);
    if (owners) owners.push(owner);
    else this.#owners.set(id, [owner]);
  }
}
