import * as vscode from "vscode";
import { authorsOf, titleOfEntry, type Citation, type Reference } from "../application/bibliography-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

export type CitationsItem =
  | { kind: "base"; base: BaseController }
  | { kind: "reference"; base: BaseController; reference: Reference }
  | { kind: "citation"; base: BaseController; reference: Reference; citation: Citation };
type Item = CitationsItem;

/** References cited in the open bases, with the passages that cite them. */
export class CitationsView implements vscode.TreeDataProvider<Item>, vscode.Disposable {
  readonly #bases: BaseRegistry;
  readonly #changed = new vscode.EventEmitter<void>();
  readonly #subscription: vscode.Disposable;
  readonly onDidChangeTreeData = this.#changed.event;

  constructor(bases: BaseRegistry) {
    this.#bases = bases;
    this.#subscription = vscode.Disposable.from(
      vscode.window.createTreeView("holotyp.citations", { treeDataProvider: this, showCollapseAll: true }),
      this.#changed,
      bases.onDidUpdate(() => this.#changed.fire()),
    );
  }

  dispose(): void {
    this.#subscription.dispose();
  }

  async getChildren(item?: Item): Promise<Item[]> {
    if (!item) {
      const bases = await this.#bases.all();
      const [only, other] = bases;
      return only && !other ? this.#references(only) : bases.map((base) => ({ kind: "base", base }));
    }
    if (item.kind === "base") return this.#references(item.base);
    if (item.kind === "citation") return [];
    const { base, reference } = item;
    const citations = await base.workspace.bibliography.citations(reference.key);
    return citations.map((citation) => ({ kind: "citation", base, reference, citation }));
  }

  getTreeItem(item: Item): vscode.TreeItem {
    const { Collapsed, Expanded, None } = vscode.TreeItemCollapsibleState;
    const { base } = item;
    if (item.kind === "base") {
      return new vscode.TreeItem(vscode.workspace.asRelativePath(base.folder), Expanded);
    }
    const { reference } = item;
    if (item.kind === "reference") {
      const title = titleOfEntry(reference);
      const authors = authorsOf(reference);
      const count = vscode.l10n.t("Notes: {0}", reference.citedBy);
      const result = new vscode.TreeItem(title, Collapsed);
      result.id = `${base.folder.toString()}|${reference.key}`;
      result.description = [authors, count].filter((part) => part).join(" · ");
      result.tooltip = [title, authors, reference.key, count].filter((line) => line).join("\n");
      result.contextValue = "reference";
      return result;
    }
    const { path, title, excerpt, range, supplement } = item.citation;
    const result = new vscode.TreeItem(title, None);
    result.description = [supplement, excerpt].filter((part) => part).join(" · ");
    result.tooltip = [path, supplement, excerpt].filter((part) => part).join("\n\n");
    result.iconPath = new vscode.ThemeIcon(path === reference.readingNote?.path ? "book" : "note");
    const uri = vscode.Uri.joinPath(base.folder, path);
    result.command = { command: "holotyp.openAt", title: "Open", arguments: [uri, range] };
    return result;
  }

  #references(base: BaseController): Item[] {
    return base.workspace.bibliography
      .list()
      .filter(({ citedBy }) => citedBy > 0)
      .map((reference) => ({ kind: "reference", base, reference }));
  }
}
