import type { Diagnostic } from "../domain/diagnostic.ts";
import type { IndexedNote, IndexStore } from "../domain/stores.ts";
import { titleOf } from "./note-groups.ts";
import type { SnapshotProvider } from "./snapshot.ts";
import type { NoteTask, TaskGroup, TaskService } from "./task-service.ts";
import type { ValidationService } from "./validation-service.ts";

export interface ProjectSummary {
  note: IndexedNote;
  /** Notes that belong to the project, without its own. */
  notes: number;
  openTasks: number;
  doneTasks: number;
}

export interface FileProblems {
  path: string;
  note?: IndexedNote;
  errors: number;
  warnings: number;
  /** The first of the most serious ones. */
  first: Diagnostic;
}

export interface Dashboard {
  /** Without completed tasks. */
  tasks: TaskGroup[];
  /** Captures to process, the oldest first. */
  inbox: IndexedNote[];
  /** Active projects, those with open tasks first. */
  projects: ProjectSummary[];
  /** Notes modified last. */
  recent: IndexedNote[];
  /** Files with errors or warnings, errors first. */
  problems: FileProblems[];
}

/** Gathers what needs attention in a base. */
export class DashboardService {
  readonly #index: Pick<IndexStore, "files">;
  readonly #snapshots: SnapshotProvider;
  readonly #tasks: TaskService;
  readonly #validation: ValidationService;

  constructor(
    index: Pick<IndexStore, "files">,
    snapshots: SnapshotProvider,
    tasks: TaskService,
    validation: ValidationService,
  ) {
    this.#index = index;
    this.#snapshots = snapshots;
    this.#tasks = tasks;
    this.#validation = validation;
  }

  async summary(): Promise<Dashboard> {
    const snapshot = this.#snapshots.current();
    const active = snapshot.notes.filter(({ status }) => status !== "archived");
    const recent = this.#index
      .files()
      .sort((a, b) => b.mtime - a.mtime)
      .flatMap(({ path }) => snapshot.note(path) ?? []);
    return {
      tasks: this.#tasks.groups().filter(({ name }) => name !== "done"),
      inbox: active
        .filter(({ type }) => type === "capture")
        .sort((a, b) => (a.created ?? "").localeCompare(b.created ?? "")),
      projects: this.#projects(active),
      recent,
      problems: await this.#problems(),
    };
  }

  #projects(notes: IndexedNote[]): ProjectSummary[] {
    const tasks = this.#tasks.list();
    const collator = new Intl.Collator(undefined, { numeric: true });
    return notes
      .filter(({ type }) => type === "project")
      .map((note) => {
        const belongs = (item: IndexedNote) => item !== note && item.projects.includes(note.id);
        const own = tasks.filter((task: NoteTask) => task.note === note || belongs(task.note));
        const doneTasks = own.filter(({ done }) => done).length;
        return { note, notes: notes.filter(belongs).length, openTasks: own.length - doneTasks, doneTasks };
      })
      .sort(
        (a, b) =>
          Number(b.openTasks > 0) - Number(a.openTasks > 0) ||
          collator.compare(titleOf(a.note), titleOf(b.note)),
      );
  }

  async #problems(): Promise<FileProblems[]> {
    const diagnostics = await this.#validation.base();
    const snapshot = this.#snapshots.current();
    return [...diagnostics]
      .flatMap(([path, items]): FileProblems[] => {
        const errors = items.filter(({ severity }) => severity === "error");
        const warnings = items.filter(({ severity }) => severity === "warning");
        const first = errors[0] ?? warnings[0];
        if (!first) return [];
        const note = snapshot.note(path);
        return [{ path, ...(note && { note }), errors: errors.length, warnings: warnings.length, first }];
      })
      .sort((a, b) => b.errors - a.errors || b.warnings - a.warnings || a.path.localeCompare(b.path));
  }
}
