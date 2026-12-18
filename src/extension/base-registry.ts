import * as vscode from "vscode";
import { isKnowledgeBase } from "../application/initialize-base.ts";
import type { WorkspaceService } from "../application/workspace-service.ts";
import { BaseController } from "./base-controller.ts";

/** Knowledge bases among the folders open in the window. */
export class BaseRegistry {
  readonly #engine: WorkspaceService;
  readonly #log: vscode.LogOutputChannel;
  readonly #bases = new Map<string, Promise<BaseController | undefined>>();

  constructor(engine: WorkspaceService, log: vscode.LogOutputChannel) {
    this.#engine = engine;
    this.#log = log;
  }

  /** Opens the folder if it is a knowledge base. */
  open(folder: vscode.Uri): Promise<BaseController | undefined> {
    const key = folder.toString();
    const known = this.#bases.get(key);
    if (known) return known;
    const base = this.#open(folder);
    this.#bases.set(key, base);
    void base.then((controller) => {
      // The folder may be initialized, or the error corrected, later.
      if (!controller && this.#bases.get(key) === base) this.#bases.delete(key);
    });
    return base;
  }

  async all(): Promise<BaseController[]> {
    return (await Promise.all(this.#bases.values())).filter((base) => base !== undefined);
  }

  async close(folder: vscode.Uri): Promise<void> {
    const base = this.#bases.get(folder.toString());
    this.#bases.delete(folder.toString());
    await (await base)?.close();
  }

  async closeAll(): Promise<void> {
    const bases = await this.all();
    this.#bases.clear();
    await Promise.all(bases.map((base) => base.close()));
  }

  async #open(folder: vscode.Uri): Promise<BaseController | undefined> {
    if (folder.scheme !== "file") return undefined;
    try {
      if (!(await isKnowledgeBase(folder.fsPath))) return undefined;
      return await BaseController.open(folder, this.#engine, this.#log);
    } catch (error) {
      this.#log.error(error instanceof Error ? error : String(error));
      void vscode.window
        .showErrorMessage(`Tessera could not open ${folder.fsPath}.`, "Show Log")
        .then((choice) => choice && this.#log.show());
      return undefined;
    }
  }
}
