import * as vscode from "vscode";
import type { InclusionItem } from "../application/composition-service.ts";
import type { DocumentReview, OutdatedPart } from "../application/review-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import { ActiveNoteView } from "./active-note-view.ts";
import { displayDate } from "./task-texts.ts";

type Direction = "includes" | "includedIn";

interface Shared {
  base: BaseController;
  direction: Direction;
  /** State of the active document, if it has been marked as reviewed. */
  review?: DocumentReview;
}

export type DependenciesItem = Shared & (
  | { kind: "group"; inclusions: InclusionItem[]; path: string }
  | {
      kind: "inclusion";
      inclusion: InclusionItem;
      /** Notes that lead to this one: a cycle stops there. */
      ancestors: string[];
    }
);

/** What the note of the active editor includes, and the documents that include it. */
export class DependenciesView extends ActiveNoteView<DependenciesItem> {
  protected readonly noNote = vscode.l10n.t("Open a note to see what it includes.");

  protected async rootsOf(base: BaseController, path: string): Promise<{ items: DependenciesItem[]; message?: string }> {
    const { composition, reviews } = base.workspace;
    const review = await reviews.status(path);
    const items = (["includes", "includedIn"] as const)
      .map((direction) => ({
        kind: "group" as const, direction, base, path, inclusions: composition[direction](path),
        ...(review && direction === "includes" && { review }),
      }))
      .filter(({ inclusions }) => inclusions.length > 0);
    if (items.length === 0) {
      return { items, message: vscode.l10n.t("This note includes no other note, and no document includes it.") };
    }
    return review ? { items, message: vscode.l10n.t("Reviewed on {0}", displayDate(review.reviewed)) } : { items };
  }

  protected childrenOf(item: DependenciesItem): DependenciesItem[] {
    const { base, direction, review } = item;
    const [inclusions, ancestors] =
      item.kind === "group"
        ? [item.inclusions, [item.path]]
        : [this.#next(item), [...item.ancestors, item.inclusion.path]];
    return inclusions.map((inclusion) => ({
      kind: "inclusion", direction, base, inclusion, ancestors, ...(review && { review }),
    }));
  }

  getTreeItem(item: DependenciesItem): vscode.TreeItem {
    const { Collapsed, Expanded, None } = vscode.TreeItemCollapsibleState;
    if (item.kind === "group") {
      const label =
        item.direction === "includes" ? vscode.l10n.t("Includes") : vscode.l10n.t("Included in");
      const result = new vscode.TreeItem(label, Expanded);
      const outdated = item.review?.outdated.length ?? 0;
      result.description = [
        String(item.inclusions.length),
        ...(outdated > 0 ? [vscode.l10n.t("To review: {0}", outdated)] : []),
      ].join(" · ");
      return result;
    }
    const { path, title, part, range } = item.inclusion;
    const children = this.childrenOf(item);
    // A change must be visible without having to look for it.
    const hasChanges = (item.review?.outdated.length ?? 0) > 0 && children.some((child) => this.#leadsToOutdated(child));
    const state = children.length === 0 ? None : hasChanges ? Expanded : Collapsed;
    const result = new vscode.TreeItem(title, state);
    const outdated = outdatedPart(item);
    const change = outdated && stateLabel(outdated);
    result.description = [change, part].filter((text) => text).join(" · ");
    result.tooltip = [path, part, change].filter((text) => text).join("\n\n");
    result.iconPath = outdated
      ? new vscode.ThemeIcon(
          outdated.state === "changed" ? "diff-modified" : "diff-added",
          new vscode.ThemeColor("list.warningForeground"),
        )
      : new vscode.ThemeIcon("note");
    if (outdated?.state === "changed" && item.review?.commit !== undefined) result.contextValue = "changed";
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

  #leadsToOutdated(item: DependenciesItem): boolean {
    return outdatedPart(item) !== undefined || this.childrenOf(item).some((child) => this.#leadsToOutdated(child));
  }

  #next({ base, direction, inclusion, ancestors }: Extract<DependenciesItem, { kind: "inclusion" }>): InclusionItem[] {
    if (ancestors.includes(inclusion.path)) return [];
    return base.workspace.composition[direction](inclusion.path, inclusion.range);
  }
}

function outdatedPart(item: DependenciesItem): OutdatedPart | undefined {
  return item.kind === "inclusion" ? item.review?.outdated.find(({ key }) => key === item.inclusion.key) : undefined;
}

function stateLabel({ state }: OutdatedPart): string {
  return state === "changed" ? vscode.l10n.t("changed since the review") : vscode.l10n.t("added since the review");
}
