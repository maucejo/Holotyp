import * as vscode from "vscode";
import { titleOf } from "../application/note-groups.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { commitOf, fileAt } from "../extension/git.ts";
import { textColumn } from "../extension/text-column.ts";

/** Records that the user has read the active document through, with everything it includes. */
export async function markReviewed(bases: BaseRegistry): Promise<void> {
  const uri = vscode.window.activeTextEditor?.document.uri;
  const located = uri && (await bases.locate(uri));
  await located?.base.settled();
  const note = located?.base.workspace.notes.get(located.path);
  if (!located || !note) {
    void vscode.window.showWarningMessage("Open a composite document to mark it as reviewed.");
    return;
  }
  const { base, path } = located;
  const { reviews } = base.workspace;
  const files = await reviews.files(path);
  // The review is about saved files, and saving a note must not save what the user has not finished.
  const unsaved = vscode.workspace.textDocuments
    .filter(({ isDirty }) => isDirty)
    .flatMap(({ uri }) => base.pathOf(uri) ?? [])
    .filter((file) => files.includes(file));
  if (unsaved.length > 0) throw new Error(`Save these files first: ${unsaved.join(", ")}.`);

  const commit = await commitOf(files.map((file) => vscode.Uri.joinPath(base.folder, file)));
  const count = await reviews.mark(path, typeof commit === "object" ? commit.commit : undefined);
  await base.reviewsChanged();
  void vscode.window.showInformationMessage(
    [
      `“${titleOf(note)}” is marked as reviewed. Parts included: ${count}.`,
      ...(commit === "uncommitted"
        ? ["Some of these files are not committed: later changes will be reported, but not compared with this version."]
        : []),
    ].join(" "),
  );
}

/** Compares a note with the version that was reviewed, or opens it if this version is not available. */
export async function compareReviewed(
  base: BaseController,
  { path, start, commit }: { path: string; start: number; commit?: string },
): Promise<void> {
  const uri = vscode.Uri.joinPath(base.folder, path);
  const document = await vscode.workspace.openTextDocument(uri);
  const position = document.positionAt(start);
  const options = {
    selection: new vscode.Range(position, position),
    viewColumn: textColumn() ?? vscode.ViewColumn.Active,
  };
  const reviewed = commit === undefined ? undefined : await fileAt(uri, commit);
  if (reviewed) {
    const title = `${path.split("/").at(-1)} (Reviewed ↔ Current)`;
    await vscode.commands.executeCommand("vscode.diff", reviewed, uri, title, options);
    return;
  }
  await vscode.window.showTextDocument(document, options);
  void vscode.window.showInformationMessage(
    "The reviewed version is not available: the note was not committed when the document was marked as reviewed, or it has moved since.",
  );
}
