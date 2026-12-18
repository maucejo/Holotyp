import * as vscode from "vscode";
import type { InclusionMode, Part } from "../application/composition-service.ts";
import { titleOf } from "../application/note-groups.ts";
import type { IndexedNote } from "../domain/stores.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { editNote } from "./edit-note.ts";

/** Includes a note, a section or a fragment, chosen by the user, in the active document. */
export async function insertInclusion(bases: BaseRegistry): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const { document } = editor ?? {};
  const located = document?.uri.path.endsWith(".typ") ? await bases.locate(document.uri) : undefined;
  if (!editor || !document || !located) {
    void vscode.window.showWarningMessage(
      "Open the document in which to include a note.",
    );
    return;
  }
  const { base, path } = located;
  await base.settled();

  const title = "Include in Document";
  const note = await chooseNote(base, path, title);
  if (!note) return;
  const source = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(base.folder, note.path));
  const part = await choosePart(base, note, source, title);
  if (!part) return;
  const mode = await chooseMode(title);
  if (!mode) return;

  if (part.edit) {
    const { offset, text } = part.edit;
    await editNote(base, note.path, () => [{ start: offset, end: offset, text }]);
  }
  const { composition } = base.workspace;
  const { offset, text } = composition.insert(document.getText(), document.offsetAt(editor.selection.active), {
    note,
    mode,
    ...(part.anchor !== undefined && { part: part as Part }),
  });
  const target = await vscode.window.showTextDocument(document, {
    ...(editor.viewColumn !== undefined && { viewColumn: editor.viewColumn }),
  });
  const position = document.positionAt(offset);
  await target.edit((edit) => edit.insert(position, text));
  const call = document.positionAt(offset + text.trimEnd().length);
  target.selection = new vscode.Selection(call, call);
  target.revealRange(target.selection, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

async function chooseNote(base: BaseController, path: string, title: string): Promise<IndexedNote | undefined> {
  const candidates = base.workspace.composition.candidates(path);
  if (candidates.length === 0) {
    void vscode.window.showInformationMessage(
      "No note can be included in this document.",
    );
    return undefined;
  }
  const choice = await vscode.window.showQuickPick(
    candidates.map((note) => ({
      label: titleOf(note),
      description: [note.type, note.path].filter((item) => item !== undefined).join(" · "),
      note,
    })),
    {
      title,
      matchOnDescription: true,
      placeHolder: "Note to include. Those that depend on this document are not listed.",
    },
  );
  return choice?.note;
}

async function choosePart(
  base: BaseController,
  note: IndexedNote,
  source: vscode.TextDocument,
  title: string,
): Promise<Partial<Part> | undefined> {
  const parts = base.workspace.composition.parts(source.getText());
  if (parts.length === 0) return {};
  const choice = await vscode.window.showQuickPick<vscode.QuickPickItem & { part: Partial<Part> }>(
    [
      { label: "Whole note", iconPath: new vscode.ThemeIcon("note"), part: {} },
      ...parts.map((part) => ({
        label: `${"\u2003".repeat((part.level ?? 1) - 1)}${part.title}`,
        description: part.edit
          ? "an anchor will be added to the note"
          : part.kind === "fragment" ? "fragment" : part.anchor,
        iconPath: new vscode.ThemeIcon(part.kind === "fragment" ? "symbol-snippet" : "symbol-number"),
        part,
      })),
    ],
    { title, placeHolder: `Part of “${titleOf(note)}” to include` },
  );
  return choice?.part;
}

async function chooseMode(title: string): Promise<InclusionMode | undefined> {
  const items: (vscode.QuickPickItem & { mode: InclusionMode })[] = [
    {
      label: "Integrate into the document",
      detail: "The content continues the document, and its headings follow the outline.",
      mode: "transclude",
    },
    {
      label: "Present as an excerpt",
      detail: "The content is set apart, with a link to its source.",
      mode: "embed",
    },
  ];
  return (await vscode.window.showQuickPick(items, { title }))?.mode;
}
