import * as vscode from "vscode";
import { WorkspaceService } from "../application/workspace-service.ts";
import { initialize } from "../commands/initialize.ts";
import { rebuildIndex } from "../commands/rebuild-index.ts";
import { BaseRegistry } from "./base-registry.ts";

let bases: BaseRegistry | undefined;

/** Returned to other extensions and to the integration tests. */
export interface TesseraApi {
  bases: BaseRegistry;
}

export function activate(context: vscode.ExtensionContext): TesseraApi {
  const log = vscode.window.createOutputChannel("Tessera", { log: true });
  const resource = (path: string) => vscode.Uri.joinPath(context.extensionUri, "dist", path);
  const engine = new WorkspaceService({ parserPath: resource("typst-parser.wasm").fsPath });
  const registry = new BaseRegistry(engine, log);
  bases = registry;

  const register = (name: string, action: () => Promise<void>) =>
    vscode.commands.registerCommand(name, async () => {
      try {
        await action();
      } catch (error) {
        log.error(error instanceof Error ? error : String(error));
        const message = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Tessera: ${message}`);
      }
    });
  context.subscriptions.push(
    log,
    register("tessera.initialize", () => initialize(registry, resource("base"))),
    register("tessera.rebuildIndex", () => rebuildIndex(registry)),
    vscode.workspace.onDidChangeWorkspaceFolders(({ added, removed }) => {
      for (const { uri } of removed) void registry.close(uri);
      for (const { uri } of added) void registry.open(uri);
    }),
  );
  for (const { uri } of vscode.workspace.workspaceFolders ?? []) void registry.open(uri);
  return { bases: registry };
}

export async function deactivate(): Promise<void> {
  await bases?.closeAll();
}
