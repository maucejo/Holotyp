import * as vscode from "vscode";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import { requireTinymist } from "../extension/tinymist.ts";

const previewCommand = "typst-preview.preview";

/** Displays a compiled note, by default the active one, with the preview of Tinymist. */
export async function previewNote(bases: BaseRegistry, selected?: vscode.Uri): Promise<void> {
  const uri = selected ?? vscode.window.activeTextEditor?.document.uri;
  const located = uri?.path.endsWith(".typ") ? await bases.locate(uri) : undefined;
  if (!uri || !located) {
    void vscode.window.showWarningMessage("Open or select a note to preview it.");
    return;
  }
  if (!(await activateTinymist())) return;
  // The document cannot be compiled without the manifest.
  await located.base.settled();
  // Tinymist previews the active editor.
  await vscode.window.showTextDocument(uri, { viewColumn: textColumn() ?? vscode.ViewColumn.Active });
  await vscode.commands.executeCommand(previewCommand);
}

/** Tinymist is optional: everything but the preview works without it. */
async function activateTinymist(): Promise<boolean> {
  const tinymist = await requireTinymist(
    "The preview requires the Tinymist Typst extension, which is not installed or is disabled.",
  );
  if (!tinymist) return false;
  await tinymist.activate();
  if ((await vscode.commands.getCommands(true)).includes(previewCommand)) return true;
  void vscode.window.showWarningMessage(
    `The preview of Tinymist is disabled: check the setting ${"tinymist.previewFeature"}.`,
  );
  return false;
}
