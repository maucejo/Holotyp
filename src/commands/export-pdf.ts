import * as vscode from "vscode";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { findCompiler, run } from "../extension/compiler.ts";
import { requireTinymist } from "../extension/tinymist.ts";

/** Compiles a note, by default the active one, to a PDF file. */
export async function exportPdf(
  bases: BaseRegistry,
  log: vscode.LogOutputChannel,
  selected?: vscode.Uri,
): Promise<void> {
  const uri = selected ?? vscode.window.activeTextEditor?.document.uri;
  const located = uri?.path.endsWith(".typ") ? await bases.locate(uri) : undefined;
  if (!uri || !located) {
    void vscode.window.showWarningMessage("Open or select a note to export it.");
    return;
  }
  const { base, path } = located;
  const compiler =
    (await findCompiler(base.folder)) ??
    ((await requireTinymist(
      "The export requires the Tinymist Typst extension, or the typst command.",
    )) && (await findCompiler(base.folder)));
  if (!compiler) return;

  const links = await chooseLinks();
  if (!links) return;
  const destination = await vscode.window.showSaveDialog({
    title: "Export to PDF",
    defaultUri: uri.with({ path: uri.path.replace(/\.typ$/, ".pdf") }),
    filters: { PDF: ["pdf"] },
  });
  if (!destination) return;

  // The compiler reads files, and the manifest gives it the targets of inclusions and links.
  await save(base, [path]);
  const included = base.workspace.graph.dependencies(path, { recursive: true });
  await save(base, included.map((note) => note.path));
  const { error, output, cancelled } = await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: `Exporting ${path}`,
      cancellable: true,
    },
    async (_, token) => {
      const controller = new AbortController();
      token.onCancellationRequested(() => controller.abort());
      const result = await run(
        compiler.path,
        [
          "compile",
          "--root", base.folder.fsPath,
          ...compiler.options,
          ...(links === "remove" ? ["--input", "pkm-note-url="] : []),
          uri.fsPath,
          destination.fsPath,
        ],
        { cwd: base.folder.fsPath, signal: controller.signal },
      );
      return { ...result, cancelled: token.isCancellationRequested };
    },
  );
  if (cancelled) return;
  if (error) {
    log.error(`export of ${path}: ${output || error.message}`);
    const show = "Show Log";
    const reason = /^error: (.+)$/m.exec(output)?.[1] ?? error.message.split("\n")[0]!;
    const choice = await vscode.window.showErrorMessage(
      `${path} could not be exported: ${reason}`,
      show,
    );
    if (choice === show) log.show();
    return;
  }
  if (output) log.info(`export of ${path}: ${output}`);
  const open = "Open";
  // Not awaited: the command is over.
  void vscode.window
    .showInformationMessage(
      `${vscode.workspace.asRelativePath(destination)} exported.`,
      open,
    )
    .then((choice) => choice === open && vscode.env.openExternal(destination));
}

async function chooseLinks(): Promise<"keep" | "remove" | undefined> {
  const choice = await vscode.window.showQuickPick(
    [
      {
        label: "Remove the links to notes",
        detail: "To share the document: their text remains.",
        links: "remove" as const,
      },
      {
        label: "Keep the links to notes",
        detail: "For personal use: they open the notes in VSCode.",
        links: "keep" as const,
      },
    ],
    { title: "Export to PDF" },
  );
  return choice?.links;
}

/** Saves the unsaved changes of some files of a base, and updates its index. */
async function save(base: BaseController, paths: string[]): Promise<void> {
  const saved: string[] = [];
  for (const document of vscode.workspace.textDocuments) {
    const path = base.pathOf(document.uri);
    if (path === undefined || !paths.includes(path)) continue;
    if (document.isDirty) await document.save();
    saved.push(path);
  }
  await base.refresh(saved);
}
