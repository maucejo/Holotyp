import * as vscode from "vscode";
import type { LinkSuggestion } from "../application/suggestion-service.ts";
import { titleOf } from "../application/note-groups.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

/** Suggests notes close to the active one, and inserts a reference to the one chosen. */
export async function suggestLinks(bases: BaseRegistry): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const { document } = editor ?? {};
  const located = document?.uri.path.endsWith(".typ") ? await bases.locate(document.uri) : undefined;
  if (!editor || !document || !located) {
    void vscode.window.showWarningMessage("Open a note to look for the notes to link to it.");
    return;
  }
  const { base, path } = located;
  await base.settled();
  const { suggestions } = base.workspace;
  const found = suggestions.links(document.getText(), path);
  if (found.length === 0) {
    void vscode.window.showInformationMessage("No other note is close enough to this one to be suggested.");
    return;
  }
  const choice = await vscode.window.showQuickPick(found.map(toItem), {
    title: "Suggest Links",
    placeHolder: "Notes that are not connected to this one. The reference is inserted at the cursor.",
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (!choice) return;

  const { note } = choice.suggestion;
  const edit = suggestions.insert(document.getText(), document.offsetAt(editor.selection.active), note);
  if (!edit) {
    await vscode.env.clipboard.writeText(`#note-ref("${note.id}")`);
    void vscode.window.showInformationMessage(
      "The cursor is not in the text of the note. The reference is copied: paste it where you want it.",
    );
    return;
  }
  const target = await vscode.window.showTextDocument(document, {
    ...(editor.viewColumn !== undefined && { viewColumn: editor.viewColumn }),
  });
  await target.edit((builder) => builder.insert(document.positionAt(edit.offset), edit.text));
  const end = document.positionAt(edit.offset + edit.text.length);
  target.selection = new vscode.Selection(end, end);
}

function toItem(suggestion: LinkSuggestion): vscode.QuickPickItem & { suggestion: LinkSuggestion } {
  const { note, mention, words } = suggestion;
  return {
    label: titleOf(note),
    description: [note.type, note.path].filter((item) => item !== undefined).join(" · "),
    detail: [
      ...(mention !== undefined ? [`“${mention}” is in the text`] : []),
      ...(words.length > 0 ? [`In common: ${words.join(", ")}`] : []),
    ].join(" · "),
    suggestion,
  };
}
