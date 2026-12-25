import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { WorkspaceService, type Workspace } from "../../src/application/workspace-service.ts";
import { codes, note } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "", args: Record<string, string> = {}) =>
  note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });
const engine = new WorkspaceService({
  parserPath: new URL("../../src/parser/typst-parser.wasm", import.meta.url),
  clock: { today: () => ({ year: 2026, month: 12, day: 18 }) },
});

/** The first file is the most recent. */
async function open(files: Record<string, string>): Promise<Workspace> {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
  cpSync(join(import.meta.dirname, "../../templates"), join(root, "templates"), { recursive: true });
  Object.entries(files).forEach(([path, content], index) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
    utimesSync(join(root, path), 1e9 - index, 1e9 - index);
  });
  const workspace = await engine.open(root);
  onTestFinished(async () => {
    await workspace.close();
    rmSync(root, { recursive: true, force: true });
  });
  await workspace.index.updateAll();
  return workspace;
}

test("summary of a base", async () => {
  const project = { type: '"project"' };
  const member = { projects: `("${uuid(1)}",)` };
  const { dashboard } = await open({
    "b.typ": simple(2, '- [x] a\n- [ ] b #due("2026-12-01")', member),
    "a.typ": simple(1, "- [ ] c", project),
    "idle.typ": simple(3, "", project),
    "old.typ": simple(4, "- [ ] d", { ...project, status: '"archived"' }),
    "inbox/x.typ": simple(5, `#note-ref("${uuid(9)}")`, { type: '"capture"' }),
    "inbox/y.typ": simple(6, "", { type: '"capture"', created: "datetime(year: 2026, month: 1, day: 1)" }),
    "c.typ": simple(7, '#resource-link("/no.pdf") #citation("no")'),
  });
  const { tasks, inbox, projects, recent, problems } = await dashboard.summary();
  expect(tasks.map(({ name, tasks: items }) => [name, items.map(({ label }) => label)])).toEqual([
    ["overdue", ["b"]],
    ["undated", ["c"]],
  ]);
  expect(inbox.map(({ path }) => path)).toEqual(["inbox/y.typ", "inbox/x.typ"]);
  expect(projects.map(({ note: { path }, notes, openTasks, doneTasks }) => [path, { notes, openTasks, doneTasks }])).toEqual([
    ["a.typ", { notes: 1, openTasks: 2, doneTasks: 1 }],
    ["idle.typ", { notes: 0, openTasks: 0, doneTasks: 0 }],
  ]);
  expect(recent.slice(0, 3).map(({ path }) => path)).toEqual(["b.typ", "a.typ", "idle.typ"]);
  expect(problems.map(({ path, errors, warnings, first }) => [path, errors, warnings, first.code])).toEqual([
    ["inbox/x.typ", 1, 0, "PKM401"],
    ["c.typ", 0, 2, "PKM404"],
  ]);
});

test("tasks of the next days", async () => {
  const { dashboard } = await open({
    "a.typ": simple(1, [
      '- [ ] late #due("2026-12-17")', '- [ ] now #due("2026-12-18")', '- [x] done #due("2026-12-18")',
      '- [ ] low #due("2027-01-01") #priority("low")', '- [ ] high #due("2026-12-31") #priority("high")',
      '- [ ] normal #due("2026-12-31")', "- [ ] undated",
    ].join("\n")),
    "old.typ": simple(2, '- [ ] archived #due("2026-12-19")', { status: '"archived"' }),
  });
  const { schedule: { overdue, days } } = await dashboard.summary();
  expect(overdue.map(({ label }) => label)).toEqual(["late"]);
  expect(days).toHaveLength(14);
  expect([days[0]!.date, days[1]!.date, days[13]!.date]).toEqual(["2026-12-18", "2026-12-19", "2026-12-31"]);
  expect(days.flatMap(({ date, tasks }) => tasks.map(({ label }) => [date, label]))).toEqual([
    ["2026-12-18", "now"], ["2026-12-31", "high"], ["2026-12-31", "normal"],
  ]);
});

