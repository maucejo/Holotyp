import * as vscode from "vscode";
import { activityWeeks, reviewDays, type Dashboard } from "../application/dashboard-service.ts";
import { titleOf } from "../application/note-groups.ts";
import type { NoteTask } from "../application/task-service.ts";
import { chooseBase } from "../commands/choose-base.ts";
import { editNote } from "../commands/edit-note.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { textColumn } from "../extension/text-column.ts";
import { describeError } from "../extension/errors.ts";
import type {
  ActivityDay, DashboardContent, DashboardItem, DashboardSection, FromDashboard, Timeline, TimelineDay, ToDashboard,
} from "../webview/dashboard-messages.ts";
import { openAt } from "./backlinks.ts";
import { displayAge, displayDate, displayDay, displayMonth, firstWeekday, taskGroupLabel } from "./task-texts.ts";
import { webviewHtml } from "./webview-html.ts";

/** Items displayed in each section. */
const limits = { tasks: 12, inbox: 6, projects: 6, recent: 8, problems: 5 };
/** Notes displayed for each reason to review them. */
const reviewLimit = 4;

/** Commands that the page can run. */
const commands = [
  "holotyp.openDailyNote", "holotyp.capture", "holotyp.createNote", "holotyp.openReadingNote",
  "holotyp.searchNotes", "holotyp.showGraph", "holotyp.processCapture", "holotyp.tasks.focus",
  "holotyp.notes.focus", "workbench.actions.view.problems",
];

interface Target {
  path: string;
  start: number;
  task?: NoteTask;
}

/** What needs attention in a base, in an editor tab. */
export class DashboardView implements vscode.Disposable {
  readonly #bases: BaseRegistry;
  readonly #files: vscode.Uri;
  readonly #subscription: vscode.Disposable;
  #open: { panel: vscode.WebviewPanel; base: BaseController } | undefined;
  /** What the displayed items lead to. Identifiers are never used again. */
  #targets = new Map<number, Target>();
  #nextId = 0;
  #updates = 0;
  /** Number of items of each section, once the page has answered. */
  rendered: Record<string, number> | undefined;

  constructor(bases: BaseRegistry, files: vscode.Uri) {
    this.#bases = bases;
    this.#files = files;
    this.#subscription = bases.onDidUpdate(() => this.#update());
  }

  dispose(): void {
    this.#open?.panel.dispose();
    this.#subscription.dispose();
  }

