// Executed inside VSCode by `run.mjs`, in an empty folder.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as vscode from "vscode";
import type { BaseController } from "../../src/extension/base-controller.ts";
import type { TesseraApi } from "../../src/extension/extension.ts";
import { note } from "../support/note.ts";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function eventually(description: string, check: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`Timeout: ${description}`);
}

export async function run(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders![0]!.uri;
  const path = (relative: string) => join(folder.fsPath, relative);
  const write = (relative: string, content: string) => {
    mkdirSync(join(path(relative), ".."), { recursive: true });
    writeFileSync(path(relative), content);
  };
  const codes = (relative: string) =>
    vscode.languages
      .getDiagnostics(vscode.Uri.joinPath(folder, relative))
      .filter(({ source }) => source === "Tessera")
      .map(({ code }) => code);

  const extension = vscode.extensions.getExtension<TesseraApi>("tessera.tessera")!;
  const { bases } = await extension.activate();
  assert.deepEqual(await bases.all(), [], "an ordinary folder is not a base");
  assert.ok(!existsSync(path(".pkm")), "an ordinary folder is not modified");

  // Initialization, without overwriting anything.
  write("templates/note.typ", "// Mine");
  await vscode.commands.executeCommand("tessera.initialize");
  const [base] = (await bases.all()) as [BaseController];
  await base.settled();
  assert.equal(readFileSync(path("templates/note.typ"), "utf8"), "// Mine");
  for (const file of ["pkm.typ", "packages/pkm/lib.typ", "templates/composite.typ", ".pkm/manifest.json", ".pkm/index.sqlite"]) {
    assert.ok(existsSync(path(file)), file);
  }

  // Created, modified, moved and deleted files.
  write("notes/a.typ", note(`é\n#note-ref("${uuid(2)}")`, { id: `"${uuid(1)}"` }));
  await eventually("broken link reported", () => codes("notes/a.typ").includes("PKM401"));
  const [diagnostic] = vscode.languages.getDiagnostics(vscode.Uri.joinPath(folder, "notes/a.typ"));
  const document = await vscode.workspace.openTextDocument(path("notes/a.typ"));
  assert.equal(document.getText(diagnostic!.range), `note-ref("${uuid(2)}")`);

  write("notes/b.typ", note("", { id: `"${uuid(2)}"` }));
  await eventually("link resolved", () => codes("notes/a.typ").length === 0);
  assert.equal(base.workspace.links.backlinks("notes/b.typ").length, 1);

  renameSync(path("notes"), path("renamed"));
  await eventually("folder renamed", () => base.workspace.notes.get("renamed/b.typ") !== undefined);
  await base.settled();
  assert.equal(base.workspace.notes.list().length, 2);

  rmSync(path("renamed/b.typ"));
  await eventually("deleted target reported", () => codes("renamed/a.typ").includes("PKM401"));

  await vscode.commands.executeCommand("tessera.rebuildIndex");
  assert.deepEqual(codes("renamed/a.typ"), ["PKM401"]);
  console.log(`Extension tests passed (VSCode ${vscode.version}, Node.js ${process.versions.node}).`);
}
