import * as vscode from "vscode";
import { openAt } from "../views/backlinks.ts";
import type { BaseRegistry } from "./base-registry.ts";
import { textColumn } from "./text-column.ts";

/**
 * Opens `vscode://holotyp.holotyp/note/<id>#<anchor>`, the links that `/pkm.typ` gives to
 * references in compiled documents. They contain an identifier, never a path.
 */
export async function openNoteUri(bases: BaseRegistry, uri: vscode.Uri): Promise<void> {
  const id = /^\/note\/([^/]+)$/.exec(uri.path)?.[1];
  if (id === undefined) throw new Error(`Unknown link: ${uri.toString()}`);
  for (const base of await bases.all()) {
    // The link may have started the extension: wait for the index.
    await base.settled();
    const target = base.workspace.links.resolve(id, uri.fragment || undefined);
    if (!target.found) continue;
    const start = (target.section ?? target.fragment)?.range.start ?? 0;
    // Next to the preview that contains the link, rather than in its place.
    const file = vscode.Uri.joinPath(base.folder, target.note.path);
    await openAt(file, { start, end: start }, textColumn());
    return;
  }
  throw new Error("The note of this link is not in the knowledge bases open in this window.");
}
