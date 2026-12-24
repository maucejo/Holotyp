import * as vscode from "vscode";
import { authorsOf, titleOfEntry, type Reference } from "../application/bibliography-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import { chooseBase } from "./choose-base.ts";

/** Opens the reading note of a bibliography entry, creating it if necessary. Without `selected`, the user chooses it. */
export async function openReadingNote(
  bases: BaseRegistry,
  selected?: { base: BaseController; reference: Reference },
): Promise<void> {
  if (selected) {
    const { base, reference } = selected;
    await base.settled();
    // The note may have been created since the view was displayed.
    const current = base.workspace.bibliography.list().find(({ key }) => key === reference.key);
    if (!current) throw new Error(`The reference \`${reference.key}\` is no longer in the bibliography.`);
    await open(base, current);
    return;
  }
  const base = await chooseBase(bases);
  if (!base) return;
  await base.settled();
  const { bibliography } = base.workspace;
  const references = bibliography.list();
  if (references.length === 0) {
    void vscode.window.showInformationMessage(
      `No reference: add a BibTeX or Hayagriva file to the ${"bibliography"} folder.`,
    );
    return;
  }
  const choice = await vscode.window.showQuickPick(
    references.map((reference) => ({
      label: titleOfEntry(reference),
      description: [authorsOf(reference), reference.key].filter((part) => part).join(" · "),
      detail: [
        reference.readingNote
          ? "Open the reading note"
          : "Create a reading note",
        ...(reference.citedBy > 0 ? [`Notes that cite it: ${reference.citedBy}`] : []),
      ].join(" · "),
      iconPath: new vscode.ThemeIcon(reference.readingNote ? "book" : "add"),
      reference,
    })),
    {
      title: "Reading Note",
      placeHolder: "Title, author, year or key",
      matchOnDescription: true,
    },
  );
  if (choice) await open(base, choice.reference);
}

async function open(base: BaseController, reference: Reference): Promise<void> {
  const path = reference.readingNote?.path ?? (await base.workspace.bibliography.createReadingNote(reference)).path;
  await vscode.window.showTextDocument(vscode.Uri.joinPath(base.folder, path), {
    viewColumn: textColumn() ?? vscode.ViewColumn.Active,
  });
}
