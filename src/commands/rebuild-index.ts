import * as vscode from "vscode";
import type { BaseRegistry } from "../extension/base-registry.ts";

export async function rebuildIndex(bases: BaseRegistry): Promise<void> {
  const open = await bases.all();
  if (open.length === 0) {
    void vscode.window.showWarningMessage("No knowledge base is open.");
    return;
  }
  await Promise.all(open.map((base) => base.rebuild()));
}
