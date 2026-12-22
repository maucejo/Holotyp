import * as vscode from "vscode";
import { packageStatus } from "../application/package-update.ts";
import type { WorkspaceService } from "../application/workspace-service.ts";
import type { BaseController } from "../extension/base-controller.ts";
import type { BaseRegistry } from "../extension/base-registry.ts";
import { chooseBase } from "./choose-base.ts";

const ignoredKey = "holotyp.ignoredPackageVersion";

/** Replaces the `pkm` package of a base with the one provided by the extension. */
export async function updatePackage(
  bases: BaseRegistry,
  engine: WorkspaceService,
  baseFiles: vscode.Uri,
  target?: BaseController,
): Promise<void> {
  const base = target ?? (await chooseBase(bases));
  if (!base) return;
  const status = await packageStatus(base.folder.fsPath, baseFiles.fsPath);
  if (status.installed !== undefined && !status.outdated) {
    void vscode.window.showInformationMessage(
      `The pkm package is up to date (version ${status.installed}).`,
    );
    return;
  }
  const { version, backup, added, configured } = await engine.updatePackage(
    base.folder.fsPath,
    baseFiles.fsPath,
    vscode.env.language,
  );
  const message = [`pkm package updated to version ${version}.`];
  if (added.length > 0) message.push(`Added to pkm.typ: ${added.join(", ")}.`);
  message.push(`The previous files are in ${backup}.`);
  if (configured) {
    void vscode.window.showInformationMessage(message.join(" "));
    return;
  }
  message.push(
    "pkm.typ has been customized and could not be completed: check it.",
  );
  const open = `Open ${"pkm.typ"}`;
  void vscode.window.showWarningMessage(message.join(" "), open).then((choice) => {
    if (choice === open) {
      void vscode.window.showTextDocument(vscode.Uri.joinPath(base.folder, "pkm.typ"));
    }
  });
}

/** Offers the update of an outdated package, once per version unless the user postpones it. */
export async function offerPackageUpdate(
  base: BaseController,
  baseFiles: vscode.Uri,
  state: vscode.Memento,
): Promise<void> {
  const { installed, available, outdated, isPrerelease } = await packageStatus(
    base.folder.fsPath,
    baseFiles.fsPath,
  );
  const key = `${ignoredKey}:${base.folder.toString()}`;
  if (!outdated || state.get(key) === available) return;
  const [update, ignore] = ["Update", "Skip This Version"];
  const choice = await vscode.window.showInformationMessage(
    isPrerelease
      ? `The pkm package of this knowledge base (${installed}) was made before the first release of Holotyp, when versions restarted at 0.1.0. It can be updated to ${available}. Your notes will not be modified.`
      : `The pkm package of this knowledge base can be updated from ${installed ?? ""} to ${available}. Your notes will not be modified.`,
    update,
    ignore,
  );
  if (choice === update) await vscode.commands.executeCommand("holotyp.updatePackage", base);
  if (choice === ignore) await state.update(key, available);
}
