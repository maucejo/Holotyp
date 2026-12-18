import * as vscode from "vscode";

/** Column of a visible text editor, so as not to open a file in place of a preview. */
export function textColumn(): vscode.ViewColumn | undefined {
  return vscode.window.visibleTextEditors.find(
    ({ document, viewColumn }) => viewColumn !== undefined && document.uri.scheme === "file",
  )?.viewColumn;
}
