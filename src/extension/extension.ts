import * as vscode from "vscode";
import { WorkspaceService } from "../application/workspace-service.ts";
import { capture, processCapture } from "../commands/capture.ts";
import { copyReference } from "../commands/copy-reference.ts";
import { createNote } from "../commands/create-note.ts";
import { openDailyNote } from "../commands/daily-note.ts";
import { exportPdf } from "../commands/export-pdf.ts";
import { initialize } from "../commands/initialize.ts";
import { linkMention } from "../commands/link-mention.ts";
import { extractNote } from "../commands/extract-note.ts";
import { insertInclusion } from "../commands/insert-inclusion.ts";
import { markModified } from "../commands/mark-modified.ts";
import { mergeNote } from "../commands/merge-notes.ts";
import { openReadingNote } from "../commands/reading-note.ts";
import { previewNote } from "../commands/preview-note.ts";
import { rebuildIndex } from "../commands/rebuild-index.ts";
import { compareReviewed, markReviewed } from "../commands/review-document.ts";
import { searchNotes } from "../commands/search-notes.ts";
import { suggestLinks } from "../commands/suggest-links.ts";
import { toggleTask } from "../commands/toggle-task.ts";
import { offerPackageUpdate, updatePackage } from "../commands/update-package.ts";
import { BacklinksView, openAt, type BacklinksItem } from "../views/backlinks.ts";
import { CitationsView, type CitationsItem } from "../views/citations.ts";
import { DashboardView } from "../views/dashboard.ts";
import { DependenciesView, type DependenciesItem } from "../views/dependencies.ts";
import { GraphView } from "../views/graph.ts";
import { NotesView, type NotesItem } from "../views/notes.ts";
import { TasksView } from "../views/tasks.ts";
import type { BaseController } from "./base-controller.ts";
import { BaseRegistry } from "./base-registry.ts";
import { gitPath } from "./git.ts";
import { registerLanguageFeatures } from "./language-features.ts";
import { openNoteUri } from "./note-uris.ts";
import { registerMentions } from "./mentions.ts";
import { registerTitleHints } from "./title-hints.ts";
import { describeError } from "./errors.ts";

let bases: BaseRegistry | undefined;

/** Returned to other extensions and to the integration tests. */
export interface HolotypApi {
  bases: BaseRegistry;
  graph: GraphView;
  tasks: TasksView;
  citations: CitationsView;
  dependencies: DependenciesView;
  dashboard: DashboardView;
  /** Opens a link to a note found in a compiled document. */
  handleUri(uri: vscode.Uri): Promise<void>;
}

