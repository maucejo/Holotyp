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
  expect(projects.map(({ note: { path }, ...counts }) => [path, counts])).toEqual([
    ["a.typ", { notes: 1, openTasks: 2, doneTasks: 1 }],
    ["idle.typ", { notes: 0, openTasks: 0, doneTasks: 0 }],
  ]);
  expect(recent.slice(0, 3).map(({ path }) => path)).toEqual(["b.typ", "a.typ", "idle.typ"]);
  expect(problems.map(({ path, errors, warnings, first }) => [path, errors, warnings, first.code])).toEqual([
    ["inbox/x.typ", 1, 0, "PKM401"],
    ["c.typ", 0, 2, "PKM404"],
  ]);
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
