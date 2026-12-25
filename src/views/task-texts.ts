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

const dateFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(vscode.env.language, { ...options, timeZone: "UTC" });
const midnight = (date: string) => new Date(`${date}T00:00:00Z`);

/** Such as `Friday, December 18`, `F` and `18`. */
export function displayDay(date: string): { title: string; label: string; number: string } {
  return {
    title: dateFormat({ weekday: "long", month: "long", day: "numeric" }).format(midnight(date)),
    label: dateFormat({ weekday: "narrow" }).format(midnight(date)),
    number: String(Number(date.slice(-2))),
  };
}

/** Short name of the month of a date. */
export function displayMonth(date: string): string {
  return dateFormat({ month: "short" }).format(midnight(date));
}

/** First day of the week in the language of VSCode, from 0 for Sunday to 6. Monday if it is unknown. */
export function firstWeekday(): number {
  // Not yet in the types of TypeScript, nor in every version of Node.js.
  const locale = new Intl.Locale(vscode.env.language) as { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
  return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
}

/** Such as `today` or `3 days ago`. */
export function displayAge(days: number): string {
  const format = new Intl.RelativeTimeFormat(vscode.env.language, { numeric: "auto" });
  return days < 60 ? format.format(-days, "day") : format.format(-Math.floor(days / 30.44), "month");
}

/** Date written `YYYY-MM-DD`, as displayed by the interface, in the language of VSCode. */
export function displayDate(date: string): string {
  return dateFormat({ dateStyle: "medium" }).format(midnight(date));
}
