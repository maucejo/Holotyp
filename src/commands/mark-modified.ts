import * as vscode from "vscode";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { toWorkspaceEdit } from "./edit-note.ts";

/** Writes today's date as the modification date of the active note, without saving it. */
export async function markModified(bases: BaseRegistry): Promise<void> {
  const document = vscode.window.activeTextEditor?.document;
  const located = document?.uri.path.endsWith(".typ") ? await bases.locate(document.uri) : undefined;
  const edit = document && located?.base.workspace.notes.markModified(document.getText());
  if (!document || !edit) {
    void vscode.window.showWarningMessage("Open a note to change its modification date.");
    return;
  }
  await vscode.workspace.applyEdit(toWorkspaceEdit(document, [edit]));
}
