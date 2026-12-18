import type { Diagnostic } from "../domain/diagnostic.ts";
import type { FileStore, IndexStore } from "../domain/stores.ts";
import { validateBase } from "../validation/validate-base.ts";

export class ValidationService {
  readonly #index: IndexStore;
  readonly #files: FileStore;

  constructor(index: IndexStore, files: FileStore) {
    this.#index = index;
    this.#files = files;
  }

  /** Diagnostics of every file that has some, by path. */
  base(): Promise<Map<string, Diagnostic[]>> {
    return validateBase(this.#index, this.#files);
  }

  async file(path: string): Promise<Diagnostic[]> {
    return (await this.base()).get(path) ?? [];
  }
}
