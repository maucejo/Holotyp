import * as vscode from "vscode";
import { chooseBase } from "../commands/choose-base.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import type { FromView, Scope, ToView } from "../webview/messages.ts";
import { graphTexts } from "./graph-texts.ts";
import { webviewHtml } from "./webview-html.ts";

/** Graph of a base, or of the notes around the active one, in an editor tab. */
export class GraphView implements vscode.Disposable {
  readonly #bases: BaseRegistry;
  /** Folder that contains the files of the webview. */
  readonly #files: vscode.Uri;
  readonly #subscriptions: vscode.Disposable[];
  #open: { panel: vscode.WebviewPanel; base: BaseController } | undefined;
  /** Note displayed as active: it remains while the graph has the focus. */
  #active: string | undefined;
  /** What the view displays, once it has answered. */
  rendered: { nodes: number; edges: number } | undefined;

  constructor(bases: BaseRegistry, files: vscode.Uri) {
    this.#bases = bases;
    this.#files = files;
    this.#subscriptions = [
      bases.onDidUpdate(() => this.#update()),
      vscode.window.onDidChangeActiveTextEditor((editor) => {
        const path = editor && this.#open?.base.pathOf(editor.document.uri);
        if (path === undefined || !this.#open?.base.workspace.notes.get(path)) return;
        this.#active = path;
        this.#send({ type: "active", path });
      }),
    ];
  }

  dispose(): void {
    this.#open?.panel.dispose();
    vscode.Disposable.from(...this.#subscriptions).dispose();
  }

  async show(scope: Scope): Promise<void> {
    const base = await chooseBase(this.#bases);
    if (!base) return;
    const editor = vscode.window.activeTextEditor;
    this.#active = (editor && base.pathOf(editor.document.uri)) ?? this.#active;
    if (this.#open?.base === base) {
      this.#open.panel.reveal();
      this.#send({ type: "scope", scope });
      await this.#update();
      return;
    }
    this.#open?.panel.dispose();

    const panel = vscode.window.createWebviewPanel(
      "holotyp.graph",
      vscode.l10n.t("Graph"),
      editor ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
      // Keeps the positions and the filters while the tab is hidden.
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [this.#files] },
    );
    this.#open = { panel, base };
    panel.onDidDispose(() => {
      if (this.#open?.panel !== panel) return;
      this.#open = undefined;
      this.rendered = undefined;
    });
    const texts = graphTexts();
    panel.webview.onDidReceiveMessage((message: FromView) => this.#receive(message));
    panel.webview.html = await webviewHtml(panel.webview, this.#files, "graph", {
      ...texts,
      texts: JSON.stringify(texts),
      initialScope: scope,
    });
  }

  async #receive(message: FromView): Promise<void> {
    if (message.type === "ready") {
      await this.#update();
    } else if (message.type === "rendered") {
      this.rendered = { nodes: message.nodes, edges: message.edges };
    } else if (this.#open) {
      const uri = vscode.Uri.joinPath(this.#open.base.folder, message.path);
      const viewColumn = textColumn() ?? vscode.ViewColumn.Beside;
      try {
        await vscode.window.showTextDocument(uri, { viewColumn });
      } catch {
        void vscode.window.showWarningMessage(
          vscode.l10n.t("{0} cannot be opened: it may have been deleted.", message.path),
        );
      }
    }
  }

  async #update(): Promise<void> {
    if (!this.#open) return;
    if (!(await this.#bases.all()).includes(this.#open.base)) {
      this.#open.panel.dispose();
      return;
    }
    const { workspace } = this.#open.base;
    const active = this.#active !== undefined && workspace.notes.get(this.#active) ? this.#active : undefined;
    this.#send({
      type: "network",
      network: workspace.graph.network(),
      ...(active !== undefined && { active }),
    });
  }

  #send(message: ToView): void {
    void this.#open?.panel.webview.postMessage(message);
  }
}
