import * as vscode from "vscode";
import type { Workspace, WorkspaceService } from "../application/workspace-service.ts";
import type { Diagnostic, Severity } from "../domain/diagnostic.ts";
import { isBibliographyPath, isNotePath } from "../domain/paths.ts";
import type { IndexResult } from "../indexing/indexer.ts";
import { positionsIn } from "./positions.ts";

/** Changes are grouped, as a single operation often modifies several files. */
const delay = 300;

const severities: Record<Severity, vscode.DiagnosticSeverity> = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  information: vscode.DiagnosticSeverity.Information,
};

/** Keeps the index and the diagnostics of an open knowledge base up to date. */
export class BaseController implements vscode.Disposable {
  readonly workspace: Workspace;
  readonly #folder: vscode.Uri;
  readonly #log: vscode.LogOutputChannel;
  readonly #diagnostics: vscode.DiagnosticCollection;
  readonly #watcher: vscode.FileSystemWatcher;
  readonly #changed = new Set<string>();
  #timer: NodeJS.Timeout | undefined;
  #work: Promise<void> = Promise.resolve();
  #closed = false;

  private constructor(folder: vscode.Uri, workspace: Workspace, log: vscode.LogOutputChannel) {
    this.#folder = folder;
    this.workspace = workspace;
    this.#log = log;
    this.#diagnostics = vscode.languages.createDiagnosticCollection("tessera");
    this.#watcher = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(folder, "**"),
    );
    this.#watcher.onDidChange((uri) => {
      const path = this.#pathOf(uri);
      if (isNotePath(path) || isBibliographyPath(path)) this.#schedule(path);
    });
    // Folders and resources also matter here: they can contain notes or be referenced.
    this.#watcher.onDidCreate((uri) => this.#schedule(this.#pathOf(uri)));
    this.#watcher.onDidDelete((uri) => this.#schedule(this.#pathOf(uri)));
  }

  /** Opens a base. Its index is updated in the background. */
  static async open(
    folder: vscode.Uri,
    engine: WorkspaceService,
    log: vscode.LogOutputChannel,
  ): Promise<BaseController> {
    const controller = new BaseController(folder, await engine.open(folder.fsPath), log);
    void controller.#enqueue("update", () => controller.workspace.index.updateAll());
    return controller;
  }

  rebuild(): Promise<void> {
    return this.#enqueue("rebuild", () => this.workspace.index.rebuild());
  }

  /** Resolves when all the changes detected so far have been processed. */
  async settled(): Promise<void> {
    if (this.#timer) this.#flush();
    await this.#work;
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    clearTimeout(this.#timer);
    this.#watcher.dispose();
    this.#diagnostics.dispose();
    await this.#work;
    await this.workspace.close();
  }

  dispose(): void {
    void this.close();
  }

  #pathOf(uri: vscode.Uri): string {
    return uri.path.slice(this.#folder.path.replace(/\/$/, "").length + 1);
  }

  #schedule(path: string): void {
    if (path === "" || path.split("/").some((segment) => segment.startsWith("."))) return;
    this.#changed.add(path);
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#flush(), delay);
  }

  #flush(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const paths = [...this.#changed];
    this.#changed.clear();
    if (paths.length > 0) {
      void this.#enqueue("update", () => this.workspace.index.update(paths));
    }
  }

  /** Runs an operation after the previous ones. Its failure is logged, never thrown. */
  #enqueue(name: string, operation: () => Promise<IndexResult>): Promise<void> {
    this.#work = this.#work.then(async () => {
      if (this.#closed) return;
      try {
        await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Window, title: "Tessera: indexing" },
          async () => {
            const start = performance.now();
            const { updated, deleted, failures } = await operation();
            for (const { path, message } of failures) this.#log.error(`${path}: ${message}`);
            await this.#publishDiagnostics();
            this.#log.info(
              `${name} of ${this.#folder.fsPath}: ${updated.length} updated, ` +
                `${deleted.length} deleted, ${failures.length} failed ` +
                `(${Math.round(performance.now() - start)} ms)`,
            );
          },
        );
      } catch (error) {
        this.#log.error(error instanceof Error ? error : String(error));
      }
    });
    return this.#work;
  }

  async #publishDiagnostics(): Promise<void> {
    const entries: [vscode.Uri, vscode.Diagnostic[]][] = [];
    for (const [path, diagnostics] of await this.workspace.validation.base()) {
      const uri = vscode.Uri.joinPath(this.#folder, path);
      try {
        // The index describes saved files, so unsaved changes must not be used here.
        const source = new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
        entries.push([uri, toVscode(source, diagnostics)]);
      } catch {
        // The file has just been deleted: the next update will take it into account.
      }
    }
    if (this.#closed) return;
    this.#diagnostics.clear();
    this.#diagnostics.set(entries);
  }
}

function toVscode(source: string, diagnostics: Diagnostic[]): vscode.Diagnostic[] {
  const positionAt = positionsIn(source);
  return diagnostics.map(({ code, severity, message, range }) => {
    const [start, end] = [positionAt(range.start), positionAt(range.end)];
    const result = new vscode.Diagnostic(
      new vscode.Range(start.line, start.character, end.line, end.character),
      message,
      severities[severity],
    );
    result.code = code;
    result.source = "Tessera";
    return result;
  });
}
