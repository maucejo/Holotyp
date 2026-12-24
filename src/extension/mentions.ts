import * as vscode from "vscode";
import { titleOf } from "../application/note-groups.ts";
import { toWorkspaceEdit } from "../commands/edit-note.ts";
import type { BaseRegistry } from "./base-registry.ts";
import { selector } from "./language-features.ts";

const setting = "holotyp.mentions.enabled";
/** Time without typing before the text is analyzed again. */
const delay = 500;
const code = "unlinked-mention";

/** Marks the titles of other notes in the text of the visible notes, and offers to link them. */
export function registerMentions(bases: BaseRegistry): vscode.Disposable {
  // Hints are discreet marks in the text: they are not listed in the Problems panel.
  const diagnostics = vscode.languages.createDiagnosticCollection("holotyp.mentions");
  let timer: NodeJS.Timeout | undefined;
  let updates = 0;

  const mentionsIn = async (document: vscode.TextDocument) => {
    if (vscode.languages.match(selector, document) === 0) return undefined;
    if (!vscode.workspace.getConfiguration(undefined, document).get(setting, true)) return undefined;
    const located = await bases.locate(document.uri);
    if (!located) return undefined;
    const { suggestions } = located.base.workspace;
    const source = document.getText();
    const mentions = suggestions.mentions(source, located.path).map((mention) => ({
      ...mention,
      range: new vscode.Range(document.positionAt(mention.range.start), document.positionAt(mention.range.end)),
      edit: (note: (typeof mention.notes)[number]) => suggestions.link(source, mention.range, note),
    }));
    return mentions;
  };

  const update = async () => {
    const current = ++updates;
    const documents = new Set(vscode.window.visibleTextEditors.map(({ document }) => document));
    const entries: [vscode.Uri, vscode.Diagnostic[]][] = [];
    for (const document of documents) {
      const { version } = document;
      const mentions = await mentionsIn(document);
      // A newer update is already planned for a document that has changed.
      if (!mentions || document.version !== version) continue;
      entries.push([
        document.uri,
        mentions.map(({ range, notes }) => {
          const text = notes.length === 1
            ? `“${titleOf(notes[0]!)}” is another note, which is not linked to this one.`
            : `${notes.length} other notes have this name, and are not linked to this one.`;
          const result = new vscode.Diagnostic(range, text, vscode.DiagnosticSeverity.Hint);
          result.source = "Holotyp";
          result.code = code;
          return result;
        }),
      ]);
    }
    if (current !== updates) return;
    diagnostics.clear();
    diagnostics.set(entries);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void update(), delay);
  };

  const actions: vscode.CodeActionProvider = {
    async provideCodeActions(document, range, context) {
      // Called whenever the cursor moves: nothing is computed away from a mention.
      const marked = context.diagnostics.filter((item) => item.code === code);
      if (marked.length === 0) return [];
      const mentions = (await mentionsIn(document)) ?? [];
      return mentions
        .filter((mention) => mention.range.intersection(range))
        .flatMap(({ notes, range: place, edit }) =>
          notes.flatMap((note) => {
            const change = edit(note);
            if (!change) return [];
            const name = notes.length > 1 ? `${titleOf(note)} (${note.path})` : titleOf(note);
            const action = new vscode.CodeAction(`Link to “${name}”`, vscode.CodeActionKind.QuickFix);
            action.edit = toWorkspaceEdit(document, [change]);
            action.diagnostics = marked.filter((item) => item.range.isEqual(place));
            return [action];
          }),
        );
    },
  };

  schedule();
  return vscode.Disposable.from(
    diagnostics,
    new vscode.Disposable(() => clearTimeout(timer)),
    vscode.languages.registerCodeActionsProvider(selector, actions, {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    }),
    bases.onDidUpdate(schedule),
    vscode.window.onDidChangeVisibleTextEditors(schedule),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      if (vscode.window.visibleTextEditors.some((editor) => editor.document === document)) schedule();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(setting)) schedule();
    }),
  );
}
