import * as vscode from "vscode";
import type { IndexedNote } from "../domain/stores.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import { chooseBase } from "./choose-base.ts";
import { chooseOtherType, otherItem, typeDescriptions } from "./create-note.ts";
import { editNote } from "./edit-note.ts";

/** Records an idea in the inbox without leaving the current work. */
export async function capture(bases: BaseRegistry): Promise<void> {
  const base = await chooseBase(bases);
  if (!base) return;
  const title = await vscode.window.showInputBox({
    title: "Capture an Idea",
    prompt: "It is added to the inbox, to be processed later.",
  });
  if (title === undefined || title.trim() === "") return;
  const { path } = await base.workspace.notes.capture(title);
  const open = "Open";
  // Not awaited: the command is over.
  void vscode.window
    .showInformationMessage(`Added to the inbox: ${title.trim()}`, open)
    .then((choice) => {
      if (choice === open) void vscode.window.showTextDocument(vscode.Uri.joinPath(base.folder, path));
    });
}

/** Turns a capture into another type of note, and moves it out of the inbox. */
export async function processCapture(
  bases: BaseRegistry,
  selected?: { base: BaseController; note: IndexedNote },
): Promise<void> {
  const target = selected ?? (await chooseCapture(bases));
  if (!target) return;
  const { base, note } = target;
  const descriptions = typeDescriptions();
  const choice = await vscode.window.showQuickPick(
    [
      ...["concept", "literature", "project"].map((type) => ({
        label: type,
        description: descriptions[type] ?? "",
      })),
      otherItem,
    ],
    { title: "Process Capture", placeHolder: "New type of the note" },
  );
  if (!choice) return;
  const type = choice.label === otherItem.label
    ? await chooseOtherType(base.workspace.notes.otherTypes(), "Process Capture")
    : choice.label;
  if (type === undefined) return;

  let destination = note.path;
  await editNote(base, note.path, async (source) => {
    const { edit, path } = await base.workspace.notes.convert(note.path, source, type);
    destination = path;
    return [edit];
  });
  const uri = (path: string) => vscode.Uri.joinPath(base.folder, path);
  if (destination !== note.path) {
    // Through the editor, which keeps the open tabs and the history of the file.
    const move = new vscode.WorkspaceEdit();
    move.renameFile(uri(note.path), uri(destination));
    if (!(await vscode.workspace.applyEdit(move))) {
      throw new Error(`${note.path} could not be moved to ${destination}.`);
    }
    await base.refresh([note.path, destination]);
  }
  await vscode.window.showTextDocument(uri(destination), {
    viewColumn: textColumn() ?? vscode.ViewColumn.Active,
  });
}

/** The active note if it is a capture, or the one chosen by the user. */
async function chooseCapture(
  bases: BaseRegistry,
): Promise<{ base: BaseController; note: IndexedNote } | undefined> {
  const active = vscode.window.activeTextEditor?.document.uri;
  const located = active && (await bases.locate(active));
  const note = located?.base.workspace.notes.get(located.path);
  if (located && note?.type === "capture") return { base: located.base, note };

  const base = await chooseBase(bases);
  if (!base) return undefined;
  const captures = base.workspace.notes.list().filter(({ type }) => type === "capture");
  if (captures.length === 0) {
    void vscode.window.showInformationMessage("The inbox is empty.");
    return undefined;
  }
  const choice = await vscode.window.showQuickPick(
    captures.map((item) => ({ label: item.title ?? item.path, description: item.created ?? "", note: item })),
    { title: "Process Capture", placeHolder: "Capture to process" },
  );
  return choice && { base, note: choice.note };
}
