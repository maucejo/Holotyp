import type { Diagnostic } from "../domain/diagnostic.ts";
import { localDate, toIsoDate, type Clock } from "../domain/environment.ts";
import type { IndexedNote, IndexStore } from "../domain/stores.ts";
import type { RelationEdge } from "../graph/note-graph.ts";
import type { GraphService } from "./graph-service.ts";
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

export interface OldDraft {
  note: IndexedNote;
  /** Date of the last change of the file, `YYYY-MM-DD`. */
  modified: string;
}

/** Notes that deserve another look. A note can be there for several reasons. */
export interface Review {
  /** Relations `contradicts`, once for two notes that contradict each other. */
  contradictions: RelationEdge[];
  /** Drafts whose file has not changed for `draftDays` days, the oldest first. */
  drafts: OldDraft[];
  /** Notes without any connection with another one, by title. */
  orphans: IndexedNote[];
}

/** Days without a change after which a draft is to be reviewed. */
export const draftDays = 30;

/** Types that are not reviewed: captures are in the inbox, and daily notes stand on their own. */
const notReviewed = ["capture", "daily"];

export interface Dashboard {
  /** Without completed tasks. */
  tasks: TaskGroup[];
  /** Captures to process, the oldest first. */
  inbox: IndexedNote[];
  /** Active projects, those with open tasks first. */
  projects: ProjectSummary[];
  /** Notes modified last. */
  recent: IndexedNote[];
  /** Without archived notes. */
  review: Review;
  /** Files with errors or warnings, errors first. */
  problems: FileProblems[];
}

/** Gathers what needs attention in a base. */
export class DashboardService {
  readonly #index: Pick<IndexStore, "files">;
  readonly #snapshots: SnapshotProvider;
  readonly #tasks: TaskService;
  readonly #graph: Pick<GraphService, "orphans">;
  readonly #validation: ValidationService;
  readonly #clock: Clock;

  constructor(options: {
    index: Pick<IndexStore, "files">;
    snapshots: SnapshotProvider;
    tasks: TaskService;
    graph: Pick<GraphService, "orphans">;
    validation: ValidationService;
    clock: Clock;
  }) {
    this.#index = options.index;
    this.#snapshots = options.snapshots;
    this.#tasks = options.tasks;
    this.#graph = options.graph;
    this.#validation = options.validation;
    this.#clock = options.clock;
  }

  async summary(): Promise<Dashboard> {
    const snapshot = this.#snapshots.current();
    const active = snapshot.notes.filter(({ status }) => status !== "archived");
    const changes = this.#index
      .files()
      .sort((a, b) => b.mtime - a.mtime)
      .flatMap(({ path, mtime }) => {
        const note = snapshot.note(path);
        return note ? [{ note, mtime }] : [];
      });
    return {
      tasks: this.#tasks.groups().filter(({ name }) => name !== "done"),
      inbox: active
        .filter(({ type }) => type === "capture")
        .sort((a, b) => (a.created ?? "").localeCompare(b.created ?? "")),
      projects: this.#projects(active),
      recent: changes.map(({ note }) => note),
      review: this.#review(active, changes),
      problems: await this.#problems(),
    };
  }

  /** @param changes Every note with the time of its last change, the most recent first. */
  #review(active: IndexedNote[], changes: { note: IndexedNote; mtime: number }[]): Review {
    const isActive = new Set(active);
    const reviewed = new Set(active.filter(({ type }) => !notReviewed.includes(type ?? "")));
    const { year, month, day } = this.#clock.today();
    // Midnight, in the user's time zone. `Date` accepts days outside of the month.
    const limit = new Date(year, month - 1, day - draftDays + 1).getTime();
    const collator = new Intl.Collator(undefined, { numeric: true });

    const pairs = new Set<string>();
    const contradictions = this.#snapshots.current().relations.edges.filter(({ from, to, relation }) => {
      if (relation.type !== "contradicts" || !isActive.has(from) || !isActive.has(to)) return false;
      const pair = JSON.stringify([from.path, to.path].sort());
      if (pairs.has(pair)) return false;
      pairs.add(pair);
      return true;
    });
    return {
      contradictions,
      drafts: changes
        .filter(({ note, mtime }) => note.status === "draft" && reviewed.has(note) && mtime < limit)
        .map(({ note, mtime }) => ({ note, modified: toIsoDate(localDate(new Date(mtime))) }))
        .reverse(),
      orphans: this.#graph
        .orphans()
        .filter((note) => reviewed.has(note))
        .sort((a, b) => collator.compare(titleOf(a), titleOf(b))),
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
