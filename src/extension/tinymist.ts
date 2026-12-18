import * as vscode from "vscode";

const tinymistId = "myriad-dreamin.tinymist";

/** Tinymist, which is optional, or `undefined` if it is not installed or is disabled. */
export function findTinymist(): vscode.Extension<unknown> | undefined {
  return vscode.extensions.getExtension(tinymistId);
}

/** Tinymist, after offering to install it if necessary. `reason` says what requires it. */
export async function requireTinymist(reason: string): Promise<vscode.Extension<unknown> | undefined> {
  const installed = findTinymist();
  if (installed) return installed;
  const install = "Install Tinymist";
  if ((await vscode.window.showWarningMessage(reason, install)) !== install) return undefined;
  await vscode.commands.executeCommand("workbench.extensions.installExtension", tinymistId);
  const tinymist = findTinymist();
  if (!tinymist) {
    void vscode.window.showWarningMessage(
      "Tinymist is not available yet: enable it or reload the window.",
    );
  }
  return tinymist;
}
