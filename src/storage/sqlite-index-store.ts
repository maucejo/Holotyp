import { mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { Diagnostic, Range } from "../domain/diagnostic.ts";
import type { Fragment, ParsedFile, Reference, Section, Task } from "../domain/parsed-file.ts";
import type {
  BibliographyEntry,
  FileState,
  IndexChange,
  IndexedNote,
  IndexStore,
  SearchQuery,
  SearchResult,
  WordOccurrence,
} from "../domain/stores.ts";
import { indexVersion, schema } from "./schema.ts";

type Row = Record<string, string | number | null>;

/** Weights of the columns of `note_fts`: title, aliases, tags, description and body. */
const weights = "10, 5, 5, 2, 1";
/** Weights of an occurrence of a word, to compare two notes. */
const wordWeights = "CASE col WHEN 'title' THEN 5 WHEN 'aliases' THEN 5 WHEN 'tags' THEN 3 WHEN 'description' THEN 2 ELSE 1 END";

/** Delimiters of the matches in an excerpt: control characters, absent from documents. */
const [matchStart, matchEnd] = ["\u0002", "\u0003"];

/** SQLite result codes that mean that the file is not a usable database. */
const unusable = [11 /* SQLITE_CORRUPT */, 26 /* SQLITE_NOTADB */];

export class SqliteIndexStore implements IndexStore {
  readonly #db: DatabaseSync;
  readonly #statements = new Map<string, StatementSync>();

  /** Opens an index. One that is corrupted or of another version is replaced with an empty one. */
  constructor(path: string, { busyTimeout = 5000 } = {}) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    let db = open(path, busyTimeout);
    if (!db) {
      for (const suffix of ["", "-wal", "-shm"]) rmSync(path + suffix, { force: true });
      db = open(path, busyTimeout);
      if (!db) throw new Error(`Cannot create the index: ${path}`);
    }
    this.#db = db;
  }

  files(): FileState[] {
    return this.#all("SELECT path, mtime, size, hash FROM files ORDER BY path").map((row) => ({
      path: row.path as string,
      mtime: row.mtime as number,
      size: row.size as number,
      hash: row.hash as string,
    }));
  }

  apply(changes: IndexChange[]): void {
    this.#transaction(() => {
      for (const change of changes) {
        if (change.type === "delete") {
          this.#delete(change.path);
        } else if (change.type === "touch") {
          const { path, mtime, size, hash } = change.file;
          this.#run("UPDATE files SET mtime = ?, size = ?, hash = ? WHERE path = ?", mtime, size, hash, path);
        } else {
          this.#delete(change.file.path);
          this.#insert(change.file, change.parsed);
        }
      }
    });
  }

  notes(): IndexedNote[] {
    const sections = this.#byFile("sections");
    const fragments = this.#byFile("fragments");
    const tags = this.#byFile("note_tags");
    const aliases = this.#byFile("aliases");
    const projects = this.#byFile("project_notes");
    const relations = this.#byFile("relations");
    const links = this.#byFile("links");
    const tasks = this.#byFile("tasks");
    const lists = this.#byFile("lists");
    return this.#all(
      "SELECT notes.*, files.path FROM notes JOIN files ON files.id = notes.file ORDER BY path",
    ).map((row) => {
      const file = row.file as number;
      return {
        ...optional({
          schemaVersion: row.schema_version as number | null,
          title: row.title as string | null,
          type: row.type as string | null,
          status: row.status as string | null,
          created: row.created as string | null,
          modified: row.modified as string | null,
          description: row.description as string | null,
          projectsRange: range(row.projects_start, row.projects_end),
        }),
        id: row.id as string,
        path: row.path as string,
        authors: JSON.parse(row.authors as string),
        tags: (tags.get(file) ?? []).map(({ name }) => name as string),
        aliases: (aliases.get(file) ?? []).map(({ name }) => name as string),
        projects: (projects.get(file) ?? []).map(({ project }) => project as string),
        relations: (relations.get(file) ?? []).map(({ type, target, start, end }) => ({
          type: type as string,
          target: target as string,
          range: { start: start as number, end: end as number },
        })),
        extra: JSON.parse(row.extra as string),
        wordCount: row.word_count as number,
        idRange: range(row.id_start, row.id_end)!,
        sections: (sections.get(file) ?? []).map(toSection),
        fragments: (fragments.get(file) ?? []).map(toFragment),
        references: (links.get(file) ?? []).map(toReference),
        tasks: (tasks.get(file) ?? []).map(toTask),
        lists: (lists.get(file) ?? []).map(({ query }) => JSON.parse(query as string)),
      };
    });
  }

  diagnostics(): Map<string, Diagnostic[]> {
    const result = new Map<string, Diagnostic[]>();
    for (const row of this.#all(
      "SELECT d.*, files.path FROM diagnostics d JOIN files ON files.id = d.file ORDER BY path, position",
    )) {
      const path = row.path as string;
      if (!result.has(path)) result.set(path, []);
      result.get(path)!.push({
        code: row.code as Diagnostic["code"],
        severity: row.severity as Diagnostic["severity"],
        message: row.message as string,
        range: range(row.start, row.end)!,
      });
    }
    return result;
  }

  citations(): BibliographyEntry[] {
    return this.#citations("=");
  }

  duplicateCitations(): BibliographyEntry[] {
    return this.#citations(">");
  }

  /** Entries that are the first with their key (`=`), or the others (`>`). */
  #citations(comparison: "=" | ">"): BibliographyEntry[] {
    return this.#all(
      `SELECT * FROM citations c
       WHERE position ${comparison} (SELECT MIN(position) FROM citations WHERE key = c.key)
       ORDER BY key, position`,
    ).map((row) => ({
      key: row.key as string,
      type: row.type as string,
      ...optional({ title: row.title as string | null, year: row.year as string | null }),
      authors: JSON.parse(row.authors as string),
      path: row.path as string,
      range: range(row.start, row.end)!,
    }));
  }

  setCitations(citations: BibliographyEntry[]): void {
    this.#transaction(() => {
      this.#run("DELETE FROM citations");
      citations.forEach(({ key, type, title, authors, year, path, range: { start, end } }, position) => {
        this.#values("citations", position, key, type, title, JSON.stringify(authors), year, path, start, end);
      });
    });
  }

  search({ terms, type, status, tag, projects, limit }: SearchQuery): SearchResult[] {
    const conditions: string[] = [];
    const values: (string | number)[] = [];
    const filter = (condition: string, value: string | undefined) => {
      if (value === undefined) return;
      conditions.push(condition);
      values.push(value);
    };
    // Quoting makes FTS5 operators ordinary text.
    const quoted = (term: string) => `"${term.replaceAll('"', '""')}"*`;
    const match = terms.map((variants) => `(${variants.map(quoted).join(" OR ")})`).join(" AND ");
    if (terms.length > 0) filter("note_fts MATCH ?", match);
    filter("notes.type = ?", type);
    filter("notes.status = ?", status);
    filter(
      "EXISTS (SELECT 1 FROM note_tags WHERE file = notes.file AND key = ?)",
      tag?.toLowerCase(),
    );
    if (projects) {
      const list = projects.map(() => "?").join(", ");
      conditions.push(
        `(notes.id IN (${list}) OR EXISTS (SELECT 1 FROM project_notes WHERE file = notes.file AND project IN (${list})))`,
      );
      values.push(...projects, ...projects);
    }
    const [excerpt, order] =
      terms.length > 0
        ? [`snippet(note_fts, 4, '${matchStart}', '${matchEnd}', '…', 24)`, `bm25(note_fts, ${weights}),`]
        : ["substr(note_fts.body, 1, 160)", ""];
    return this.#all(
      `SELECT files.path, notes.id, notes.title, notes.type, notes.status, ${excerpt} AS excerpt
       FROM note_fts JOIN notes ON notes.file = note_fts.rowid JOIN files ON files.id = notes.file
       ${conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : ""}
       ORDER BY ${order} notes.title COLLATE NOCASE, files.path LIMIT ?`,
      ...values,
      limit,
    ).map((row) => ({
      path: row.path as string,
      id: row.id as string,
      ...optional({
        title: row.title as string | null,
        type: row.type as string | null,
        status: row.status as string | null,
      }),
      excerpt: toExcerpt(row.excerpt as string),
    }));
  }

  wordCounts(words: string[], path: string): Map<string, number> {
    const file = this.#all("SELECT id FROM files WHERE path = ?", path)[0]?.id ?? -1;
    const counts = new Map<string, number>();
    for (const word of words) {
      const count = (this.#all("SELECT doc FROM temp.words WHERE term = ?", word)[0]?.doc ?? 0) as number;
      // The note itself only matters for rare words: looking for it takes longer for the others.
      const others = count > 1 ? count : this.#all(
        "SELECT 1 FROM temp.word_places WHERE term = ? AND doc <> ? LIMIT 1", word, file as number,
      ).length;
      if (others > 0) counts.set(word, others);
    }
    return counts;
  }

  wordOccurrences(words: string[]): WordOccurrence[] {
    return words.flatMap((word) =>
      this.#all(
        `SELECT files.path, SUM(${wordWeights}) AS weight FROM temp.word_places JOIN files ON files.id = doc
         WHERE term = ? GROUP BY doc`,
        word,
      ).map(({ path, weight }) => ({ word, path: path as string, weight: weight as number })),
    );
  }

  revision(): string {
    // `data_version` follows the other connections, and `total_changes` this one.
    const { data_version: others } = this.#all("PRAGMA data_version")[0]!;
    const { changes } = this.#all("SELECT total_changes() AS changes")[0]!;
    return `${others}:${changes}`;
  }

  clear(): void {
    this.#transaction(() => {
      for (const table of ["files", "citations", "note_fts"]) this.#run(`DELETE FROM ${table}`);
    });
  }

  close(): void {
    this.#statements.clear();
    this.#db.close();
  }

  #delete(path: string): void {
    this.#run("DELETE FROM note_fts WHERE rowid = (SELECT id FROM files WHERE path = ?)", path);
    this.#run("DELETE FROM files WHERE path = ?", path);
  }

  #insert({ path, mtime, size, hash }: FileState, parsed: ParsedFile): void {
    const file = Number(
      this.#run("INSERT INTO files (path, mtime, size, hash) VALUES (?, ?, ?, ?)", path, mtime, size, hash)
        .lastInsertRowid,
    );
    parsed.diagnostics.forEach(({ code, severity, message, range: { start, end } }, position) => {
      this.#values("diagnostics", file, position, code, severity, message, start, end);
    });

    const { note, declaration } = parsed;
    if (!note || !declaration) return;
    const argument = (name: string) => declaration.args.find((arg) => arg.name === name)?.value;
    const id = argument("id") ?? declaration.range;
    const projects = argument("projects");
    this.#values(
      "notes", file, note.id, note.schemaVersion, note.title, note.type, note.status, note.created,
      note.modified, JSON.stringify(note.authors), note.description, JSON.stringify(note.extra), countWords(parsed.text),
      id.start, id.end, projects?.start, projects?.end,
    );
    parsed.sections.forEach(({ anchor, title, level, range: { start, end } }, position) => {
      this.#values("sections", file, position, anchor, title, level, start, end);
    });
    parsed.fragments.forEach(({ anchor, uid, uidRange, range: { start, end } }, position) => {
      this.#values("fragments", file, position, anchor, uid, uidRange?.start, uidRange?.end, start, end);
    });
    note.tags.forEach((name, position) => {
      this.#values("note_tags", file, position, name.toLowerCase(), name);
    });
    note.aliases.forEach((name, position) => this.#values("aliases", file, position, name));
    note.projects.forEach((project, position) => {
      this.#values("project_notes", file, position, project);
    });
    note.relations.forEach(({ type, target, range: { start, end } }, position) => {
      this.#values("relations", file, position, type, target, start, end);
    });
    parsed.references.forEach((reference, position) => {
      const { start, end } = reference.range;
      const [target, anchor] =
        reference.kind === "resource" ? [reference.path]
        : reference.kind === "citation" ? [reference.key]
        : [reference.id, reference.anchor];
      this.#values(
        "links", file, position, reference.kind, target, anchor,
        reference.kind === "citation" ? reference.supplement : undefined, start, end,
        reference.targetRange.start, reference.targetRange.end,
      );
    });
    parsed.tasks.forEach(({ text, done, due, priority, completed, range: { start, end } }, position) => {
      this.#values("tasks", file, position, text, Number(done), due, priority, completed, start, end);
    });
    parsed.lists.forEach((query, position) => this.#values("lists", file, position, JSON.stringify(query)));
    this.#run(
      "INSERT INTO note_fts (rowid, title, aliases, tags, description, body) VALUES (?, ?, ?, ?, ?, ?)",
      file, note.title ?? "", note.aliases.join("\n"), note.tags.join("\n"),
      note.description ?? "", parsed.text,
    );
  }

  /** Inserts a row, with a value for each column. */
  #values(table: string, ...values: (string | number | undefined)[]): void {
    const row = values.map((value) => value ?? null);
    this.#run(`INSERT INTO ${table} VALUES (${row.map(() => "?").join(", ")})`, ...row);
  }

  #byFile(table: string): Map<number, Row[]> {
    const rows = this.#all(`SELECT * FROM ${table} ORDER BY file, position`);
    return Map.groupBy(rows, (row) => row.file as number);
  }

  #all(sql: string, ...values: (string | number)[]): Row[] {
    return this.#prepare(sql).all(...values) as Row[];
  }

  #run(sql: string, ...values: (string | number | null)[]) {
    return this.#prepare(sql).run(...values);
  }

  #prepare(sql: string): StatementSync {
    let statement = this.#statements.get(sql);
    if (!statement) {
      statement = this.#db.prepare(sql);
      this.#statements.set(sql, statement);
    }
    return statement;
  }

  #transaction(action: () => void): void {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      action();
      this.#db.exec("COMMIT");
    } catch (error) {
      // SQLite may already have rolled back, for instance if the disk is full.
      if (this.#db.isTransaction) this.#db.exec("ROLLBACK");
      throw error;
    }
  }
}

