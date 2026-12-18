import * as vscode from "vscode";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

/** Tree about the note of the active editor. */
export abstract class ActiveNoteView<Item> implements vscode.TreeDataProvider<Item>, vscode.Disposable {
  readonly #bases: BaseRegistry;
  readonly #view: vscode.TreeView<Item>;
  readonly #changed = new vscode.EventEmitter<void>();
  readonly #subscriptions: vscode.Disposable[];
  readonly onDidChangeTreeData = this.#changed.event;
  /** File displayed: it remains while another view has the focus. */
  #file: vscode.Uri | undefined;

  constructor(id: string, bases: BaseRegistry) {
    this.#bases = bases;
    this.#file = vscode.window.activeTextEditor?.document.uri;
    this.#view = vscode.window.createTreeView(id, { treeDataProvider: this });
    this.#subscriptions = [
      this.#view,
      this.#changed,
      bases.onDidUpdate(() => this.#changed.fire()),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        if (!editor) return;
        this.#file = editor.document.uri;
        this.#changed.fire();
      }),
    ];
  }

  dispose(): void {
    vscode.Disposable.from(...this.#subscriptions).dispose();
  }

  async getChildren(item?: Item): Promise<Item[]> {
    if (item) return this.childrenOf(item);
    const located = this.#file && (await this.#bases.locate(this.#file));
    const note = located?.base.workspace.notes.get(located.path);
    this.#view.description = note?.title ?? "";
    const { items, message } = located && note
      ? await this.rootsOf(located.base, located.path)
      : { items: [], message: this.noNote };
    this.#view.message = message;
    return items;
  }

  abstract getTreeItem(item: Item): vscode.TreeItem;

  /** Message displayed when the active file is not a note. */
  protected abstract readonly noNote: string;
  protected abstract rootsOf(base: BaseController, path: string): Promise<{ items: Item[]; message?: string }>;
  protected abstract childrenOf(item: Item): Item[];
}
