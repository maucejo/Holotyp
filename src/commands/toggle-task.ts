import * as vscode from "vscode";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { toWorkspaceEdit } from "./edit-note.ts";

/** Checks or unchecks the task at the cursor. The file is not saved, as for any other edit. */
export async function toggleTask(bases: BaseRegistry): Promise<void> {
  const { document, selection } = vscode.window.activeTextEditor ?? {};
  const located = document?.uri.path.endsWith(".typ") ? await bases.locate(document.uri) : undefined;
  if (document && selection && located) {
    const line = document.lineAt(selection.active.line);
    const start = line.range.start.with({ character: line.firstNonWhitespaceCharacterIndex });
    const { tasks } = located.base.workspace;
    const edits = await tasks.toggleAt(document.getText(), document.offsetAt(start));
    if (edits) {
      await vscode.workspace.applyEdit(toWorkspaceEdit(document, edits));
      return;
    }
  }
  void vscode.window.showWarningMessage(
    "Place the cursor on a task, such as “- [ ] Text”.",
  );
}
