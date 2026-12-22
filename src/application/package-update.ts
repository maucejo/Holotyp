import { isInside } from "../domain/paths.ts";
import { completeConfiguration } from "../extraction/configuration.ts";
import type { SyntaxParser } from "../parser/syntax.ts";
import { NodeFileStore } from "../storage/node-file-store.ts";
import { withLanguage } from "./initialize-base.ts";

const packageFolder = "packages/pkm";
const manifest = `${packageFolder}/typst.toml`;
/** First version of the released package, whose manifest does not have `numbering` yet. */
const firstRelease = "0.1.0";

export interface PackageStatus {
  /** Absent if the base has no package, or an unknown one. */
  installed?: string;
  available: string;
  outdated: boolean;
  /**
   * The package was made during the development of Holotyp, before versions restarted at 0.1.0: it
   * is older than any released one, even with a higher version.
   */
  isPrerelease: boolean;
}

export interface PackageUpdate {
  version: string;
  /** Folder that contains the previous package and the previous `pkm.typ`. */
  backup: string;
  /** Names and settings added to `pkm.typ`. */
  added: string[];
  /** Whether `pkm.typ` has the expected structure. Otherwise, it must be completed by hand. */
  configured: boolean;
}

/** Compares the package of a base with the one in `source`. */
export async function packageStatus(root: string, source: string): Promise<PackageStatus> {
  const [current, next] = await Promise.all([versionIn(root), versionIn(source)]);
  if (!next) throw new Error(`No package in ${source}`);
  const [installed, available] = [current?.version, next.version];
  const isPrerelease = current !== undefined && !current.isNumbered && compare(current.version, firstRelease) > 0;
  return {
    ...(installed !== undefined && { installed }),
    available,
    outdated: installed !== undefined && (isPrerelease || compare(installed, available) < 0),
    isPrerelease,
  };
}

/**
 * Replaces the package of a base with the one in `source`, and completes `pkm.typ`. The
 * previous files are kept in `.pkm/backup/`, as the user may have modified them.
 */
export async function updatePackage(
  root: string,
  source: string,
  parser: SyntaxParser,
  language = "en",
): Promise<PackageUpdate> {
  const from = new NodeFileStore(source);
  const to = new NodeFileStore(root);
  const { installed, available } = await packageStatus(root, source);
  const inPackage = async (store: NodeFileStore) =>
    (await store.list()).map(({ path }) => path).filter((path) => isInside(path, packageFolder));
  const [previous, next] = await Promise.all([inPackage(to), inPackage(from)]);
  if (previous.length === 0 && (await to.stat(`${packageFolder}/lib.typ`))) {
    throw new Error(`${packageFolder} is a link to another folder: update that folder instead.`);
  }

  const configuration = await to.read("pkm.typ");
  const backup = await createBackup(to, installed ?? "unknown", configuration);
  for (const path of previous) await to.copy(path, `${backup}/${path}`);

  // The version comes last: after an interruption, the update is still to be done.
  next.sort((a, b) => Number(a === manifest) - Number(b === manifest));
  const completed = completeConfiguration(
    parser,
    configuration,
    withLanguage(await from.read("pkm.typ"), language),
  );
  for (const path of next.filter((item) => item !== manifest)) {
    await to.write(path, await from.read(path));
  }
  if (completed && completed.added.length > 0) await to.write("pkm.typ", completed.source);
  for (const path of previous) if (!next.includes(path)) await to.remove(path);
  await to.write(manifest, await from.read(manifest));

  return {
    version: available,
    backup,
    added: completed?.added ?? [],
    configured: completed !== undefined,
  };
}

/** Creates a new backup folder that contains `pkm.typ`. */
async function createBackup(
  files: NodeFileStore,
  version: string,
  configuration: string,
): Promise<string> {
  await files.create(".pkm/backup/.gitignore", "*\n");
  for (let suffix = 1; ; suffix++) {
    const folder = `.pkm/backup/pkm-${version}${suffix === 1 ? "" : `-${suffix}`}`;
    if (await files.create(`${folder}/pkm.typ`, configuration)) return folder;
  }
}

async function versionIn(root: string): Promise<{ version: string; isNumbered: boolean } | undefined> {
  const files = new NodeFileStore(root);
  if (!(await files.stat(manifest))) return undefined;
  const content = await files.read(manifest);
  const version = /^\s*version\s*=\s*"(\d+\.\d+\.\d+)"/m.exec(content)?.[1];
  return version === undefined ? undefined : { version, isNumbered: /^\s*numbering\s*=\s*"release"/m.test(content) };
}

function compare(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => version.split(".").map(Number));
  const index = left!.findIndex((part, i) => part !== right![i]);
  return index < 0 ? 0 : left![index]! - right![index]!;
}
