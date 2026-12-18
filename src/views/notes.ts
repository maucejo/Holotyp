import * as vscode from "vscode";
import { groupings, groupNotes, titleOf, type Grouping, type NoteGroup } from "../application/note-groups.ts";
import type { IndexedNote } from "../domain/stores.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";

export type NotesItem =
  | { kind: "base"; base: BaseController }
  | { kind: "group"; base: BaseController; group: NoteGroup }
  | { kind: "note"; base: BaseController; group: NoteGroup; note: IndexedNote };

const stateKey = "holotyp.grouping";

const icons: Record<Grouping, string> = {
  type: "symbol-class",
  tag: "tag",
  project: "project",
  status: "circle-outline",
};

/** Every note of the open bases, grouped as the user chooses. */
export class NotesView implements vscode.TreeDataProvider<NotesItem>, vscode.Disposable {
  readonly #bases: BaseRegistry;
  readonly #state: vscode.Memento;
  readonly #view: vscode.TreeView<NotesItem>;
  readonly #changed = new vscode.EventEmitter<void>();
  readonly #subscription: vscode.Disposable;
  readonly onDidChangeTreeData = this.#changed.event;

  constructor(bases: BaseRegistry, state: vscode.Memento) {
    this.#bases = bases;
    this.#state = state;
    this.#view = vscode.window.createTreeView("holotyp.notes", {
      treeDataProvider: this,
      showCollapseAll: true,
    });
    this.#view.description = `by ${this.#grouping}`;
    this.#subscription = vscode.Disposable.from(
      this.#view,
      this.#changed,
      bases.onDidUpdate(() => this.#changed.fire()),
    );
  }

  dispose(): void {
    this.#subscription.dispose();
  }

  async chooseGrouping(): Promise<void> {
    const choice = await vscode.window.showQuickPick(
      groupings.map((label) => ({
        label,
        iconPath: new vscode.ThemeIcon(icons[label]),
        ...(label === this.#grouping && { description: "current" }),
      })),
      { placeHolder: "Group notes by" },
    );
    if (!choice) return;
    await this.#state.update(stateKey, choice.label);
    this.#view.description = `by ${choice.label}`;
    this.#changed.fire();
  }

  async getChildren(item?: NotesItem): Promise<NotesItem[]> {
    if (!item) {
      const bases = await this.#bases.all();
      const [only, other] = bases;
      return only && !other ? this.#groups(only) : bases.map((base) => ({ kind: "base", base }));
    }
    if (item.kind === "base") return this.#groups(item.base);
    if (item.kind === "note") return [];
    const { base, group } = item;
    return group.notes.map((note) => ({ kind: "note", base, group, note }));
  }

  getTreeItem(item: NotesItem): vscode.TreeItem {
    const { Collapsed, Expanded, None } = vscode.TreeItemCollapsibleState;
    const root = item.base.folder.toString();
    if (item.kind === "base") {
      const result = new vscode.TreeItem(vscode.workspace.asRelativePath(item.base.folder), Expanded);
      result.id = root;
      return result;
    }
    const by = this.#grouping;
    const label = item.group.label ?? `No ${by}`;
    // Identifiers keep the expanded groups when the index is updated.
    const groupId = `${root}|${by}|${item.group.label === undefined ? "-" : `+${item.group.label}`}`;
    if (item.kind === "group") {
      const result = new vscode.TreeItem(label, Collapsed);
      result.id = groupId;
      result.description = String(item.group.notes.length);
      result.iconPath = new vscode.ThemeIcon(icons[by]);
      return result;
    }
    const { note } = item;
    const result = new vscode.TreeItem(titleOf(note), None);
    result.id = `${groupId}|${note.path}`;
    result.contextValue = note.type === "capture" ? "note.capture" : "note";
    result.description = note.status === "draft" ? "draft" : "";
    result.tooltip = [note.path, note.description].filter((part) => part).join("\n\n");
    result.iconPath = new vscode.ThemeIcon("note");
    const uri = vscode.Uri.joinPath(item.base.folder, note.path);
    result.command = { command: "vscode.open", title: "Open", arguments: [uri] };
    return result;
  }

  get #grouping(): Grouping {
    const saved = this.#state.get<string>(stateKey);
    return groupings.find((grouping) => grouping === saved) ?? "type";
  }

  #groups(base: BaseController): NotesItem[] {
    return groupNotes(base.workspace.notes.list(), this.#grouping).map((group) => ({
      kind: "group",
      base,
      group,
    }));
  }
}
