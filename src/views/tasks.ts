import * as vscode from "vscode";
import { titleOf } from "../application/note-groups.ts";
import type { NoteTask, TaskGroup } from "../application/task-service.ts";
import { editNote } from "../commands/edit-note.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { describeError } from "../extension/errors.ts";
import { displayDate, taskGroupLabel } from "./task-texts.ts";

type Item =
  | { kind: "base"; base: BaseController }
  | { kind: "group"; base: BaseController; group: TaskGroup }
  | { kind: "task"; base: BaseController; task: NoteTask };

/** Older completed tasks are still in their notes. */
const maxDone = 50;

/** Tasks of the open bases. Their checkboxes modify the notes. */
export class TasksView implements vscode.TreeDataProvider<Item>, vscode.Disposable {
  readonly #bases: BaseRegistry;
  readonly #view: vscode.TreeView<Item>;
  readonly #changed = new vscode.EventEmitter<void>();
  readonly #subscription: vscode.Disposable;
  readonly onDidChangeTreeData = this.#changed.event;

  constructor(bases: BaseRegistry) {
    this.#bases = bases;
    this.#view = vscode.window.createTreeView("holotyp.tasks", {
      treeDataProvider: this,
      // Checking a task must not check the group that contains it.
      manageCheckboxStateManually: true,
    });
    this.#subscription = vscode.Disposable.from(
      this.#view,
      this.#changed,
      bases.onDidUpdate(() => this.#changed.fire()),
      // The date may have changed.
      this.#view.onDidChangeVisibility(({ visible }) => visible && this.#changed.fire()),
      this.#view.onDidChangeCheckboxState(({ items }) => this.toggle(items.map(([item]) => item))),
    );
  }

  dispose(): void {
    this.#subscription.dispose();
  }

  async toggle(items: Item[]): Promise<void> {
    try {
      for (const item of items) {
        if (item.kind !== "task") continue;
        const { base, task } = item;
        await editNote(base, task.note.path, (source) => base.workspace.tasks.toggle(source, task));
      }
    } catch (error) {
      void vscode.window.showErrorMessage(`Holotyp: ${describeError(error)}`);
    }
    // Also restores the checkbox of a task that could not be modified.
    this.#changed.fire();
  }

  async getChildren(item?: Item): Promise<Item[]> {
    if (!item) {
      const bases = await this.#bases.all();
      const [only, other] = bases;
      return only && !other ? this.#groups(only) : bases.map((base) => ({ kind: "base", base }));
    }
    if (item.kind === "base") return this.#groups(item.base);
    if (item.kind === "task") return [];
    const { base, group } = item;
    const tasks = group.name === "done" ? group.tasks.slice(0, maxDone) : group.tasks;
    return tasks.map((task) => ({ kind: "task", base, task }));
  }

  getTreeItem(item: Item): vscode.TreeItem {
    const { Collapsed, Expanded, None } = vscode.TreeItemCollapsibleState;
    const root = item.base.folder.toString();
    if (item.kind === "base") {
      return new vscode.TreeItem(vscode.workspace.asRelativePath(item.base.folder), Expanded);
    }
    if (item.kind === "group") {
      const { name, tasks } = item.group;
      const result = new vscode.TreeItem(taskGroupLabel(name), name === "done" ? Collapsed : Expanded);
      result.id = `${root}|${name}`;
      result.description = String(tasks.length);
      if (name === "overdue") {
        result.iconPath = new vscode.ThemeIcon("warning", new vscode.ThemeColor("list.warningForeground"));
      }
      return result;
    }
    const { task, base } = item;
    const { note, label, done, due, priority, completed, range } = task;
    const date = done ? completed : due;
    const result = new vscode.TreeItem(label || vscode.l10n.t("Task without text"), None);
    result.description = [date && displayDate(date), titleOf(note)].filter((part) => part).join(" · ");
    result.tooltip = [
      label,
      due && vscode.l10n.t("Due: {0}", displayDate(due)),
      priority === "high" && vscode.l10n.t("High priority"),
      priority === "low" && vscode.l10n.t("Low priority"),
      note.path,
    ].filter((line) => line).join("\n");
    result.checkboxState = done
      ? vscode.TreeItemCheckboxState.Checked
      : vscode.TreeItemCheckboxState.Unchecked;
    if (!done && priority === "high") {
      result.iconPath = new vscode.ThemeIcon("arrow-up", new vscode.ThemeColor("list.warningForeground"));
    } else if (!done && priority === "low") {
      result.iconPath = new vscode.ThemeIcon("arrow-down");
    }
    const start = { start: range.start, end: range.start };
    const uri = vscode.Uri.joinPath(base.folder, note.path);
    result.command = { command: "holotyp.openAt", title: "Open", arguments: [uri, start] };
    return result;
  }

  #groups(base: BaseController): Item[] {
    return base.workspace.tasks.groups().map((group) => ({ kind: "group", base, group }));
  }
}
