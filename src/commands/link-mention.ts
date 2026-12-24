import type { IndexedNote } from "../domain/stores.ts";
import type { BaseController } from "../extension/base-controller.ts";
import { editNote } from "./edit-note.ts";

/** Turns the first mention of a note, in another one, into a link. */
export async function linkMention(base: BaseController, path: string, target: IndexedNote): Promise<void> {
  const { suggestions } = base.workspace;
  await editNote(base, path, (source) => {
    // Looked for again: the note may have changed since the view was displayed.
    const mention = suggestions.mentions(source, path).find(({ notes }) => notes.some(({ id }) => id === target.id));
    const edit = mention && suggestions.link(source, mention.range, target);
    if (!edit) throw new Error(`${path} no longer mentions this note, or already refers to it.`);
    return [edit];
  });
}
