import * as vscode from "vscode";
import { initializeBase } from "../application/initialize-base.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

/** Makes a folder of the window a knowledge base, without modifying existing files. */
export async function initialize(bases: BaseRegistry, baseFiles: vscode.Uri): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) {
    const open = "Open Folder";
    const choice = await vscode.window.showInformationMessage(
      "Open the folder that will contain your knowledge base first.",
      open,
    );
    if (choice === open) await vscode.commands.executeCommand("vscode.openFolder");
    return;
  }
  const folder =
    folders.length === 1
      ? folders[0]
      : await vscode.window.showWorkspaceFolderPick({
          placeHolder: "Folder that will contain the knowledge base",
        });
  if (!folder) return;

  const created = await initializeBase(folder.uri.fsPath, baseFiles.fsPath, vscode.env.language);
  const base = await bases.open(folder.uri);
  if (!base) return; // The error has already been displayed.
  void vscode.window.showInformationMessage(
    created.length > 0
      ? `Knowledge base initialized in ${folder.name} (${created.length} files created).`
      : `${folder.name} is already a complete knowledge base.`,
  );
}
