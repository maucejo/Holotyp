// Paths are relative to the root of the base and use `/`, without a leading `/`.

const excludedFolders = ["packages", "templates"];

function isHidden(path: string): boolean {
  return path.split("/").some((segment) => segment.startsWith("."));
}

/** Whether a file belongs to the content of the base, outside the package and the templates. */
function isContent(path: string): boolean {
  return !isHidden(path) && !excludedFolders.includes(path.split("/")[0]!);
}

/** Whether a file is analyzed as a note. */
export function isNotePath(path: string): boolean {
  return path.endsWith(".typ") && path !== "pkm.typ" && isContent(path);
}

/**
 * BibTeX (`.bib`) or Hayagriva (`.yml`, `.yaml`) file, in any folder of the base. A YAML file that
 * is not a bibliography gives no entry (see `hayagrivaEntries`).
 */
export function isBibliographyPath(path: string): boolean {
  return /\.(?:bib|ya?ml)$/.test(path) && isContent(path);
}

export function isInside(path: string, folder: string): boolean {
  return path.startsWith(`${folder}/`);
}

/**
 * Path from the root of a file read or linked by a note: `/x` is relative to the root, as in
 * Typst, and any other path to the folder of the note. `undefined` if it leaves the base.
 */
export function resolveResource(notePath: string, target: string): string | undefined {
  const segments = target.startsWith("/") ? [] : notePath.split("/").slice(0, -1);
  for (const segment of target.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") segments.push(segment);
    else if (segments.pop() === undefined) return undefined;
  }
  return segments.length > 0 ? segments.join("/") : undefined;
}
