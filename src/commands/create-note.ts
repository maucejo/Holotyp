import * as vscode from "vscode";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { chooseBase } from "./choose-base.ts";

/** Short explanation of each standard type. */
export function typeDescriptions(): Record<string, string> {
  return {
    concept: "Permanent knowledge",
    literature: "Reading note",
    capture: "Idea to be processed",
    daily: "Daily note",
    project: "Project page",
    composite: "Report, article, synthesis",
  };
}

/** Asks for a type and a title, then creates the note and opens it. */
export async function createNote(bases: BaseRegistry): Promise<void> {
  const base = await chooseBase(bases);
  if (!base) return;
  const { notes } = base.workspace;

  const kinds = await notes.kinds();
  if (kinds.length === 0) {
    throw new Error("The `templates` folder has no template. Initialize the knowledge base again to restore them.");
  }
  const choice = await vscode.window.showQuickPick(
    kinds.map((kind) => ({
      label: kind.name,
      description: kind.type ? (typeDescriptions()[kind.type] ?? "") : kind.template,
      noteKind: kind,
    })),
    { title: "Create Note (1/2)", placeHolder: "Type of note" },
  );
  if (!choice) return;

  const title = await vscode.window.showInputBox({
    title: "Create Note (2/2)",
    prompt: "Title of the note",
    value: choice.noteKind.type === "daily" ? today() : "",
    validateInput: (value) => (
      value.trim() === "" ? "A note must have a title." : undefined),
  });
  if (title === undefined) return;

  const { template, type } = choice.noteKind;
  const { path } = await notes.create({ title, template, ...(type !== undefined && { type }) });
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(base.folder, path));
  const end = document.lineAt(document.lineCount - 1).range.end;
  await vscode.window.showTextDocument(document, { selection: new vscode.Range(end, end) });
}

function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
