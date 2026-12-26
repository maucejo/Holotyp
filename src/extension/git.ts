import { realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import * as vscode from "vscode";

/** Part of the API of the Git extension built into VSCode that is used here. */
interface GitApi {
  readonly git: { readonly path: string };
  getRepository(uri: vscode.Uri): Repository | null;
  toGitUri(uri: vscode.Uri, ref: string): vscode.Uri;
}

interface Repository {
  readonly rootUri: vscode.Uri;
  readonly state: { readonly HEAD?: { readonly commit?: string } } & Record<
    "indexChanges" | "workingTreeChanges" | "mergeChanges", readonly { readonly uri: vscode.Uri }[]
  > & { readonly untrackedChanges?: readonly { readonly uri: vscode.Uri }[] };
  status(): Promise<void>;
  /** Fails if the file is not in the commit. */
  getObjectDetails(ref: string, path: string): Promise<unknown>;
}

/** `undefined` if the extension or Git itself is missing or disabled: nothing requires them. */
async function gitApi(): Promise<GitApi | undefined> {
  try {
    const extension = vscode.extensions.getExtension<{ getAPI(version: 1): GitApi }>("vscode.git");
    return (await extension?.activate())?.getAPI(1);
  } catch {
    return undefined;
  }
}

/** Location of the Git used by VSCode, which can be chosen in its settings. */
export async function gitPath(): Promise<string | undefined> {
  return (await gitApi())?.git.path;
}

/**
 * Repository that contains a file, and path of the file as the repository writes it. They differ
 * from those of the base if it is opened through a symbolic link.
 */
async function locate(git: GitApi, file: vscode.Uri): Promise<{ repository: Repository; path: string } | undefined> {
  const real = await realpath(file.fsPath);
  const repository = git.getRepository(file) ?? git.getRepository(vscode.Uri.file(real));
  if (!repository) return undefined;
  const root = repository.rootUri.fsPath;
  const inside = relative(await realpath(root), real);
  // A link to a file elsewhere: the repository only contains the link.
  if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return undefined;
  return { repository, path: join(root, inside) };
}

/**
 * Current commit of the repository that contains some files.
 *
 * @returns `uncommitted` if one of the files is not in this commit as it is on the disk, and
 *   `undefined` without a common repository.
 */
export async function commitOf(files: vscode.Uri[]): Promise<{ commit: string } | "uncommitted" | undefined> {
  const git = await gitApi();
  if (!git) return undefined;
  try {
    const located = await Promise.all(files.map((file) => locate(git, file)));
    const repository = located[0]?.repository;
    if (!repository) return undefined;
    await repository.status();
    const { state } = repository;
    const commit = state.HEAD?.commit;
    if (!commit) return "uncommitted";
    const changes = [
      ...state.indexChanges, ...state.workingTreeChanges, ...state.mergeChanges, ...(state.untrackedChanges ?? []),
    ];
    const changed = new Set(changes.map(({ uri }) => uri.fsPath));
    for (const item of located) {
      // The API gives a new object at each call.
      if (item?.repository.rootUri.fsPath !== repository.rootUri.fsPath) return undefined;
      // Ignored files, and untracked ones if the settings hide them, are not among the changes.
      if (changed.has(item.path) || !(await isIn(repository, commit, item.path))) return "uncommitted";
    }
    return { commit };
  } catch {
    return undefined;
  }
}

/** File as it was in a commit, for an editor, or `undefined` if it is not there. */
export async function fileAt(file: vscode.Uri, commit: string): Promise<vscode.Uri | undefined> {
  const git = await gitApi();
  const located = git && (await locate(git, file).catch(() => undefined));
  return located && (await isIn(located.repository, commit, located.path))
    ? git.toGitUri(vscode.Uri.file(located.path), commit)
    : undefined;
}

async function isIn(repository: Repository, commit: string, path: string): Promise<boolean> {
  return repository.getObjectDetails(commit, path).then(() => true, () => false);
}
