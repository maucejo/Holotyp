import { addDays, toIsoDate, type Clock } from "../domain/environment.ts";
import type { Task } from "../domain/parsed-file.ts";
import type { FileStore, IndexedNote } from "../domain/stores.ts";
import { definedNames } from "../extraction/configuration.ts";
import { toggleTask, type TaskEdit, type TaskItem } from "../extraction/tasks.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { titleOf } from "./note-groups.ts";
import type { SnapshotProvider } from "./snapshot.ts";

/** A task and the note that contains it. */
export interface NoteTask extends Task {
  note: IndexedNote;
  /** Text with the titles of the notes it refers to. */
  label: string;
}

export type TaskGroupName = "overdue" | "today" | "upcoming" | "undated" | "done";

export interface TaskGroup {
  name: TaskGroupName;
  tasks: NoteTask[];
}

/** Tasks to do that are late, or due on one of the next days. */
export interface Schedule {
  overdue: NoteTask[];
  /** Consecutive days from today, including those without tasks. */
  days: { date: string; tasks: NoteTask[] }[];
}

const ranks = { high: 0, normal: 1, low: 2 };

/** Tasks written in the notes. */
export class TaskService {
  readonly #parser: SyntaxParser;
  readonly #files: Pick<FileStore, "read">;
  readonly #snapshots: SnapshotProvider;
  readonly #clock: Clock;

  constructor(dependencies: {
    syntaxParser: SyntaxParser;
    files: Pick<FileStore, "read">;
    snapshots: SnapshotProvider;
    clock: Clock;
  }) {
    this.#parser = dependencies.syntaxParser;
    this.#files = dependencies.files;
    this.#snapshots = dependencies.snapshots;
    this.#clock = dependencies.clock;
  }

  /** Tasks of every note, by note and in document order. Those of archived notes are left out by default. */
  list({ includesArchived = false } = {}): NoteTask[] {
    return this.#snapshots
      .current()
      .notes.filter(({ status }) => includesArchived || status !== "archived")
      .flatMap((note) => note.tasks.map((task) => ({ ...task, note, label: this.#label(task, note) })));
  }

  /** Tasks by due date, the most urgent first. Groups without tasks are left out. */
  groups(): TaskGroup[] {
    const today = toIsoDate(this.#clock.today());
    const nameOf = ({ done, due }: Task): TaskGroupName => {
      if (done) return "done";
      if (due === undefined) return "undated";
      return due < today ? "overdue" : due === today ? "today" : "upcoming";
    };
    const tasks = Map.groupBy(this.list(), nameOf);
    const urgency = (a: NoteTask, b: NoteTask) =>
      (a.due ?? "").localeCompare(b.due ?? "") ||
      ranks[a.priority ?? "normal"] - ranks[b.priority ?? "normal"];
    const recency = (a: NoteTask, b: NoteTask) => (b.completed ?? "").localeCompare(a.completed ?? "");
    return (["overdue", "today", "upcoming", "undated", "done"] as const).flatMap((name) => {
      const group = tasks.get(name);
      return group ? [{ name, tasks: group.sort(name === "done" ? recency : urgency) }] : [];
    });
  }

  /** Tasks of a number of days, today included, with the same order as in the groups. */
  schedule(days: number): Schedule {
    const groups = new Map(this.groups().map(({ name, tasks }) => [name, tasks]));
    const next = Map.groupBy([...(groups.get("today") ?? []), ...(groups.get("upcoming") ?? [])], ({ due }) => due);
    const today = toIsoDate(this.#clock.today());
    return {
      overdue: groups.get("overdue") ?? [],
      days: Array.from({ length: days }, (_, index) => {
        const date = addDays(today, index);
        return { date, tasks: next.get(date) ?? [] };
      }),
    };
  }

  /** Edits that check or uncheck a task of the index, in the current content of its note. */
  async toggle(source: string, { text, done, range }: Task): Promise<TaskEdit[]> {
    const edits = await this.#toggle(source, (tasks) => {
      const distance = ({ task }: TaskItem) => Math.abs(task.range.start - range.start);
      return tasks
        .filter(({ task }) => task.text === text && task.done === done)
        .sort((a, b) => distance(a) - distance(b))[0];
    });
    if (!edits) throw new Error("This task has changed in the meantime.");
    return edits;
  }

  /** Edits that check or uncheck the task at an offset, or `undefined` if there is none. */
  toggleAt(source: string, offset: number): Promise<TaskEdit[] | undefined> {
    return this.#toggle(source, (tasks) =>
      // The last one is the innermost.
      tasks.findLast(({ item }) => item.start <= offset && offset <= item.end),
    );
  }

  async #toggle(source: string, find: (tasks: TaskItem[]) => TaskItem | undefined) {
    // A note would no longer compile if `done` did not exist: the base may have an older package.
    const names = definedNames(this.#parser, await this.#files.read("pkm.typ"));
    const today = names?.includes("done") ? toIsoDate(this.#clock.today()) : undefined;
    return toggleTask(this.#parser, source, find, today);
  }

  #label(task: Task, note: IndexedNote): string {
    const { resolver } = this.#snapshots.current();
    const titles = note.references.flatMap((reference) => {
      const { start, end } = reference.range;
      if (start < task.range.start || end > task.range.end) return [];
      if (reference.kind === "citation") return [reference.key];
      if (reference.kind !== "ref") return [];
      const target = resolver.resolve(reference.id, reference.anchor);
      return [target.found ? titleOf(target.note) : "…"];
    });
    return task.text.replace(/\uFFFC/g, () => titles.shift() ?? "…");
  }
}
