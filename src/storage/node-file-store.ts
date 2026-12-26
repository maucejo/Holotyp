import { createHash, randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { setTimeout } from "node:timers/promises";
import type { FileInfo, FileStore } from "../domain/stores.ts";

export class NodeFileStore implements FileStore {
  readonly #root: string;

  constructor(root: string) {
    this.#root = resolve(root);
  }

  async list(onFailure?: (path: string, error: unknown) => void): Promise<FileInfo[]> {
    const files: FileInfo[] = [];
    const attempt = async (path: string, action: () => Promise<void>): Promise<void> => {
      try {
        await action();
      } catch (error) {
        // Without its root, a base is not empty: it is unavailable.
        if (path === "") throw error;
        // Deleted since its folder was read.
        if (isMissing(error)) return;
        if (!onFailure) throw error;
        onFailure(path, error);
      }
    };
    const visit = (folder: string): Promise<void> => attempt(folder, async () => {
      const entries = await readdir(join(this.#root, folder), { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
        if (entry.isDirectory()) {
          await visit(path);
        } else {
          // Links to files are followed, but not links to folders, which may be circular.
          await attempt(path, async () => {
            const info = await this.stat(path);
            if (info) files.push(info);
          });
        }
      }
    });
    await visit("");
    return files;
  }

  async stat(path: string): Promise<FileInfo | undefined> {
    const location = this.#locate(path);
    if (location === undefined) return undefined;
    try {
      const stats = await stat(location);
      return stats.isFile()
        ? { path, mtime: Math.trunc(stats.mtimeMs), size: stats.size }
        : undefined;
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  }

  async actualPaths(paths: string[]): Promise<Map<string, string>> {
    const folders = new Map<string, Promise<Set<string>>>();
    const namesIn = (folder: string) => {
      let names = folders.get(folder);
      if (!names) {
        // Names that cannot be read are kept as they are given.
        names = readdir(join(this.#root, folder)).then((all) => new Set(all), () => new Set<string>());
        folders.set(folder, names);
      }
      return names;
    };
    const result = new Map<string, string>();
    for (const path of paths) {
      let actual = "";
      for (const segment of path.split("/")) {
        const names = await namesIn(actual);
        const name = names.has(segment)
          ? segment
          : ([...names].find((item) => comparable(item) === comparable(segment)) ?? segment);
        actual = actual === "" ? name : `${actual}/${name}`;
      }
      result.set(path, actual);
    }
    return result;
  }

  async read(path: string): Promise<string> {
    // Unlike `readFile(path, "utf8")`, this removes a byte order mark, as VSCode does.
    return new TextDecoder().decode(await readFile(this.#locateOrThrow(path)));
  }

  async digest(path: string): Promise<string | undefined> {
    if (!(await this.stat(path))) return undefined;
    return createHash("sha256").update(await readFile(this.#locateOrThrow(path))).digest("hex");
  }

  async write(path: string, content: string): Promise<void> {
    const location = this.#locateOrThrow(path);
    const temporary = `${location}.${randomUUID()}.tmp`;
    await mkdir(dirname(location), { recursive: true });
    try {
      await writeFile(temporary, content);
      await replace(temporary, location);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async create(path: string, content: string): Promise<boolean> {
    const location = this.#locateOrThrow(path);
    await mkdir(dirname(location), { recursive: true });
    try {
      await writeFile(location, content, { flag: "wx" });
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  }

  async copy(from: string, to: string): Promise<void> {
    const location = this.#locateOrThrow(to);
    await mkdir(dirname(location), { recursive: true });
    await copyFile(this.#locateOrThrow(from), location);
  }

  async remove(path: string): Promise<void> {
    await rm(this.#locateOrThrow(path), { force: true });
  }

  /** Absolute location of a path, or `undefined` if it is outside the base. */
  #locate(path: string): string | undefined {
    const location = resolve(this.#root, path);
    const inside = relative(this.#root, location);
    if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return undefined;
    return location;
  }

  #locateOrThrow(path: string): string {
    const location = this.#locate(path);
    if (location === undefined) throw new Error(`Path outside the knowledge base: ${path}`);
    return location;
  }
}

/** Moves a file over another one. */
async function replace(from: string, to: string): Promise<void> {
  for (let delay = 10; ; delay *= 2) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      // Windows refuses while another program, such as a compiler or an antivirus, reads the file.
      const isBusy = ["EPERM", "EACCES", "EBUSY"].includes((error as NodeJS.ErrnoException).code ?? "");
      if (process.platform !== "win32" || !isBusy || delay > 500) throw error;
      await setTimeout(delay);
    }
  }
}

function isMissing(error: unknown): boolean {
  return ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
}

/** Form in which two names of the same file are equal, if the file system ignores case. */
function comparable(name: string): string {
  return name.normalize("NFC").toLowerCase();
}
