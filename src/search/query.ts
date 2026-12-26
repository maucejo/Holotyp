import type { SearchFilters } from "../domain/stores.ts";

const filterNames = ["type", "status", "tag", "project"] as const;

/** Filters as they are typed: a project is given by its name. */
export type TypedFilters = Omit<SearchFilters, "projects"> & { project?: string };

/**
 * Separates the filters from the words in what the user types, such as
 * `kernel type:concept tag:"gaussian processes" project:bridge`.
 */
export function parseQuery(input: string): { text: string; filters: TypedFilters } {
  const filters: TypedFilters = {};
  const text = input.replace(
    /(?<=^|\s)(type|status|tag|project):(?:"([^"]*)"?|(\S*))/gi,
    (_, name: string, quoted: string | undefined, word: string | undefined) => {
      const value = (quoted ?? word ?? "").trim();
      const filter = filterNames.find((item) => item === name.toLowerCase());
      // An empty filter is still being typed.
      if (filter && value !== "") filters[filter] = filter === "type" || filter === "status" ? value.toLowerCase() : value;
      return " ";
    },
  );
  return { text: text.trim(), filters };
}