/** Returns `undefined` if the file must be replaced. */
function open(path: string, busyTimeout: number): DatabaseSync | undefined {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(path);
    // Another VSCode window may have opened the same base.
    db.exec(`PRAGMA busy_timeout = ${Math.trunc(busyTimeout)}`);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    db.exec("BEGIN IMMEDIATE");
    if (!db.prepare("SELECT 1 FROM sqlite_schema LIMIT 1").get()) {
      db.exec(schema);
      db.prepare("INSERT INTO index_state VALUES ('version', ?)").run(String(indexVersion));
    }
    db.exec("COMMIT");
    const hasState = db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'index_state'").get();
    const version = hasState
      ? (db.prepare("SELECT value FROM index_state WHERE key = 'version'").get() as Row | undefined)
      : undefined;
    if (version?.value === String(indexVersion)) {
      // Views of the full-text index, which belong to this connection and store nothing.
      db.exec(`CREATE VIRTUAL TABLE temp.words USING fts5vocab(main, note_fts, row);
               CREATE VIRTUAL TABLE temp.word_places USING fts5vocab(main, note_fts, instance);`);
      return db;
    }
    db.close();
    return undefined;
  } catch (error) {
    db?.close();
    // Any other error, such as a locked database, does not justify deleting the index.
    if (unusable.includes((error as { errcode?: number }).errcode ?? 0)) return undefined;
    throw error;
  }
}

