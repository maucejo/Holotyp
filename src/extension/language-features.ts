import * as vscode from "vscode";
import type { Suggestion } from "../application/completion-service.ts";
import type { Destination } from "../application/link-service.ts";
import type { BaseController } from "./base-controller.ts";
import type { BaseRegistry } from "./base-registry.ts";
import { previewMarkdown } from "./note-preview.ts";
import { positionsIn } from "./positions.ts";

// By name rather than by language: the `typst` language comes from another extension.
export const selector: vscode.DocumentSelector = { scheme: "file", pattern: "**/*.typ" };

const kinds: Record<Suggestion["kind"], vscode.CompletionItemKind> = {
  note: vscode.CompletionItemKind.File,
  section: vscode.CompletionItemKind.Reference,
  fragment: vscode.CompletionItemKind.Snippet,
  citation: vscode.CompletionItemKind.Reference,
  resource: vscode.CompletionItemKind.File,
  value: vscode.CompletionItemKind.Value,
};

export function registerLanguageFeatures(bases: BaseRegistry): vscode.Disposable {
  return vscode.Disposable.from(
    vscode.languages.registerCompletionItemProvider(selector, completion(bases), '"', "/"),
    vscode.languages.registerDocumentLinkProvider(selector, links(bases)),
    vscode.languages.registerDefinitionProvider(selector, definitions(bases)),
    vscode.languages.registerHoverProvider(selector, hovers(bases)),
  );
}

function completion(bases: BaseRegistry): vscode.CompletionItemProvider {
  return {
    async provideCompletionItems(document, position, token) {
      const located = await bases.locate(document.uri);
      if (!located || token.isCancellationRequested) return undefined;
      const { workspace } = located.base;
      const offset = document.offsetAt(position);
      const result = await workspace.completion.complete(located.path, document.getText(), offset);
      if (!result) return undefined;
      const inserting = new vscode.Range(document.positionAt(result.range.start), position);
      const replacing = inserting.with({ end: document.positionAt(result.range.end) });
      const items = result.items.map(({ kind, label, detail, text }, index) => {
        const item = new vscode.CompletionItem({ label, ...(detail && { description: detail }) }, kinds[kind]);
        item.insertText = text;
        item.range = replacing;
        // The engine has already filtered and sorted: VSCode would compare the text typed
        // with the label, without ignoring diacritics or knowing the aliases.
        item.filterText = document.getText(inserting);
        item.sortText = String(index).padStart(4, "0");
        return item;
      });
      return new vscode.CompletionList(items, true);
    },
  };
}

class TargetLink extends vscode.DocumentLink {
  readonly destination: Destination;
  readonly file: vscode.Uri;

  constructor(range: vscode.Range, destination: Destination, file: vscode.Uri) {
    super(range);
    this.destination = destination;
    this.file = file;
    this.tooltip = destination.title;
  }
}

function links(bases: BaseRegistry): vscode.DocumentLinkProvider<TargetLink> {
  return {
    async provideDocumentLinks(document) {
      const located = await bases.locate(document.uri);
      if (!located) return [];
      const { folder, workspace } = located.base;
      return workspace.links.destinations(document.getText(), located.path).map((destination) => {
        const file = vscode.Uri.joinPath(folder, destination.path);
        return new TargetLink(stringContent(document, destination), destination, file);
      });
    },
    async resolveDocumentLink(link) {
      const { destination, file } = link;
      if (destination.range) {
        const { line, character } = (await rangeIn(file, destination)).start;
        link.target = file.with({ fragment: `L${line + 1},${character + 1}` });
      } else {
        link.target = file;
      }
      return link;
    },
  };
}

function definitions(bases: BaseRegistry): vscode.DefinitionProvider {
  return {
    async provideDefinition(document, position) {
      const located = await bases.locate(document.uri);
      if (!located) return undefined;
      const { folder } = located.base;
      const destination = destinationAt(document, position, located);
      // Resources may not be text files: only links lead to them.
      if (!destination || destination.kind === "resource") return undefined;
      const targetUri = vscode.Uri.joinPath(folder, destination.path);
      return [
        {
          originSelectionRange: stringContent(document, destination),
          targetUri,
          targetRange: await rangeIn(targetUri, destination),
        },
      ];
    },
  };
}

/** Displays the beginning of a note over its identifier. */
function hovers(bases: BaseRegistry): vscode.HoverProvider {
  return {
    async provideHover(document, position) {
      const located = await bases.locate(document.uri);
      const destination = located && destinationAt(document, position, located);
      if (!destination) return undefined;
      const preview = await located.base.workspace.links.preview(destination);
      return preview && new vscode.Hover(previewMarkdown(preview), stringContent(document, destination));
    },
  };
}

/** Destination of the reference whose identifier, path or key is at a position. */
function destinationAt(
  document: vscode.TextDocument,
  position: vscode.Position,
  { base, path }: { base: BaseController; path: string },
): Destination | undefined {
  const offset = document.offsetAt(position);
  return base.workspace.links
    .destinations(document.getText(), path)
    .find(({ origin }) => origin.start <= offset && offset <= origin.end);
}

/** Range of the text between the quotes. */
function stringContent(document: vscode.TextDocument, { origin }: Destination): vscode.Range {
  return new vscode.Range(
    document.positionAt(origin.start + 1),
    document.positionAt(origin.end - 1),
  );
}

/** Position in the saved target file, which is the one described by the index. */
async function rangeIn(file: vscode.Uri, { range }: Destination): Promise<vscode.Range> {
  if (!range) return new vscode.Range(0, 0, 0, 0);
  const source = new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
  const positionAt = positionsIn(source);
  const [start, end] = [positionAt(range.start), positionAt(range.end)];
  return new vscode.Range(start.line, start.character, end.line, end.character);
}