test("activity of the past weeks", async () => {
  const on = (month: number, day: number) => ({ created: `datetime(year: 2026, month: ${month}, day: ${day})` });
  const { dashboard } = await open({
    "a.typ": simple(1, '- [x] a #done("2026-12-18")\n- [x] no date\n- [ ] open', on(12, 18)),
    "b.typ": simple(2, '- [x] b #done("2026-09-26")\n- [x] too old #done("2026-09-25")', { ...on(9, 26), status: '"archived"' }),
    "c.typ": simple(3, "", on(9, 25)),
    "d.typ": simple(4, "", on(12, 19)),
  });
  const { activity } = await dashboard.summary();
  expect(activity).toHaveLength(84);
  expect(activity
    .filter(({ created, completed }) => created.length + completed.length > 0)
    .map(({ date, created, completed }) => [date, created.map(({ path }) => path), completed.map(({ label }) => label)]),
  ).toEqual([["2026-09-26", ["b.typ"], ["b"]], ["2026-12-18", ["a.typ"], ["a"]]]);
});

test("activity of the projects", async () => {
  const project = { type: '"project"' };
  const { root, index, dashboard } = await open({
    "idle.typ": simple(1, "", project),
    "older.typ": simple(2, "", project),
    "active.typ": simple(3, "", project),
    "archived.typ": simple(4, "", { ...project, status: '"archived"' }),
    "n.typ": simple(5, "", { projects: `("${uuid(3)}",)` }),
    "ignored.typ": simple(6, "", { projects: `("${uuid(1)}",)`, status: '"archived"' }),
    "ahead.typ": simple(7, "", project),
  });
  const touch = (path: string, date: Date) => utimesSync(join(root, path), date, date);
  // Today is December 18: 30 days ago is November 18.
  touch("idle.typ", new Date(2026, 10, 18, 23, 59));
  touch("n.typ", new Date(2026, 10, 19, 0, 1));
  touch("ignored.typ", new Date(2026, 11, 18));
  touch("ahead.typ", new Date(2026, 11, 20));
  await index.updateAll();
  const { projects, review } = await dashboard.summary();
  expect(Object.fromEntries(projects.map(({ note: { path }, lastChange, idleDays }) => [path, [lastChange, idleDays]])))
    .toMatchObject({ "idle.typ": ["2026-11-18", 30], "active.typ": ["2026-11-19", 29], "ahead.typ": ["2026-12-20", 0] });
  expect(review.idleProjects.map(({ note: { path } }) => path)).toEqual(["older.typ", "idle.typ"]);
  // Once for each project, although it is a draft. The note of an active project remains an old draft.
  expect(review.drafts.map(({ note: { path } }) => path)).toEqual(["active.typ"]);
});

test("notes to review", async () => {
  const draft = { status: '"draft"' };
  const stable = { status: '"stable"' };
  const link = `#note-ref("${uuid(1)}")`;
  const contradicts = (n: number) => ({ relations: `(contradicts: ("${uuid(n)}",))` });
  const { root, index, dashboard } = await open({
    "hub.typ": simple(1, "", stable),
    // Each one declares the same contradiction.
    "a.typ": simple(2, "", { ...contradicts(3), ...stable }),
    "b.typ": simple(3, "", { ...contradicts(2), ...stable }),
    "c.typ": simple(4, "", { ...contradicts(3), status: '"archived"' }),
    "d.typ": simple(5, "", { relations: `(supports: ("${uuid(3)}",))`, ...stable }),
    "draft-1.typ": simple(6, link, draft),
    "draft-2.typ": simple(7, link, draft),
    "limit.typ": simple(8, link, draft),
    "recent.typ": simple(9, link, draft),
    "stable.typ": simple(10, link, stable),
    "alone-10.typ": simple(20, "", { title: '"Alone 10"', ...draft }),
    "alone-9.typ": simple(21, "", { title: '"Alone 9"', ...stable }),
    "alone-archived.typ": simple(22, "", { status: '"archived"' }),
    "inbox/x.typ": simple(23, "", { type: '"capture"', ...draft }),
    "daily/x.typ": simple(24, "", { type: '"daily"', ...draft }),
  });
  // Today is December 18: 30 days ago is November 18.
  const touch = (path: string, date: Date) => utimesSync(join(root, path), date, date);
  touch("limit.typ", new Date(2026, 10, 18, 23, 59));
  touch("recent.typ", new Date(2026, 10, 19, 0, 1));
  await index.updateAll();

  const { contradictions, drafts, orphans } = (await dashboard.summary()).review;
  expect(contradictions.map(({ from, to }) => [from.path, to.path])).toEqual([["a.typ", "b.typ"]]);
  expect(drafts.map(({ note: { path } }) => path)).toEqual([
    "alone-10.typ", "draft-2.typ", "draft-1.typ", "limit.typ",
  ]);
  expect(drafts.at(-1)!.modified).toBe("2026-11-18");
  expect(orphans.map(({ path }) => path)).toEqual(["alone-9.typ", "alone-10.typ"]);
});

