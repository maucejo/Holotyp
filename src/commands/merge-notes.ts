import * as vscode from "vscode";
import { titleOf } from "../application/note-groups.ts";
import type { IndexedNote } from "../domain/stores.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import { toWorkspaceEdit } from "./edit-note.ts";

/** Moves the content of a note, selected or active, into another one, and deletes it. */
export async function mergeNote(
  bases: BaseRegistry,
  selected?: { base: BaseController; note: IndexedNote },
): Promise<void> {
  const target = selected ?? (await activeNote(bases));
  if (!target) {
    void vscode.window.showWarningMessage("Open or select the note to merge into another one.");
    return;
  }
  const { base, note } = target;
  await base.settled();
  const { merge } = base.workspace;
  const choice = await vscode.window.showQuickPick(
    merge.destinations(note.path).map((item) => ({
      label: titleOf(item),
      description: [item.type, item.path].filter((part) => part !== undefined).join(" · "),
      note: item,
    })),
    { title: `Merge “${titleOf(note)}” Into...`, placeHolder: "Note that receives its content", matchOnDescription: true },
  );
  if (!choice) return;
  const destination = choice.note;

  const documents = new Map<string, { document: vscode.TextDocument; version: number }>();
  const uriOf = (path: string) => vscode.Uri.joinPath(base.folder, path);
  const { files, anchor, warnings } = await merge.plan(note.path, destination.path, async (path) => {
    const document = await vscode.workspace.openTextDocument(uriOf(path));
    documents.set(path, { document, version: document.version });
    return document.getText();
  });
  // Saving a note must not save what the user has not finished.
  const unsaved = [note.path, ...files.keys()].filter((path) => documents.get(path)!.document.isDirty);
  if (unsaved.length > 0) throw new Error(`Save these notes first: ${unsaved.join(", ")}.`);

  const others = files.size - 1;
  const action = "Merge";
  const accepted = await vscode.window.showWarningMessage(
    `Merge “${titleOf(note)}” into “${titleOf(destination)}”?`,
    {
      modal: true,
      detail: [
        `${note.path} will be deleted.`,
        ...(others > 0 ? [`Other notes that refer to it and will be modified: ${others}.`] : []),
        ...warnings,
      ].join("\n\n"),
    },
    action,
  );
  if (accepted !== action) return;

  const edit = new vscode.WorkspaceEdit();
  for (const [path, text] of files) {
    const { document } = documents.get(path)!;
    edit.set(document.uri, toWorkspaceEdit(document, [difference(document.getText(), text)]).get(document.uri));
  }
  const hasChanged = [...documents.values()].some(({ document, version }) => document.version !== version);
  if (hasChanged) throw new Error("A note has changed in the meantime: nothing has been merged.");
  if (!(await vscode.workspace.applyEdit(edit))) throw new Error("The notes could not be modified.");
  for (const path of files.keys()) {
    if (!(await documents.get(path)!.document.save())) {
      throw new Error(`${path} could not be saved. ${note.path} has not been deleted.`);
    }
  }
  // Last, once its content is saved elsewhere. Through the editor, which uses the trash.
  const deletion = new vscode.WorkspaceEdit();
  deletion.deleteFile(uriOf(note.path));
  const isDeleted = await vscode.workspace.applyEdit(deletion);
  await base.refresh([note.path, ...files.keys()]);
  if (!isDeleted) throw new Error(`The notes are merged, but ${note.path} could not be deleted.`);

  const { document } = documents.get(destination.path)!;
  const section = base.workspace.notes.get(destination.path)?.sections.find((item) => item.anchor === anchor && anchor);
  const position = document.positionAt(section?.range.start ?? 0);
  await vscode.window.showTextDocument(document, {
    selection: new vscode.Range(position, position),
    viewColumn: textColumn() ?? vscode.ViewColumn.Active,
  });
}

async function activeNote(bases: BaseRegistry): Promise<{ base: BaseController; note: IndexedNote } | undefined> {
  const active = vscode.window.activeTextEditor?.document.uri;
  const located = active && (await bases.locate(active));
  const note = located?.base.workspace.notes.get(located.path);
  return located && note && { base: located.base, note };
}

/** Smallest replacement that turns a text into another one, which keeps the cursors elsewhere. */
function difference(before: string, after: string): { start: number; end: number; text: string } {
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) start++;
  let common = 0;
  while (common < shortest - start && before.at(-1 - common) === after.at(-1 - common)) common++;
  return { start, end: before.length - common, text: after.slice(start, after.length - common) };
}
