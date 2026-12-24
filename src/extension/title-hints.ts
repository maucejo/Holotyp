import * as vscode from "vscode";
import type { Destination, LinkService } from "../application/link-service.ts";
import type { BaseRegistry } from "./base-registry.ts";
import { selector } from "./language-features.ts";
import { previewMarkdown } from "./note-preview.ts";

const setting = "holotyp.titleHints.enabled";
const maxLength = 60;

class TitleHint extends vscode.InlayHint {
  readonly destination: Destination;
  readonly links: LinkService;

  constructor(position: vscode.Position, label: string, destination: Destination, links: LinkService) {
    super(position, label);
    this.paddingLeft = true;
    this.destination = destination;
    this.links = links;
  }
}

/** Displays the title of their target next to identifiers, without changing the file. */
export function registerTitleHints(bases: BaseRegistry): vscode.Disposable {
  const changed = new vscode.EventEmitter<void>();
  const provider: vscode.InlayHintsProvider<TitleHint> = {
    onDidChangeInlayHints: changed.event,
    async provideInlayHints(document, range) {
      if (!vscode.workspace.getConfiguration(undefined, document).get(setting, true)) return [];
      const located = await bases.locate(document.uri);
      if (!located) return [];
      const { links } = located.base.workspace;
      return links
        .destinations(document.getText(), located.path)
        .filter(({ kind }) => kind === "note")
        .map((destination) => {
          const { origin, title } = destination;
          const label = title.length > maxLength ? `${title.slice(0, maxLength).trimEnd()}…` : title;
          return new TitleHint(document.positionAt(origin.end), label, destination, links);
        })
        .filter(({ position }) => range.contains(position));
    },
    // Only when the pointer is over the title: the target is then read.
    async resolveInlayHint(hint) {
      const preview = await hint.links.preview(hint.destination);
      if (preview) hint.tooltip = previewMarkdown(preview);
      return hint;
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
