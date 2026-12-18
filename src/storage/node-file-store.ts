import { randomUUID } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import type { FileInfo, FileStore } from "../domain/stores.ts";

export class NodeFileStore implements FileStore {
  readonly #root: string;

  constructor(root: string) {
    this.#root = resolve(root);
  }

  async list(): Promise<FileInfo[]> {
    const files: FileInfo[] = [];
    const visit = async (folder: string): Promise<void> => {
      const entries = await readdir(join(this.#root, folder), { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
        if (entry.isDirectory()) {
          await visit(path);
        } else {
          // Links to files are followed, but not links to folders, which may be circular.
          const info = await this.stat(path);
          if (info) files.push(info);
        }
      }
    };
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
      if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) {
        return undefined;
      }
      throw error;
    }
  }

  async read(path: string): Promise<string> {
    // Unlike `readFile(path, "utf8")`, this removes a byte order mark, as VSCode does.
    return new TextDecoder().decode(await readFile(this.#locateOrThrow(path)));
  }

  async write(path: string, content: string): Promise<void> {
    const location = this.#locateOrThrow(path);
    const temporary = `${location}.${randomUUID()}.tmp`;
    await mkdir(dirname(location), { recursive: true });
    try {
      await writeFile(temporary, content);
      await rename(temporary, location);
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
