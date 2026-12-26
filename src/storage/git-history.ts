import { execFile } from "node:child_process";
import type { FileHistory } from "../domain/stores.ts";

/** Starts the time of a commit in the output of `git log`: absent from the names of files. */
const mark = "\u0001";

/** Reads the history of a base with Git, if the base is in a repository. */
export class GitHistory implements FileHistory {
  readonly #root: string;
  readonly #program: () => Promise<string | undefined>;
  /** Dates of the files in a commit, which never change. */
  #known: { commit: string; dates: Map<string, number> } | undefined;

  /** @param program Location of Git, or `undefined` if it is not available. */
  constructor(root: string, program: () => Promise<string | undefined>) {
    this.#root = root;
    this.#program = program;
  }

  async changes(): Promise<Map<string, number>> {
    try {
      const program = await this.#program();
      return program === undefined ? new Map() : await this.#read(program);
    } catch {
      // Without Git, a repository or a commit, only the files themselves give dates.
      return new Map();
    }
  }

  async #read(program: string): Promise<Map<string, number>> {
    const git = (...args: string[]) => run(program, args, this.#root);
    // Folder of the base in the repository, such as `notes/`.
    const [prefix = "", commit = ""] = (await git("rev-parse", "--show-prefix", "HEAD")).split(/\r?\n/);
    const [log, status] = await Promise.all([
      this.#known?.commit === commit
        ? undefined
        // `-c`: a merge only counts for the files that differ from every parent.
        : git("log", "--no-show-signature", `--format=${mark}%at`, "--name-only", "-z", "-c", "--no-renames", "--relative", commit, "--", "."),
      git("status", "--porcelain=v1", "-z", "--untracked-files=all", "--no-renames", "--", "."),
    ]);
    if (log !== undefined) this.#known = { commit, dates: parseLog(log) };
    const dates = new Map(this.#known!.dates);
    // Two letters and a space, then the path from the root of the repository.
    for (const entry of status.split("\0")) dates.delete(entry.slice(3 + prefix.length));
    return dates;
  }
}

function parseLog(log: string): Map<string, number> {
  const dates = new Map<string, number>();
  let time = 0;
  for (const token of log.split("\0")) {
    const text = token.replace(/^\n/, "");
    if (text.startsWith(mark)) time = Number(text.slice(mark.length)) * 1000;
    // The most recent commits come first.
    else if (text !== "" && !dates.has(text)) dates.set(text, time);
  }
  return dates;
}

function run(program: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      program,
      // Must not disturb another Git command in progress.
      ["--no-optional-locks", ...args],
      { cwd, maxBuffer: 1 << 28, timeout: 20_000, windowsHide: true },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}