test("reading notes", async () => {
  const { root, index, bibliography, notes, completion } = await open({
    "bibliography/refs.bib": [
      "@book{zed, author = {Zed, A.}, title = {Last}, year = 2001}",
      '@book{gp2006, author = {Rasmussen, C. and Williams, C.}, title = {"Gaussian" Processes}, year = 2006}',
    ].join("\n"),
    "a.typ": simple(1, '#citation("gp2006") #citation("gp2006")'),
  });
  const [entry, other] = bibliography.list();
  expect(entry).toMatchObject({ key: "gp2006", citedBy: 1 });
  expect(entry).not.toHaveProperty("readingNote");
  expect(other?.key).toBe("zed");

  const { path } = await bibliography.createReadingNote(entry!);
  expect(path).toBe("notes/gaussian-processes.typ");
  expect(notes.get(path)).toMatchObject({ type: "literature", title: '"Gaussian" Processes' });
  const content = readFileSync(join(root, path), "utf8");
  expect(codes(content)).toEqual([]);
  expect(content).toMatch(/#citation\("gp2006"\)\n\n#bibliography\("\/bibliography\/refs.bib"\)\n$/);
  expect(bibliography.list()[0]).toMatchObject({ citedBy: 2, readingNote: { path } });

  // The key of the reference identifies its note, whatever its title.
  expect(notes.get(path)!.extra).toEqual({ "citation-key": "gp2006" });
  writeFileSync(join(root, path), content.replace(/title: .*/, 'title: "Last",'));
  await index.update([path]);
  expect(bibliography.list().map(({ key, readingNote }) => [key, readingNote?.path])).toEqual([
    ["gp2006", path], ["zed", undefined],
  ]);
  // Without a key, as before, the title does.
  writeFileSync(join(root, path), content.replace(/title: .*/, 'title: "Last",').replace(/ *extra: .*\n/, ""));
  await index.update([path]);
  expect(bibliography.list().map(({ key, readingNote }) => [key, readingNote?.path])).toEqual([
    ["gp2006", undefined], ["zed", path],
  ]);

  const source = '#citation("william")';
  const result = await completion.complete("a.typ", source, source.length - 2);
  expect(result?.items).toEqual([
    { kind: "citation", label: "gp2006", detail: 'Rasmussen & Williams, 2006 · "Gaussian" Processes', text: "gp2006" },
  ]);
});

test("citations of a reference", async () => {
  const { root, bibliography } = await open({
    "refs.bib": "@book{k, title = {T}}\n@book{other, title = {O}}",
    "b.typ": simple(1, 'As in #citation("k", supplement: [p. 2]).\n\nThen #citation("other") and #citation("k").', { title: '"Note 10"' }),
    "a.typ": simple(2, '#citation("k")', { title: '"Note 2"' }),
    "c.typ": simple(3, "k"),
  });
  const list = async (key: string) =>
    (await bibliography.citations(key)).map(({ path, title, supplement, excerpt }) => [path, title, supplement, excerpt]);
  expect(await list("k")).toEqual([
    ["a.typ", "Note 2", undefined, "[k]"],
    ["b.typ", "Note 10", "p. 2", "As in [k]."],
    ["b.typ", "Note 10", undefined, 'Then #citation("other") and [k].'],
  ]);
  expect(await list("absent")).toEqual([]);
  const [, second] = await bibliography.citations("k");
  const source = readFileSync(join(root, "b.typ"), "utf8");
  expect(source.slice(second!.range.start, second!.range.end)).toBe('citation("k", supplement: [p. 2])');
});
