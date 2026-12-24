import * as vscode from "vscode";
import type { IncomingReference } from "../application/link-service.ts";
import type { IndexedNote } from "../domain/stores.ts";
import type { BaseController } from "../extension/base-controller.ts";
import { positionsIn } from "../extension/positions.ts";
import { ActiveNoteView } from "./active-note-view.ts";

export type BacklinksItem =
  | {
      kind: "group"; label: string; base: BaseController; references: IncomingReference[];
      /** Note mentioned by the references, which are not links. */
      mentioned?: IndexedNote;
      hasMore?: boolean;
    }
  | { kind: "reference"; base: BaseController; reference: IncomingReference; mentioned?: IndexedNote };
type Item = BacklinksItem;

/** References to the note of the active editor, from the other notes. */
export class BacklinksView extends ActiveNoteView<Item> {
  protected readonly noNote = vscode.l10n.t("Open a note to see what refers to it.");

  protected async rootsOf(base: BaseController, path: string): Promise<{ items: Item[]; message?: string }> {
    const { relations, backlinks, inclusions } = await base.workspace.links.incoming(path);
    const mentions = await base.workspace.suggestions.mentionedIn(path);
    const mentioned = base.workspace.notes.get(path);
    const groups: Extract<Item, { kind: "group" }>[] = [
      { kind: "group", base, label: vscode.l10n.t("Relations"), references: relations },
      { kind: "group", base, label: vscode.l10n.t("Links"), references: backlinks },
      { kind: "group", base, label: vscode.l10n.t("Inclusions"), references: inclusions },
      {
        kind: "group", base, label: vscode.l10n.t("Unlinked mentions"),
        references: mentions.references, hasMore: mentions.hasMore, ...(mentioned && { mentioned }),
      },
    ];
    const items = groups.filter(({ references }) => references.length > 0);
    return items.length > 0
      ? { items }
      : { items, message: vscode.l10n.t("No other note refers to this one.") };
  }

  protected childrenOf(item: Item): Item[] {
    if (item.kind === "reference") return [];
    const { base, references, mentioned } = item;
    return references.map((reference) => ({ kind: "reference", base, reference, ...(mentioned && { mentioned }) }));
  }

  getTreeItem(item: Item): vscode.TreeItem {
    if (item.kind === "group") {
      const result = new vscode.TreeItem(
        item.label,
        // These are only suggestions: what refers to the note comes first.
        item.mentioned ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded,
      );
      result.description = `${item.references.length}${item.hasMore ? "+" : ""}`;
      return result;
    }
    const { path, title, excerpt, range } = item.reference;
    const result = new vscode.TreeItem(title);
    result.description = excerpt;
    result.tooltip = `${path}\n\n${excerpt}`;
    result.iconPath = new vscode.ThemeIcon("note");
    if (item.mentioned) result.contextValue = "mention";
    const uri = vscode.Uri.joinPath(item.base.folder, path);
    result.command = { command: "holotyp.openAt", title: "Open", arguments: [uri, range] };
    return result;
  }
}

/** Opens a file at the position of an offset of its saved content. */
export async function openAt(
  uri: vscode.Uri,
  range: { start: number; end: number },
  viewColumn?: vscode.ViewColumn,
): Promise<void> {
  const source = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  const positionAt = positionsIn(source);
  const [start, end] = [positionAt(range.start), positionAt(range.end)];
  await vscode.window.showTextDocument(uri, {
    selection: new vscode.Range(start.line, start.character, end.line, end.character),
    ...(viewColumn !== undefined && { viewColumn }),
  });
}
