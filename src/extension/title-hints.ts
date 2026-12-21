import * as vscode from "vscode";
import type { BaseRegistry } from "./base-registry.ts";
import { selector } from "./language-features.ts";

const setting = "holotyp.titleHints.enabled";
const maxLength = 60;

/** Displays the title of their target next to identifiers, without changing the file. */
export function registerTitleHints(bases: BaseRegistry): vscode.Disposable {
  const changed = new vscode.EventEmitter<void>();
  const provider: vscode.InlayHintsProvider = {
    onDidChangeInlayHints: changed.event,
    async provideInlayHints(document, range) {
      if (!vscode.workspace.getConfiguration(undefined, document).get(setting, true)) return [];
      const located = await bases.locate(document.uri);
      if (!located) return [];
      return located.base.workspace.links
        .destinations(document.getText(), located.path)
        .filter(({ kind }) => kind === "note")
        .map(({ origin, title, path }) => {
          const label = title.length > maxLength ? `${title.slice(0, maxLength).trimEnd()}…` : title;
          const hint = new vscode.InlayHint(document.positionAt(origin.end), label);
          hint.paddingLeft = true;
          hint.tooltip = `${title}\n${path}`;
          return hint;
        })
        .filter(({ position }) => range.contains(position));
    },
  };
  return vscode.Disposable.from(
    changed,
    vscode.languages.registerInlayHintsProvider(selector, provider),
    bases.onDidUpdate(() => changed.fire()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(setting)) changed.fire();
    }),
  );
}
