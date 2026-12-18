import type { SearchFilters } from "../domain/stores.ts";

const filterNames = ["type", "status", "tag"] as const;

/**
 * Separates the filters from the words in what the user types, such as
 * `kernel type:concept tag:"gaussian processes"`.
 */
export function parseQuery(input: string): { text: string; filters: SearchFilters } {
  const filters: SearchFilters = {};
  const text = input.replace(
    /(?<=^|\s)(type|status|tag):(?:"([^"]*)"?|(\S*))/gi,
    (_, name: string, quoted: string | undefined, word: string | undefined) => {
      const value = (quoted ?? word ?? "").trim();
      const filter = filterNames.find((item) => item === name.toLowerCase());
      // An empty filter is still being typed.
      if (filter && value !== "") filters[filter] = filter === "tag" ? value : value.toLowerCase();
      return " ";
    },
  );
  return { text: text.trim(), filters };
}
