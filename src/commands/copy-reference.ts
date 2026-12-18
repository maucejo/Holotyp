import * as vscode from "vscode";
import type { IndexedNote } from "../domain/stores.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

/** Copies a reference to a note, or to that of the active editor. */
export async function copyReference(bases: BaseRegistry, selected?: IndexedNote): Promise<void> {
  const active = vscode.window.activeTextEditor?.document.uri;
  const located = selected || !active ? undefined : await bases.locate(active);
  const note = selected ?? located?.base.workspace.notes.get(located.path);
  if (!note) {
    void vscode.window.showWarningMessage(
      "Open or select a note to copy a reference to it.",
    );
    return;
  }
  await vscode.env.clipboard.writeText(`#note-ref("${note.id}")`);
  vscode.window.setStatusBarMessage(
    `Reference to ${note.title ?? note.path} copied`,
    3000,
  );
}
