import * as vscode from "vscode";
import type { IncomingReference } from "../application/link-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import { positionsIn } from "../extension/positions.ts";
import { ActiveNoteView } from "./active-note-view.ts";

type Item =
  | { kind: "group"; label: string; base: BaseController; references: IncomingReference[] }
  | { kind: "reference"; base: BaseController; reference: IncomingReference };

/** References to the note of the active editor, from the other notes. */
export class BacklinksView extends ActiveNoteView<Item> {
  protected readonly noNote = vscode.l10n.t("Open a note to see what refers to it.");

  protected async rootsOf(base: BaseController, path: string): Promise<{ items: Item[]; message?: string }> {
    const { relations, backlinks, inclusions } = await base.workspace.links.incoming(path);
    const groups = [
      { kind: "group", base, label: vscode.l10n.t("Relations"), references: relations },
      { kind: "group", base, label: vscode.l10n.t("Links"), references: backlinks },
      { kind: "group", base, label: vscode.l10n.t("Inclusions"), references: inclusions },
    ] satisfies Item[];
    const items = groups.filter(({ references }) => references.length > 0);
    return items.length > 0
      ? { items }
      : { items, message: vscode.l10n.t("No other note refers to this one.") };
  }

  protected childrenOf(item: Item): Item[] {
    if (item.kind === "reference") return [];
    const { base, references } = item;
    return references.map((reference) => ({ kind: "reference", base, reference }));
  }

  getTreeItem(item: Item): vscode.TreeItem {
    if (item.kind === "group") {
      const result = new vscode.TreeItem(item.label, vscode.TreeItemCollapsibleState.Expanded);
      result.description = String(item.references.length);
      return result;
    }
    const { path, title, excerpt, range } = item.reference;
    const result = new vscode.TreeItem(title);
    result.description = excerpt;
    result.tooltip = `${path}\n\n${excerpt}`;
    result.iconPath = new vscode.ThemeIcon("note");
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
