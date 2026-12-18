import * as vscode from "vscode";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import { chooseBase } from "./choose-base.ts";

/** Opens today's daily note, creating it if necessary. */
export async function openDailyNote(bases: BaseRegistry): Promise<void> {
  const base = await chooseBase(bases);
  if (!base) return;
  await base.settled();
  const { path } = await base.workspace.notes.daily();
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(base.folder, path));
  const end = document.lineAt(document.lineCount - 1).range.end;
  await vscode.window.showTextDocument(document, {
    selection: new vscode.Range(end, end),
    viewColumn: textColumn() ?? vscode.ViewColumn.Active,
  });
}
