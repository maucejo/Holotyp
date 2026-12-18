import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import * as vscode from "vscode";
import { findTinymist } from "./tinymist.ts";

/** A program with the `compile` command of Typst. */
export interface Compiler {
  path: string;
  /** Font options that give the same result as the preview. */
  options: string[];
}

/** The compiler of Tinymist, as for the preview, or the `typst` command. */
export async function findCompiler(folder: vscode.Uri): Promise<Compiler | undefined> {
  const settings = vscode.workspace.getConfiguration("tinymist", folder);
  const options: string[] = [];
  const absolute = (path: string) => {
    const expanded = path.replace(/\$\{workspaceFolder\}/g, folder.fsPath).replace(/^~(?=[\\/])/, homedir());
    return isAbsolute(expanded) ? expanded : join(folder.fsPath, expanded);
  };
  for (const path of settings.get<string[] | null>("fontPaths") ?? []) {
    options.push("--font-path", absolute(path));
  }
  if (settings.get("systemFonts") === false) options.push("--ignore-system-fonts");

  const extension = findTinymist();
  const name = process.platform === "win32" ? "tinymist.exe" : "tinymist";
  const provided = extension && join(extension.extensionPath, "out", name);
  for (const path of [settings.get<string | null>("serverPath"), provided]) {
    if (path && existsSync(path)) return { path, options };
  }
  const { error } = await run("typst", ["--version"]);
  return error ? undefined : { path: "typst", options };
}

/** Runs a program. Never throws: `error` is defined if it has failed. */
export function run(
  program: string,
  args: string[],
  { cwd, signal }: { cwd?: string; signal?: AbortSignal } = {},
): Promise<{ error?: Error; output: string }> {
  return new Promise((resolve) => {
    execFile(
      program,
      args,
      { ...(cwd !== undefined && { cwd }), ...(signal && { signal }), maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ...(error && { error }), output: `${stdout}${stderr}`.trim() }),
    );
  });
}