function toSection(row: Row): Section {
  return {
    ...optional({ anchor: row.anchor as string | null }),
    title: row.title as string,
    level: row.level as number,
    range: range(row.start, row.end)!,
  };
}

function toFragment(row: Row): Fragment {
  return {
    anchor: row.anchor as string,
    ...optional({ uid: row.uid as string | null, uidRange: range(row.uid_start, row.uid_end) }),
    range: range(row.start, row.end)!,
  };
}

function toTask(row: Row): Task {
  return {
    text: row.text as string,
    done: row.done === 1,
    ...optional({
      due: row.due as string | null,
      priority: row.priority as Task["priority"] | null,
      completed: row.completed as string | null,
    }),
    range: range(row.start, row.end)!,
  };
}

function toReference(row: Row): Reference {
  const kind = row.kind as Reference["kind"];
  const target = row.target as string;
  const ranges = {
    range: range(row.start, row.end)!,
    targetRange: range(row.target_start, row.target_end)!,
  };
  if (kind === "resource") return { kind, path: target, ...ranges };
  if (kind === "citation") {
    return { kind, key: target, ...optional({ supplement: row.supplement as string | null }), ...ranges };
  }
  return { kind, id: target, ...optional({ anchor: row.anchor as string | null }), ...ranges };
}

function toExcerpt(marked: string): SearchResult["excerpt"] {
  let text = "";
  const matches: Range[] = [];
  let start = 0;
  for (const part of marked.replace(/\s+/g, " ").split(/([\u0002\u0003])/)) {
    if (part === matchStart) start = text.length;
    else if (part === matchEnd) matches.push({ start, end: text.length });
    else text += part;
  }
  return { text, matches };
}

function range(start: Row[string] | undefined, end: Row[string] | undefined): Range | undefined {
  return typeof start === "number" && typeof end === "number" ? { start, end } : undefined;
}

/** Removes null and undefined properties. */
function optional<T extends object>(value: T): { [K in keyof T]?: NonNullable<T[K]> } {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== null && item !== undefined),
  ) as { [K in keyof T]?: NonNullable<T[K]> };
}

function countWords(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}
