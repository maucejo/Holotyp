import type { IndexStore, SearchFilters, SearchResult } from "../domain/stores.ts";
import { completeNotes, findProjects, type NoteCompletion } from "../search/completion.ts";
import { parseQuery } from "../search/query.ts";
import { searchTerms } from "../search/terms.ts";
import type { SnapshotProvider } from "./snapshot.ts";

export class SearchService {
  readonly #index: Pick<IndexStore, "search">;
  readonly #snapshots: SnapshotProvider;

  constructor(index: Pick<IndexStore, "search">, snapshots: SnapshotProvider) {
    this.#index = index;
    this.#snapshots = snapshots;
  }

  /** Searches the metadata and content of notes. A blank text only applies the filters. */
  search(text: string, options: SearchFilters & { limit?: number } = {}): SearchResult[] {
    const terms = searchTerms(text);
    if (terms.length === 0 && text.trim() !== "") return [];
    return this.#index.search({ limit: 50, ...options, terms });
  }

  /** Searches what the user types, which can contain filters. */
  query(input: string, options: { limit?: number } = {}): SearchResult[] {
    const { text, filters: { project, ...filters } } = parseQuery(input);
    const projects = project === undefined
      ? undefined
      : findProjects(this.#snapshots.current().notes, project).map(({ id }) => id);
    return this.search(text, { ...filters, ...(projects && { projects }), ...options });
  }

  /** Notes to suggest as the target of a reference, by title or alias. */
  complete(text: string, { limit = 20 } = {}): NoteCompletion[] {
    const { notes, resolver } = this.#snapshots.current();
    // A reference to a duplicated identifier would not resolve.
    const targets = notes.filter(({ id }) => !resolver.isDuplicated(id));
    return completeNotes(targets, text, limit);
  }
}
