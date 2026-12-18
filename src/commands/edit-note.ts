import * as vscode from "vscode";
import type { BaseController } from "../extension/base-controller.ts";

interface Edit {
  start: number;
  end: number;
  text: string;
}

/**
 * Modifies a note at the user's request, saves it and updates the index. Refuses a note that
 * has unsaved changes: saving it must not save what the user has not finished.
 */
export async function editNote(
  base: BaseController,
  path: string,
  edits: (source: string) => Edit[] | Promise<Edit[]>,
): Promise<void> {
  const uri = vscode.Uri.joinPath(base.folder, path);
  const document = await vscode.workspace.openTextDocument(uri);
  const version = document.version;
  const changes = await edits(document.getText());
  if (document.isDirty) throw new Error(`Save ${path} first: it must be modified.`);
  const edit = toWorkspaceEdit(document, changes);
  if (document.version !== version || !(await vscode.workspace.applyEdit(edit)) || !(await document.save())) {
    throw new Error(`${path} could not be modified.`);
  }
  await base.refresh([path]);
}

export function toWorkspaceEdit(document: vscode.TextDocument, edits: Edit[]): vscode.WorkspaceEdit {
  const result = new vscode.WorkspaceEdit();
  for (const { start, end, text } of edits) {
    result.replace(document.uri, new vscode.Range(document.positionAt(start), document.positionAt(end)), text);
  }
  return result;
}
