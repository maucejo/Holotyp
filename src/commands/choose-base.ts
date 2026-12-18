import * as vscode from "vscode";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

/** The base of the active file, or the only one, or the one chosen by the user. */
export async function chooseBase(bases: BaseRegistry): Promise<BaseController | undefined> {
  const active = vscode.window.activeTextEditor?.document.uri;
  const located = active && (await bases.locate(active));
  if (located) return located.base;
  const all = await bases.all();
  if (all.length === 0) {
    const initialize = "Initialize Knowledge Base";
    const choice = await vscode.window.showWarningMessage(
      "No knowledge base is open.",
      initialize,
    );
    if (choice === initialize) await vscode.commands.executeCommand("holotyp.initialize");
    return undefined;
  }
  if (all.length === 1) return all[0];
  const choice = await vscode.window.showQuickPick(
    all.map((base) => ({ label: vscode.workspace.asRelativePath(base.folder), base })),
    { placeHolder: "Knowledge base" },
  );
  return choice?.base;
}
