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
  /** Number of items, including those that are not displayed. */
  count?: number;
  /** Displayed when there is no item. */
  empty: string;
  groups: { title?: string; isUrgent?: boolean; items: DashboardItem[] }[];
  /** Leads to the items that are not displayed. */
  more?: { label: string; command: string };
}

export interface DashboardItem {
  /** Given back when the item is chosen. */
  id: number;
  text: string;
  detail?: string;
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
