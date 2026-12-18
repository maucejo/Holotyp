import type { TaskGroupName } from "../application/task-service.ts";

export function taskGroupLabel(name: TaskGroupName): string {
  switch (name) {
    case "overdue": return "Overdue";
    case "today": return "Today";
    case "upcoming": return "Upcoming";
    case "undated": return "No due date";
    case "done": return "Done";
  }
}

/** Date written `YYYY-MM-DD`, as displayed by the interface. */
export function displayDate(date: string): string {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}
