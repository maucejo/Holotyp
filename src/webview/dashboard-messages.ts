/** What the dashboard displays: texts are ready to be shown. */
export interface DashboardContent {
  title: string;
  subtitle: string;
  /** Buttons that run a command of the extension. */
  actions: { label: string; command: string }[];
  sections: DashboardSection[];
}

export interface DashboardSection {
  id: string;
  /** In the wide column. The others are next to it, or below in a narrow tab. */
  isWide?: boolean;
  title: string;
  timeline?: Timeline;
  activity?: Activity;
  /** Number of items, including those that are not displayed. */
  count?: number;
  /** Displayed when there is no item. */
  empty: string;
  groups: { title?: string; isUrgent?: boolean; items: DashboardItem[] }[];
  /** Leads to the items that are not displayed. */
  more?: { label: string; command: string };
}

/** Number of items of each day, as a chart. A day displays its items in place of the groups. */
export interface Timeline {
  title: string;
  /** What stands out in the bars. */
  legend: string;
  /** Text of the button that displays the groups again. */
  all: string;
  days: TimelineDay[];
}

export interface TimelineDay {
  /** Keeps the day selected after an update. */
  key: string;
  /** Under the bar: an initial and the day of the month. */
  label: string;
  number?: string;
  /** Full date. */
  title: string;
  /** Read by screen readers and displayed as a tooltip: the same information as the bar. */
  description: string;
  /** Items that stand out in the bar. */
  highlighted: number;
  isToday?: boolean;
  isUrgent?: boolean;
  items: DashboardItem[];
}

/** Calendar of past days, one column for each week. A day displays its groups under it. */
export interface Activity {
  title: string;
  /** Totals, as a text. */
  summary: string;
  weeks: { /** Name of the month that starts in this week. */ month?: string; days: ActivityDay[] }[];
}

export interface ActivityDay {
  key: string;
  title: string;
  /** Read by screen readers and displayed as a tooltip. */
  description: string;
  /** From 0, without activity, to 4. */
  level: number;
  groups: DashboardSection["groups"];
}

export interface DashboardItem {
  /** Given back when the item is chosen. */
  id: number;
  text: string;
  detail?: string;
  /** Second line. */
  hint?: string;
  /** The second line is a warning. */
  isHintUrgent?: boolean;
  /** Short text that stands out, such as a priority. */
  badge?: string;
  /** The item is a task, which can be checked. The text is the name of the checkbox. */
  checkbox?: string;
  /** Proportion of completed tasks, from 0 to 1. */
  progress?: number;
}

/** From the extension to the dashboard. */
export type ToDashboard = { type: "content"; content: DashboardContent };

/** From the dashboard to the extension. */
export type FromDashboard =
  | { type: "ready" }
  | { type: "open"; id: number }
  | { type: "check"; id: number }
  | { type: "run"; command: string }
  /** Number of items of each section, for the integration tests. */
  | { type: "rendered"; items: Record<string, number> };
