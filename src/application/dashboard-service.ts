import type { Diagnostic } from "../domain/diagnostic.ts";
import { addDays, dayNumber, localDate, toIsoDate, type Clock } from "../domain/environment.ts";
import type { FileHistory, IndexedNote, IndexStore } from "../domain/stores.ts";
import type { RelationEdge } from "../graph/note-graph.ts";
import type { GraphService } from "./graph-service.ts";
import type { DocumentReview, ReviewService } from "./review-service.ts";
import { titleOf } from "./note-groups.ts";
import type { SnapshotProvider } from "./snapshot.ts";
import type { NoteTask, Schedule, TaskGroup, TaskService } from "./task-service.ts";
import type { ValidationService } from "./validation-service.ts";

export interface ProjectSummary {
  note: IndexedNote;
  /** Notes that belong to the project, without its own. */
  notes: number;
  openTasks: number;
  doneTasks: number;
  /** Date of the last change of its files, or of those of its notes, `YYYY-MM-DD`. */
  lastChange: string;
  /** Days since then. */
  idleDays: number;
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
  /** Composite documents with parts to read again, those reviewed first at the beginning. */
  documents: DocumentReview[];
  /** Relations `contradicts`, once for two notes that contradict each other. */
  contradictions: RelationEdge[];
  /** Drafts whose file has not changed for `reviewDays` days, the oldest first, without idle projects. */
  drafts: OldDraft[];
  /** Active projects without any change for `reviewDays` days, the oldest first. */
  idleProjects: ProjectSummary[];
  /** Notes without any connection with another one, by title. */
  orphans: IndexedNote[];
}

/** What the notes themselves say about a day: changes to their text leave no trace. */
export interface ActivityDay {
  date: string;
  /** Notes created, even if they are now archived. */
  created: IndexedNote[];
  /** Tasks completed, if their date is written with `done`. */
  completed: NoteTask[];
}

/** Weeks of activity, the current one included. */
export const activityWeeks = 12;

/** Days without a change after which a draft or a project is to be reviewed. */
export const reviewDays = 30;

/** Days of the schedule, today included. */
const scheduledDays = 14;

/** Types that are not reviewed: captures are in the inbox, and daily notes stand on their own. */
const notReviewed = ["capture", "daily"];

export interface Dashboard {
  /** Without completed tasks. */
  tasks: TaskGroup[];
  schedule: Schedule;
  /** Captures to process, the oldest first. */
  inbox: IndexedNote[];
  /** Active projects, those with open tasks first. */
  projects: ProjectSummary[];
  /** Every note, those modified last first. */
  recent: IndexedNote[];
  /** Consecutive days until today, enough for `activityWeeks` weeks whatever their first day. */
  activity: ActivityDay[];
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
  readonly #history: FileHistory;
  readonly #reviews: Pick<ReviewService, "outdated">;
  readonly #clock: Clock;

  constructor(options: {
    index: Pick<IndexStore, "files">;
    snapshots: SnapshotProvider;
    tasks: TaskService;
    graph: Pick<GraphService, "orphans">;
    validation: ValidationService;
    reviews: Pick<ReviewService, "outdated">;
    history: FileHistory;
    clock: Clock;
  }) {
    this.#index = options.index;
    this.#snapshots = options.snapshots;
    this.#tasks = options.tasks;
    this.#graph = options.graph;
    this.#validation = options.validation;
    this.#history = options.history;
    this.#reviews = options.reviews;
    this.#clock = options.clock;
  }

  async summary(): Promise<Dashboard> {
    const recorded = await this.#history.changes();
    const snapshot = this.#snapshots.current();
    const active = snapshot.notes.filter(({ status }) => status !== "archived");
    const changes = this.#index
      .files()
      // A clone or a synchronization makes files look new. Conversely, a change can be recorded long after it was made.
      .map(({ path, mtime }) => ({ path, mtime: Math.min(mtime, recorded.get(path) ?? Infinity) }))
      .sort((a, b) => b.mtime - a.mtime)
      .flatMap(({ path, mtime }) => {
        const note = snapshot.note(path);
        return note ? [{ note, mtime }] : [];
      });
    const projects = this.#projects(active, new Map(changes.map(({ note, mtime }) => [note, mtime])));
    return {
      tasks: this.#tasks.groups().filter(({ name }) => name !== "done"),
      schedule: this.#tasks.schedule(scheduledDays),
      inbox: active
        .filter(({ type }) => type === "capture")
        .sort((a, b) => (a.created ?? "").localeCompare(b.created ?? "")),
      projects,
      recent: changes.map(({ note }) => note),
      activity: this.#activity(snapshot.notes),
      review: { documents: await this.#reviews.outdated(), ...this.#review(active, changes, projects) },
      problems: await this.#problems(),
    };
  }

  #activity(notes: IndexedNote[]): ActivityDay[] {
    const created = Map.groupBy(notes, (note) => note.created);
    const completed = Map.groupBy(this.#tasks.list({ includesArchived: true }).filter(({ done }) => done), (task) => task.completed);
    const today = toIsoDate(this.#clock.today());
    const days = activityWeeks * 7;
    return Array.from({ length: days }, (_, index) => {
      const date = addDays(today, index - days + 1);
      return { date, created: created.get(date) ?? [], completed: completed.get(date) ?? [] };
    });
  }

  /** @param changes Every note with the time of its last change, the most recent first. */
  #review(
    active: IndexedNote[],
    changes: { note: IndexedNote; mtime: number }[],
    projects: ProjectSummary[],
  ): Omit<Review, "documents"> {
    const idleProjects = projects
      .filter(({ idleDays }) => idleDays >= reviewDays)
      .sort((a, b) => b.idleDays - a.idleDays);
    const isIdle = new Set(idleProjects.map(({ note }) => note));
    const isActive = new Set(active);
    const reviewed = new Set(active.filter(({ type }) => !notReviewed.includes(type ?? "")));
    const { year, month, day } = this.#clock.today();
    // Midnight, in the user's time zone. `Date` accepts days outside of the month.
    const limit = new Date(year, month - 1, day - reviewDays + 1).getTime();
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
        .filter(({ note, mtime }) => note.status === "draft" && reviewed.has(note) && !isIdle.has(note) && mtime < limit)
        .map(({ note, mtime }) => ({ note, modified: toIsoDate(localDate(new Date(mtime))) }))
        .reverse(),
      idleProjects,
      orphans: this.#graph
        .orphans()
        .filter((note) => reviewed.has(note))
        .sort((a, b) => collator.compare(titleOf(a), titleOf(b))),
    };
  }

  /** @param changes Time of the last change of each note. */
  #projects(notes: IndexedNote[], changes: Map<IndexedNote, number>): ProjectSummary[] {
    const today = dayNumber(toIsoDate(this.#clock.today()));
    const tasks = this.#tasks.list();
    const collator = new Intl.Collator(undefined, { numeric: true });
    return notes
      .filter(({ type }) => type === "project")
      .map((note) => {
        const belongs = (item: IndexedNote) => item !== note && item.projects.includes(note.id);
        const own = tasks.filter((task: NoteTask) => task.note === note || belongs(task.note));
        const doneTasks = own.filter(({ done }) => done).length;
        const members = notes.filter(belongs);
        const time = Math.max(...[note, ...members].map((item) => changes.get(item) ?? 0));
        const lastChange = toIsoDate(localDate(new Date(time)));
        return {
          note, notes: members.length, openTasks: own.length - doneTasks, doneTasks,
          // A file can come from a computer whose clock is ahead.
          lastChange, idleDays: Math.max(0, today - dayNumber(lastChange)),
        };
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
