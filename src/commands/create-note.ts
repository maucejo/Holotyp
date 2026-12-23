import * as vscode from "vscode";
import type { NoteKind } from "../application/note-service.ts";
import { isTypeName } from "../domain/identifiers.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { chooseBase } from "./choose-base.ts";

/** Short explanation of the types that have a name. */
export function typeDescriptions(): Record<string, string> {
  return {
    concept: "Permanent knowledge",
    literature: "Reading note",
    capture: "Idea to be processed",
    daily: "Daily note",
    project: "Project page",
    composite: "Report, article, synthesis",
    research: "Research note",
    technical: "Technical note",
    method: "Method note",
    teaching: "Teaching",
    collaboration: "Collaboration",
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
  const others = await notes.otherKinds();
  const choice = await vscode.window.showQuickPick<KindItem>(
    [
      ...kinds.map(kindItem),
      ...(others.length > 0 ? [otherItem] : []),
    ],
    { title: "Create Note (1/2)", placeHolder: "Type of note" },
  );
  if (!choice) return;
  let { noteKind } = choice;
  if (!noteKind) {
    const type = await chooseOtherType(others.map(({ name }) => name), "Create Note (1/2)");
    if (type === undefined) return;
    noteKind = await notes.kindOf(type);
  }

  const title = await vscode.window.showInputBox({
    title: "Create Note (2/2)",
    prompt: "Title of the note",
    value: noteKind.type === "daily" ? today() : "",
    validateInput: (value) => (
      value.trim() === "" ? "A note must have a title." : undefined),
  });
  if (title === undefined) return;

  const { template, type } = noteKind;
  const { path } = await notes.create({ title, template, ...(type !== undefined && { type }) });
  const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(base.folder, path));
  const end = document.lineAt(document.lineCount - 1).range.end;
  await vscode.window.showTextDocument(document, { selection: new vscode.Range(end, end) });
}

interface KindItem extends vscode.QuickPickItem {
  /** Absent if another choice is needed. */
  noteKind?: NoteKind;
}

function kindItem(kind: NoteKind): KindItem {
  return {
    label: kind.name,
    description: kind.type ? describeType(kind.type) : kind.template,
    noteKind: kind,
  };
}

/** Last item of a list of types, which leads to `chooseOtherType`. */
export const otherItem = { label: "Other...", description: "Another type, or a new one" };

/** Asks for a type that is not in the first list, or for the name of a new one. */
export async function chooseOtherType(types: string[], title: string): Promise<string | undefined> {
  const newType = { label: "New type...", description: "Enter its name" };
  const choice = await vscode.window.showQuickPick(
    [...types.map((type) => ({ label: type, description: describeType(type) })), newType],
    { title, placeHolder: "Other type of note" },
  );
  if (choice?.label !== newType.label) return choice?.label;
  const type = await vscode.window.showInputBox({
    title,
    prompt: "Name of the new type, such as `experiment`",
    validateInput: (value) => (
      isTypeName(value.trim()) ? undefined : "Use lowercase letters, digits and hyphens, starting with a letter."),
  });
  return type?.trim();
}

function describeType(type: string): string {
  return typeDescriptions()[type] ?? "Used in this base";
}

function today(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
