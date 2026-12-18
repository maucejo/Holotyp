import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { WorkspaceService, type Workspace } from "../../src/application/workspace-service.ts";
import { note } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const simple = (n: number, body = "", args: Record<string, string> = {}) =>
  note(body, { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });
const repository = join(import.meta.dirname, "../..");
const configuration = readFileSync(join(repository, "base/pkm.typ"), "utf8");

let nextId = 100;
const engine = new WorkspaceService({
  parserPath: new URL("../../src/parser/typst-parser.wasm", import.meta.url),
  clock: { today: () => ({ year: 2026, month: 12, day: 18 }) },
  ids: { uuid: () => uuid(nextId++) },
});

async function open(files: Record<string, string>): Promise<Workspace> {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
  cpSync(join(repository, "templates"), join(root, "templates"), { recursive: true });
  for (const [path, content] of Object.entries({ "pkm.typ": configuration, ...files })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  const workspace = await engine.open(root);
  onTestFinished(async () => {
    await workspace.close();
    rmSync(root, { recursive: true, force: true });
  });
  await workspace.index.updateAll();
  return workspace;
}

test("tasks are grouped by due date", async () => {
  const { tasks } = await open({
    "notes/a.typ": simple(1, [
      `- [ ] See #note-ref("${uuid(2)}"), #note-ref("${uuid(9)}")`,
      '- [ ] later #due("2027-02-01")',
      '- [ ] soon, low #due("2027-01-01") #priority("low")',
      '- [ ] soon, high #due("2027-01-01") #priority("high")',
      '- [x] old #done("2026-01-01")',
      "- [x] undated",
    ].join("\n")),
    "notes/b.typ": simple(2, [
      '- [ ] urgent #priority("high")',
      '- [ ] now #due("2026-12-18")',
      '- [ ] late #due("2026-12-17")',
      '- [x] recent #done("2026-12-18") #due("2026-12-01")',
    ].join("\n")),
    "notes/c.typ": simple(3, "- [ ] hidden", { status: '"archived"' }),
  });
  expect(tasks.groups().map(({ name, tasks }) => [name, tasks.map(({ label }) => label)])).toEqual([
    ["overdue", ["late"]],
    ["today", ["now"]],
    ["upcoming", ["soon, high", "soon, low", "later"]],
    ["undated", ["urgent", "See Note 2, …"]],
    ["done", ["recent", "old", "undated"]],
  ]);
});

test("a task is toggled even if it has moved", async () => {
  const source = simple(1, "- [ ] same\n- [ ] other\n- [ ] same");
  const { tasks } = await open({ "notes/a.typ": source });
  const last = tasks.list()[2]!;
  const moved = source.replace("- [ ] same", "Text\n\n- [ ] same");
  const [mark, date] = await tasks.toggle(moved, last);
  expect(mark).toEqual({ start: moved.lastIndexOf("[ ]") + 1, end: moved.lastIndexOf("[ ]") + 2, text: "x" });
  expect(date?.text).toBe(' #done("2026-12-18")');
  await expect(tasks.toggle(source.replaceAll("same", "new"), last)).rejects.toThrow("changed");
  expect(await tasks.toggleAt(source, 0)).toBeUndefined();
  expect(await tasks.toggleAt(source, source.indexOf("- [ ] other"))).toHaveLength(2);
});

test("no date is added if the base has no `done` function", async () => {
  const { tasks } = await open({
    "pkm.typ": configuration.replace("due, priority, done,", ""),
    "notes/a.typ": simple(1, "- [ ] a"),
  });
  expect(await tasks.toggle(simple(1, "- [ ] a"), tasks.list()[0]!)).toHaveLength(1);
});

test("the daily note is created once", async () => {
  const { notes } = await open({});
  expect(await notes.daily()).toEqual({ path: "daily/2026-12-18.typ", created: true });
  expect(await notes.daily()).toEqual({ path: "daily/2026-12-18.typ", created: false });
  expect(notes.get("daily/2026-12-18.typ")).toMatchObject({ type: "daily", title: "2026-12-18" });
});

test("the modification date is replaced or added", async () => {
  const { notes } = await open({});
  const apply = (source: string) => {
    const { start, end, text } = notes.markModified(source)!;
    return source.slice(0, start) + text + source.slice(end);
  };
  const date = "datetime(year: 2026, month: 12, day: 18)";
  const added = apply(simple(1, "Text"));
  expect(added).toContain(`created: ${date},\n  modified: ${date},\n)`);
  expect(apply(added.replace(`modified: ${date}`, "modified: datetime(year: 2020, month: 1, day: 1)"))).toBe(added);
  expect(notes.markModified("Text")).toBeUndefined();
});

test("a capture becomes a note of another type", async () => {
  const { notes } = await open({ "notes/idea.typ": simple(1) });
  const { path } = await notes.capture("Idea");
  expect(path).toBe("inbox/idea.typ");
  expect(notes.get(path)).toMatchObject({ type: "capture", title: "Idea" });
  const source = simple(2, "", { type: '"capture"' });
  const { edit, path: moved } = await notes.convert(path, source, "concept");
  expect(moved).toBe("notes/idea-2.typ");
  expect(source.slice(0, edit.start) + edit.text + source.slice(edit.end)).toBe(simple(2));
  // The user's own organization is kept.
  expect((await notes.convert("elsewhere/idea.typ", source, "concept")).path).toBe("elsewhere/idea.typ");
  await expect(notes.convert(path, "Text", "concept")).rejects.toThrow("type");
});
