import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { WorkspaceService } from "../../src/application/workspace-service.ts";
import { GitHistory } from "../../src/storage/git-history.ts";
import { note } from "../support/parser.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const parserPath = new URL("../../src/parser/typst-parser.wasm", import.meta.url);

function repository() {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: root, stdio: "pipe" });
  git("init", "--quiet");
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  return {
    root, git, write,
    commit(date: string) {
      git("add", "--all");
      git("commit", "--quiet", "--message", "Test", "--date", `${date}T12:00:00Z`);
    },
  };
}

const days = (dates: Map<string, number>) =>
  Object.fromEntries([...dates].map(([path, time]) => [path, new Date(time).toISOString().slice(0, 10)]));

test("date of the last commit of each file", async () => {
  const { root, git, write, commit } = repository();
  const history = new GitHistory(join(root, "base"), async () => "git");
  write("base/a.typ", "a");
  // No commit yet.
  expect(await history.changes()).toEqual(new Map());
  write("base/sub/é b.typ", "b");
  write("outside.typ", "o");
  commit("2026-01-01");
  write("base/a.typ", "a2");
  commit("2026-02-01");
  expect(days(await history.changes())).toEqual({ "a.typ": "2026-02-01", "sub/é b.typ": "2026-01-01" });

  // Files that are modified, staged, new, moved or deleted.
  write("base/a.typ", "a3");
  write("base/new.typ", "n");
  expect(days(await history.changes())).toEqual({ "sub/é b.typ": "2026-01-01" });
  git("add", "--all");
  expect(days(await history.changes())).toEqual({ "sub/é b.typ": "2026-01-01" });
  commit("2026-03-01");
  renameSync(join(root, "base/sub/é b.typ"), join(root, "base/c.typ"));
  expect(days(await history.changes())).toEqual({ "a.typ": "2026-03-01", "new.typ": "2026-03-01" });
});

test("a merge does not change the date of the files it brings", async () => {
  const { root, git, write, commit } = repository();
  write("a.typ", "a");
  write("both.typ", "one\n");
  commit("2026-01-01");
  git("branch", "other");
  write("both.typ", "two\n");
  commit("2026-02-01");
  git("checkout", "--quiet", "other");
  write("a.typ", "a2");
  write("both.typ", "three\n");
  commit("2026-03-01");
  // The conflict is resolved in the merge.
  expect(() => git("merge", "--quiet", "@{-1}")).toThrow();
  write("both.typ", "four\n");
  commit("2026-04-01");
  expect(days(await new GitHistory(root, async () => "git").changes())).toEqual({ "a.typ": "2026-03-01", "both.typ": "2026-04-01" });
});

test("without Git or a repository", async () => {
  const root = mkdtempSync(join(tmpdir(), "holotyp-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const program of [undefined, "git", join(root, "missing")]) {
    expect(await new GitHistory(root, async () => program).changes()).toEqual(new Map());
  }
});

test("the dashboard of a base that has just been cloned", async () => {
  const { root, write, commit } = repository();
  const draft = (n: number, args: Record<string, string> = {}) => note("", { id: `"${uuid(n)}"`, title: `"Note ${n}"`, ...args });
  write("old.typ", draft(1));
  write("modified.typ", draft(2));
  write("project.typ", draft(3, { type: '"project"' }));
  write("edited-before.typ", draft(4));
  commit("2026-01-01");
  write("recent.typ", draft(5));
  write("edited-before.typ", draft(4, { status: '"stable"' }));
  commit("2026-12-10");
  write("modified.typ", `${draft(2)}\nText`);
  // The files are new, except one that was modified some time before its commit.
  for (const path of ["old.typ", "modified.typ", "project.typ", "recent.typ"]) {
    utimesSync(join(root, path), new Date("2026-12-18T10:00:00Z"), new Date("2026-12-18T10:00:00Z"));
  }
  utimesSync(join(root, "edited-before.typ"), new Date("2026-12-05T10:00:00Z"), new Date("2026-12-05T10:00:00Z"));

  const summary = async (options: object) => {
    const engine = new WorkspaceService({ parserPath, clock: { today: () => ({ year: 2026, month: 12, day: 18 }) }, ...options });
    const workspace = await engine.open(root);
    await workspace.index.updateAll();
    const { review, recent } = await workspace.dashboard.summary();
    await workspace.close();
    return {
      drafts: review.drafts.map(({ note: { path }, modified }) => [path, modified]),
      projects: review.idleProjects.map(({ note: { path }, lastChange }) => [path, lastChange]),
      recent: recent.map(({ path }) => path).slice(0, 3),
    };
  };
  expect(await summary({})).toMatchObject({ drafts: [], projects: [] });
  expect(await summary({ git: async () => "git" })).toEqual({
    drafts: [["old.typ", "2026-01-01"]],
    projects: [["project.typ", "2026-01-01"]],
    recent: ["modified.typ", "recent.typ", "edited-before.typ"],
  });
});
