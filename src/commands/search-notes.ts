import * as vscode from "vscode";
import type { SearchResult } from "../domain/stores.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { chooseBase } from "./choose-base.ts";

interface ResultItem extends vscode.QuickPickItem {
  path: string;
}

/** Searches notes as the user types, and opens the one chosen. */
export async function searchNotes(bases: BaseRegistry): Promise<void> {
  const base = await chooseBase(bases);
  if (!base) return;
  const picker = vscode.window.createQuickPick<ResultItem>();
  picker.title = "Search Notes";
  picker.placeholder = "Words, and filters such as type:concept, status:draft, tag:kernels or project:bridge";
  // Not in the public types: without it, VSCode sorts results by label and loses their ranking.
  (picker as { sortByLabel?: boolean }).sortByLabel = false;
  const search = () => {
    picker.items = base.workspace.search.query(picker.value).map(toItem);
  };
  search();
  picker.onDidChangeValue(search);
  picker.onDidAccept(() => {
    const [item] = picker.selectedItems;
    picker.hide();
    if (item) void vscode.window.showTextDocument(vscode.Uri.joinPath(base.folder, item.path));
  });
  picker.onDidHide(() => picker.dispose());
  picker.show();
}

function toItem({ path, title, type, excerpt }: SearchResult): ResultItem {
  return {
    path,
    label: title ?? path,
    description: [type, path].filter((part) => part !== undefined).join(" · "),
    detail: excerpt.text,
    // The engine has already filtered the results, in particular by content.
    alwaysShow: true,
  };
}