  async show(): Promise<void> {
    const base = await chooseBase(this.#bases);
    if (!base) return;
    if (this.#open?.base === base) {
      this.#open.panel.reveal();
      return;
    }
    this.#open?.panel.dispose();
    const panel = vscode.window.createWebviewPanel(
      "holotyp.dashboard",
      vscode.l10n.t("Dashboard"),
      vscode.ViewColumn.Active,
      { enableScripts: true, localResourceRoots: [this.#files] },
    );
    this.#open = { panel, base };
    panel.onDidDispose(() => {
      if (this.#open?.panel !== panel) return;
      this.#open = undefined;
      this.rendered = undefined;
    });
    panel.webview.onDidReceiveMessage((message: FromDashboard) => this.receive(message));
    panel.webview.html = await webviewHtml(panel.webview, this.#files, "dashboard", {
      title: vscode.l10n.t("Dashboard"),
    });
  }

  async receive(message: FromDashboard): Promise<void> {
    const base = this.#open?.base;
    if (!base) return;
    try {
      if (message.type === "ready") {
        // Also when the tab is displayed again: the page is then loaded anew.
        await this.#update();
      } else if (message.type === "rendered") {
        this.rendered = message.items;
      } else if (message.type === "run") {
        if (commands.includes(message.command)) await vscode.commands.executeCommand(message.command);
      } else {
        const target = this.#targets.get(message.id);
        if (!target) return;
        const { path, start, task } = target;
        if (message.type === "open") {
          const column = textColumn() ?? vscode.ViewColumn.Active;
          await openAt(vscode.Uri.joinPath(base.folder, path), { start, end: start }, column);
        } else if (task) {
          await editNote(base, path, (source) => base.workspace.tasks.toggle(source, task));
        }
      }
    } catch (error) {
      void vscode.window.showErrorMessage(`Holotyp: ${describeError(error)}`);
      // Restores the checkbox of a task that could not be modified.
      await this.#update();
    }
  }

  async #update(): Promise<void> {
    if (!this.#open) return;
    const { panel, base } = this.#open;
    if (!(await this.#bases.all()).includes(base)) {
      panel.dispose();
      return;
    }
    if (!panel.visible) return;
    const update = ++this.#updates;
    const summary = await base.workspace.dashboard.summary();
    if (update !== this.#updates || this.#open?.panel !== panel) return;
    this.#targets.clear();
    const message: ToDashboard = { type: "content", content: this.#content(base, summary) };
    await panel.webview.postMessage(message);
  }

  #content(base: BaseController, summary: Dashboard): DashboardContent {
    return {
      title: vscode.workspace.getWorkspaceFolder(base.folder)?.name ?? vscode.l10n.t("Dashboard"),
      subtitle: new Intl.DateTimeFormat(vscode.env.language, { dateStyle: "full" }).format(new Date()),
      actions: [
        { label: vscode.l10n.t("Daily note"), command: "holotyp.openDailyNote" },
        { label: vscode.l10n.t("Capture an idea"), command: "holotyp.capture" },
        { label: vscode.l10n.t("New note"), command: "holotyp.createNote" },
        { label: vscode.l10n.t("Reading note"), command: "holotyp.openReadingNote" },
        { label: vscode.l10n.t("Search"), command: "holotyp.searchNotes" },
        { label: vscode.l10n.t("Graph"), command: "holotyp.showGraph" },
      ],
      sections: [
        this.#tasks(summary),
        ...this.#review(summary),
        this.#inbox(summary),
        this.#projects(summary),
        this.#recent(summary),
        ...this.#activity(summary),
        ...(summary.problems.length > 0 ? [this.#problems(summary)] : []),
      ],
    };
  }

  #tasks({ tasks: groups, schedule }: Dashboard): DashboardSection {
    const count = groups.reduce((sum, { tasks }) => sum + tasks.length, 0);
    let left = limits.tasks;
    const displayed = groups.flatMap(({ name, tasks }) => {
      const items = tasks.slice(0, left).map((task) => this.#task(task));
      left -= items.length;
      return items.length > 0 ? [{ title: taskGroupLabel(name), isUrgent: name === "overdue", items }] : [];
    });
    return {
      id: "tasks",
      isWide: true,
      title: vscode.l10n.t("Tasks"),
      ...this.#timeline(schedule),
      count,
      empty: vscode.l10n.t("No task to do."),
      groups: displayed,
      ...(count > limits.tasks && {
        more: { label: vscode.l10n.t("Show all tasks"), command: "holotyp.tasks.focus" },
      }),
    };
  }

  /** Nothing if no task is late or due soon. */
  #timeline({ overdue, days }: Dashboard["schedule"]): { timeline?: Timeline } {
    if (overdue.length === 0 && days.every(({ tasks }) => tasks.length === 0)) return {};
    const day = (key: string, texts: Pick<TimelineDay, "title" | "label" | "number">, tasks: NoteTask[]): TimelineDay => {
      const highlighted = tasks.filter(({ priority }) => priority === "high").length;
      const counts = [
        vscode.l10n.t("Tasks: {0}", tasks.length),
        ...(highlighted > 0 ? [vscode.l10n.t("High priority: {0}", highlighted)] : []),
      ];
      const description = `${texts.title} · ${counts.join(" · ")}`;
      return { key, ...texts, description, highlighted, items: tasks.map((task) => this.#task(task)) };
    };
    const late = vscode.l10n.t("Overdue");
    return {
      timeline: {
        title: vscode.l10n.t("Next {0} days", days.length),
        legend: vscode.l10n.t("High priority"),
        all: vscode.l10n.t("All dates"),
        days: [
          ...(overdue.length > 0 ? [{ ...day("overdue", { title: late, label: late }, overdue), isUrgent: true }] : []),
          ...days.map(({ date, tasks }, index) => ({ ...day(date, displayDay(date), tasks), isToday: index === 0 })),
        ],
      },
    };
  }

  #task(task: NoteTask): DashboardItem {
    const { label, due, priority, note, range } = task;
    const text = label || vscode.l10n.t("Task without text");
    return {
      id: this.#target({ path: note.path, start: range.start, task }),
      text,
      detail: [due && displayDate(due), titleOf(note)].filter((part) => part).join(" · "),
      ...(priority === "high" && { badge: vscode.l10n.t("High priority") }),
      checkbox: vscode.l10n.t("Check “{0}”", text),
    };
  }

  #inbox({ inbox }: Dashboard): DashboardSection {
    const items = inbox.slice(0, limits.inbox).map((note) => ({
      id: this.#target({ path: note.path, start: 0 }),
      text: titleOf(note),
      ...(note.created !== undefined && { detail: displayDate(note.created) }),
    }));
    return {
      id: "inbox",
      title: vscode.l10n.t("Ideas to process"),
      count: inbox.length,
      empty: vscode.l10n.t("The inbox is empty."),
      groups: grouped(items),
      ...(items.length > 0 && {
        more: { label: vscode.l10n.t("Process a capture"), command: "holotyp.processCapture" },
      }),
    };
  }

  #projects({ projects }: Dashboard): DashboardSection {
    const items = projects.slice(0, limits.projects).map(({ note, notes, openTasks, doneTasks, idleDays }) => {
      const tasks = openTasks + doneTasks;
      return {
        id: this.#target({ path: note.path, start: 0 }),
        text: titleOf(note),
        detail: [
          ...(tasks > 0 ? [vscode.l10n.t("Tasks done: {0}/{1}", doneTasks, tasks)] : []),
          vscode.l10n.t("Notes: {0}", notes),
        ].join(" · "),
        hint: vscode.l10n.t("Last change: {0}", displayAge(idleDays)),
        isHintUrgent: idleDays >= reviewDays,
        ...(tasks > 0 && { progress: doneTasks / tasks }),
      };
    });
    return {
      id: "projects",
      title: vscode.l10n.t("Projects"),
      count: projects.length,
      empty: vscode.l10n.t("No active project."),
      groups: grouped(items),
      ...(projects.length > items.length && {
        more: { label: vscode.l10n.t("Show all notes"), command: "holotyp.notes.focus" },
      }),
    };
  }

  #recent({ recent }: Dashboard): DashboardSection {
    const items = recent.slice(0, limits.recent).map((note) => ({
      id: this.#target({ path: note.path, start: 0 }),
      text: titleOf(note),
      ...(note.type !== undefined && { detail: note.type }),
    }));
    return {
      id: "recent",
      title: vscode.l10n.t("Recently modified"),
      empty: vscode.l10n.t("This knowledge base has no notes yet."),
      groups: grouped(items),
    };
  }

  /** Nothing if there is no activity in this period. */
  #activity({ activity }: Dashboard): DashboardSection[] {
    const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
    const inWeek = (weekdayOf(activity.at(-1)!.date) - firstWeekday() + 7) % 7;
    // Whole weeks, except the current one.
    const shown = activity.slice(-((activityWeeks - 1) * 7 + inWeek + 1));
    const total = (key: "created" | "completed") => shown.reduce((sum, day) => sum + day[key].length, 0);
    if (total("created") + total("completed") === 0) return [];
    const texts = (created: number, completed: number) => [
      ...(created > 0 ? [vscode.l10n.t("Notes created: {0}", created)] : []),
      ...(completed > 0 ? [vscode.l10n.t("Tasks done: {0}", completed)] : []),
    ];
    const days = shown.map(({ date, created, completed }): ActivityDay => {
      const { title } = displayDay(date);
      const count = created.length + completed.length;
      return {
        key: date,
        title,
        description: [title, ...texts(created.length, completed.length)].join(" · "),
        level: [1, 2, 4, 7].filter((step) => count >= step).length,
        groups: [
          ...(created.length > 0 ? [{
            title: `${title} · ${vscode.l10n.t("Notes created: {0}", created.length)}`,
            items: created.map((note) => ({
              id: this.#target({ path: note.path, start: 0 }),
              text: titleOf(note),
              ...(note.type !== undefined && { detail: note.type }),
            })),
          }] : []),
          ...(completed.length > 0 ? [{
            title: `${title} · ${vscode.l10n.t("Tasks done: {0}", completed.length)}`,
            items: completed.map(({ label, note, range }) => ({
              id: this.#target({ path: note.path, start: range.start }),
              text: label || vscode.l10n.t("Task without text"),
              detail: titleOf(note),
            })),
          }] : []),
        ],
      };
    });
    const weeks = Array.from({ length: activityWeeks }, (_, index) => {
      const week = days.slice(index * 7, (index + 1) * 7);
      const first = week.find(({ key }) => key.endsWith("-01"));
      return { ...(first && { month: displayMonth(first.key) }), days: week };
    });
    return [{
      id: "activity",
      title: vscode.l10n.t("Activity"),
      empty: "",
      groups: [],
      activity: {
        title: vscode.l10n.t("Last {0} weeks", activityWeeks),
        summary: texts(total("created"), total("completed")).join(" · "),
        weeks,
      },
    }];
  }

  /** Nothing if there is nothing to review. */
  #review({ review: { documents, contradictions, idleProjects, drafts, orphans } }: Dashboard): DashboardSection[] {
    const reasons = [
      {
        title: vscode.l10n.t("Documents to read again"),
        count: documents.length,
        items: documents.slice(0, reviewLimit).map(({ document, reviewed, outdated }) => {
          const changed = outdated.filter(({ state }) => state === "changed").length;
          const added = outdated.length - changed;
          return {
            id: this.#target({ path: document.path, start: 0 }),
            text: titleOf(document),
            detail: [
              ...(changed > 0 ? [vscode.l10n.t("Parts changed: {0}", changed)] : []),
              ...(added > 0 ? [vscode.l10n.t("Parts added: {0}", added)] : []),
              vscode.l10n.t("Reviewed on {0}", displayDate(reviewed)),
            ].join(" · "),
          };
        }),
      },
      {
        title: vscode.l10n.t("Contradictions"),
        count: contradictions.length,
        items: contradictions.slice(0, reviewLimit).map(({ from, to, relation }) => ({
          // Where the contradiction is declared.
          id: this.#target({ path: from.path, start: relation.range.start }),
          text: titleOf(from),
          detail: vscode.l10n.t("contradicts {0}", titleOf(to)),
        })),
      },
      {
        title: vscode.l10n.t("Idle projects"),
        count: idleProjects.length,
        items: idleProjects.slice(0, reviewLimit).map(({ note, lastChange }) => ({
          id: this.#target({ path: note.path, start: 0 }),
          text: titleOf(note),
          detail: displayDate(lastChange),
        })),
      },
      {
        title: vscode.l10n.t("Old drafts"),
        count: drafts.length,
        items: drafts.slice(0, reviewLimit).map(({ note, modified }) => ({
          id: this.#target({ path: note.path, start: 0 }),
          text: titleOf(note),
          detail: displayDate(modified),
        })),
      },
      {
        title: vscode.l10n.t("Orphan notes"),
        count: orphans.length,
        items: orphans.slice(0, reviewLimit).map((note) => ({
          id: this.#target({ path: note.path, start: 0 }),
          text: titleOf(note),
          ...(note.type !== undefined && { detail: note.type }),
        })),
      },
    ].filter(({ count }) => count > 0);
    if (reasons.length === 0) return [];
    return [{
      id: "review",
      isWide: true,
      title: vscode.l10n.t("To review"),
      count: reasons.reduce((sum, { count }) => sum + count, 0),
      empty: "",
      groups: reasons.map(({ title, count, items }) => ({
        // The number tells that some notes are not displayed.
        title: count > items.length ? `${title} (${count})` : title,
        items,
      })),
      ...(reasons.some(({ count, items }) => count > items.length) && {
        more: { label: vscode.l10n.t("Show all notes"), command: "holotyp.notes.focus" },
      }),
    }];
  }

  #problems({ problems }: Dashboard): DashboardSection {
    const items = problems.slice(0, limits.problems).map(({ path, note, errors, warnings, first }) => ({
      id: this.#target({ path, start: first.range.start }),
      text: note ? titleOf(note) : path,
      detail: [
        ...(errors > 0 ? [vscode.l10n.t("Errors: {0}", errors)] : []),
        ...(warnings > 0 ? [vscode.l10n.t("Warnings: {0}", warnings)] : []),
      ].join(" · "),
    }));
    return {
      id: "problems",
      title: vscode.l10n.t("Problems"),
      count: problems.length,
      empty: "",
      groups: grouped(items),
      more: { label: vscode.l10n.t("Show all problems"), command: "workbench.actions.view.problems" },
    };
  }

  #target(target: Target): number {
    const id = this.#nextId++;
    this.#targets.set(id, target);
    return id;
  }
}

function grouped(items: DashboardItem[]): DashboardSection["groups"] {
  return items.length > 0 ? [{ items }] : [];
}