export function activate(context: vscode.ExtensionContext): HolotypApi {
  const log = vscode.window.createOutputChannel("Holotyp", { log: true });
  const resource = (path: string) => vscode.Uri.joinPath(context.extensionUri, "dist", path);
  const engine = new WorkspaceService({ parserPath: resource("typst-parser.wasm").fsPath, git: gitPath });
  const registry = new BaseRegistry(engine, log);
  bases = registry;
  const graphView = new GraphView(registry, resource("webview"));
  const dashboardView = new DashboardView(registry, resource("webview"));
  const tasksView = new TasksView(registry);
  const citationsView = new CitationsView(registry);
  const dependenciesView = new DependenciesView("holotyp.dependencies", registry);
  const notesView = new NotesView(registry, context.workspaceState);

  const reporting =
    <T extends unknown[]>(action: (...args: T) => Promise<void>) =>
    async (...args: T) => {
      try {
        await action(...args);
      } catch (error) {
        log.error(error instanceof Error ? error : String(error));
        void vscode.window.showErrorMessage(`Holotyp: ${describeError(error)}`);
      }
    };
  const register = <T extends unknown[]>(name: string, action: (...args: T) => Promise<void>) =>
    vscode.commands.registerCommand(name, reporting(action));
  const handleUri = reporting((uri: vscode.Uri) => openNoteUri(registry, uri));
  context.subscriptions.push(
    log,
    registry,
    registerLanguageFeatures(registry),
    registerTitleHints(registry),
    registerMentions(registry),
    notesView,
    graphView,
    register("holotyp.showGraph", () => graphView.show("base")),
    register("holotyp.showLocalGraph", () => graphView.show("note")),
    tasksView,
    citationsView,
    dashboardView,
    register("holotyp.markModified", () => markModified(registry)),
    register("holotyp.showDashboard", () => dashboardView.show()),
    register("holotyp.openReadingNote", (item?: CitationsItem) =>
      openReadingNote(registry, item?.kind === "reference" ? item : undefined),
    ),
    register("holotyp.toggleTask", () => toggleTask(registry)),
    register("holotyp.openDailyNote", () => openDailyNote(registry)),
    register("holotyp.capture", () => capture(registry)),
    register("holotyp.processCapture", (item?: NotesItem) =>
      processCapture(registry, item?.kind === "note" ? item : undefined),
    ),
    new BacklinksView("holotyp.backlinks", registry),
    dependenciesView,
    register("holotyp.markReviewed", () => markReviewed(registry)),
    register("holotyp.compareReviewed", async (item?: DependenciesItem) => {
      if (item?.kind !== "inclusion") return;
      const { path, range } = item.inclusion;
      const commit = item.review?.commit;
      await compareReviewed(item.base, { path, start: range?.start ?? 0, ...(commit !== undefined && { commit }) });
    }),
    register("holotyp.groupNotes", () => notesView.chooseGrouping()),
    register("holotyp.copyReference", (item?: NotesItem) =>
      copyReference(registry, item?.kind === "note" ? item.note : undefined),
    ),
    register("holotyp.previewNote", (item?: NotesItem) => previewNote(registry, fileOf(item))),
    register("holotyp.exportPdf", (item?: NotesItem) => exportPdf(registry, log, fileOf(item))),
    register("holotyp.extractNote", () => extractNote(registry)),
    register("holotyp.mergeNote", (item?: NotesItem) =>
      mergeNote(registry, item?.kind === "note" ? item : undefined),
    ),
    register("holotyp.insertInclusion", () => insertInclusion(registry)),
    register("holotyp.linkMention", async (item?: BacklinksItem) => {
      if (item?.kind !== "reference" || !item.mentioned) return;
      await linkMention(item.base, item.reference.path, item.mentioned);
    }),
    register("holotyp.suggestLinks", () => suggestLinks(registry)),
    register("holotyp.updatePackage", (base?: BaseController) =>
      updatePackage(registry, engine, resource("base"), base),
    ),
    registry.onDidOpen((base) => {
      offerPackageUpdate(base, resource("base"), context.workspaceState).catch((error: unknown) => {
        log.error(error instanceof Error ? error : String(error));
      });
    }),
    register("holotyp.openAt", openAt),
    vscode.window.registerUriHandler({ handleUri }),
    register("holotyp.searchNotes", () => searchNotes(registry)),
    register("holotyp.createNote", () => createNote(registry)),
    register("holotyp.initialize", () => initialize(registry, resource("base"))),
    register("holotyp.rebuildIndex", () => rebuildIndex(registry)),
    vscode.workspace.onDidChangeWorkspaceFolders(({ added, removed }) => {
      for (const { uri } of removed) void registry.close(uri);
      for (const { uri } of added) void registry.open(uri);
    }),
  );
  for (const { uri } of vscode.workspace.workspaceFolders ?? []) void registry.open(uri);
  return { bases: registry, graph: graphView, tasks: tasksView, citations: citationsView, dependencies: dependenciesView, dashboard: dashboardView, handleUri };
}

/** File of a note selected in a view. */
function fileOf(item: NotesItem | undefined): vscode.Uri | undefined {
  return item?.kind === "note" ? vscode.Uri.joinPath(item.base.folder, item.note.path) : undefined;
}

export async function deactivate(): Promise<void> {
  await bases?.closeAll();
}
