import * as vscode from "vscode";
import type { Replacement } from "../application/split-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { chooseOtherType, otherItem, typeDescriptions } from "./create-note.ts";
import { toWorkspaceEdit } from "./edit-note.ts";

const title = "Extract Selection to Note";

/** Moves the selection to a new note, and leaves a reference to it or its inclusion. */
export async function extractNote(bases: BaseRegistry): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const { document } = editor ?? {};
  const located = document?.uri.path.endsWith(".typ") ? await bases.locate(document.uri) : undefined;
  if (!editor || !document || !located || editor.selection.isEmpty) {
    void vscode.window.showWarningMessage("Select the text of a note to move to a new one.");
    return;
  }
  const { base, path } = located;
  await base.settled();
  const { split, notes } = base.workspace;
  const { version } = document;
  const source = document.getText();
  const selection = split.select(source, path, {
    start: document.offsetAt(editor.selection.start),
    end: document.offsetAt(editor.selection.end),
  });

  if (selection.warnings.length > 0) {
    const proceed = "Extract Anyway";
    const choice = await vscode.window.showWarningMessage(
      "Something will have to be corrected by hand after this extraction.",
      { modal: true, detail: selection.warnings.join("\n") },
      proceed,
    );
    if (choice !== proceed) return;
  }
  const name = await vscode.window.showInputBox({
    title,
    prompt: "Title of the new note",
    value: selection.title ?? "",
    validateInput: (value) => (value.trim() === "" ? "A note must have a title." : undefined),
  });
  if (name === undefined) return;
  const type = await chooseType(base);
  if (type === undefined) return;
  const replacement = selection.isInline ? "reference" : await chooseReplacement();
  if (!replacement) return;

  // Nothing is created if the selection may no longer be the same.
  if (document.version !== version) throw new Error("The note has changed in the meantime. Select the text again.");
  const created = await split.extract(source, selection, { title: name, kind: await notes.kindOf(type), replacement });
  if (document.version !== version || !(await vscode.workspace.applyEdit(toWorkspaceEdit(document, [created.edit])))) {
    throw new Error(`${created.path} has been created, but the selection could not be replaced.`);
  }
  const open = "Open";
  // Not awaited: the command is over.
  void vscode.window.showInformationMessage(`Note created: ${name.trim()}`, open).then((choice) => {
    if (choice === open) void vscode.window.showTextDocument(vscode.Uri.joinPath(base.folder, created.path));
  });
}

async function chooseType(base: BaseController): Promise<string | undefined> {
  const descriptions = typeDescriptions();
  const choice = await vscode.window.showQuickPick(
    [
      ...["concept", "literature", "project"].map((type) => ({ label: type, description: descriptions[type] ?? "" })),
      otherItem,
    ],
    { title, placeHolder: "Type of the new note" },
  );
  return choice?.label === otherItem.label ? chooseOtherType(base.workspace.notes.otherTypes(), title) : choice?.label;
}

async function chooseReplacement(): Promise<Replacement | undefined> {
  const items: (vscode.QuickPickItem & { replacement: Replacement })[] = [
    { label: "Leave a reference", detail: "The title of the new note, as a link.", replacement: "reference" },
    { label: "Include the new note", detail: "The text remains in the compiled document.", replacement: "inclusion" },
  ];
  return (await vscode.window.showQuickPick(items, { title, placeHolder: "In place of the selection" }))?.replacement;
}
