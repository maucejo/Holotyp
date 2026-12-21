import * as vscode from "vscode";
import type { TaskGroupName } from "../application/task-service.ts";

export function taskGroupLabel(name: TaskGroupName): string {
  switch (name) {
    case "overdue": return vscode.l10n.t("Overdue");
    case "today": return vscode.l10n.t("Today");
    case "upcoming": return vscode.l10n.t("Upcoming");
    case "undated": return vscode.l10n.t("No due date");
    case "done": return vscode.l10n.t("Done");
  }
}

/** Date written `YYYY-MM-DD`, as displayed by the interface, in the language of VSCode. */
export function displayDate(date: string): string {
  return new Intl.DateTimeFormat(vscode.env.language, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}
