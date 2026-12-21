import * as vscode from "vscode";
import type { InclusionItem } from "../application/composition-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import { ActiveNoteView } from "./active-note-view.ts";

type Direction = "includes" | "includedIn";

type Item =
  | { kind: "group"; direction: Direction; base: BaseController; inclusions: InclusionItem[]; path: string }
  | {
      kind: "inclusion";
      direction: Direction;
      base: BaseController;
      inclusion: InclusionItem;
      /** Notes that lead to this one: a cycle stops there. */
      ancestors: string[];
    };

/** What the note of the active editor includes, and the documents that include it. */
export class DependenciesView extends ActiveNoteView<Item> {
  protected readonly noNote = vscode.l10n.t("Open a note to see what it includes.");

  protected async rootsOf(base: BaseController, path: string): Promise<{ items: Item[]; message?: string }> {
    const { composition } = base.workspace;
    const items = (["includes", "includedIn"] as const)
      .map((direction) => ({
        kind: "group" as const, direction, base, path, inclusions: composition[direction](path),
      }))
      .filter(({ inclusions }) => inclusions.length > 0);
    return items.length > 0
      ? { items }
      : { items, message: vscode.l10n.t("This note includes no other note, and no document includes it.") };
  }

  protected childrenOf(item: Item): Item[] {
    const { base, direction } = item;
    const [inclusions, ancestors] =
      item.kind === "group"
        ? [item.inclusions, [item.path]]
        : [this.#next(item), [...item.ancestors, item.inclusion.path]];
    return inclusions.map((inclusion) => ({ kind: "inclusion", direction, base, inclusion, ancestors }));
  }

  getTreeItem(item: Item): vscode.TreeItem {
    const { Collapsed, Expanded, None } = vscode.TreeItemCollapsibleState;
    if (item.kind === "group") {
      const label =
        item.direction === "includes" ? vscode.l10n.t("Includes") : vscode.l10n.t("Included in");
      const result = new vscode.TreeItem(label, Expanded);
      result.description = String(item.inclusions.length);
      return result;
    }
    const { path, title, part, range } = item.inclusion;
    const result = new vscode.TreeItem(title, this.#next(item).length > 0 ? Collapsed : None);
    result.description = part ?? "";
    result.tooltip = part === undefined ? path : `${path}\n\n${part}`;
    result.iconPath = new vscode.ThemeIcon("note");
    result.command = {
      command: "holotyp.openAt",
      title: "Open",
      arguments: [
        vscode.Uri.joinPath(item.base.folder, path),
        // The start of an included part is more useful than its selection.
        item.direction === "includes" ? { start: range?.start ?? 0, end: range?.start ?? 0 } : range,
      ],
    };
    return result;
  }

  #next({ base, direction, inclusion, ancestors }: Extract<Item, { kind: "inclusion" }>): InclusionItem[] {
    if (ancestors.includes(inclusion.path)) return [];
    return base.workspace.composition[direction](inclusion.path, inclusion.range);
  }
}
