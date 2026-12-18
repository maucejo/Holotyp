// Paths are relative to the root of the base and use `/`, without a leading `/`.

const excludedFolders = ["packages", "templates"];

function isHidden(path: string): boolean {
  return path.split("/").some((segment) => segment.startsWith("."));
}

/** Whether a file is analyzed as a note. */
export function isNotePath(path: string): boolean {
  return (
    path.endsWith(".typ") &&
    path !== "pkm.typ" &&
    !isHidden(path) &&
    !excludedFolders.includes(path.split("/")[0]!)
  );
}

export function isBibliographyPath(path: string): boolean {
  return path.startsWith("bibliography/") && path.endsWith(".bib") && !isHidden(path);
}

export function isInside(path: string, folder: string): boolean {
  return path.startsWith(`${folder}/`);
}
