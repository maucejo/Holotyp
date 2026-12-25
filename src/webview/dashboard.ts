import type {
  Activity, DashboardContent, DashboardItem, DashboardSection, FromDashboard, Timeline, ToDashboard,
} from "./dashboard-messages.ts";

declare function acquireVsCodeApi(): { postMessage(message: FromDashboard): void };

const vscode = acquireVsCodeApi();
const byId = (id: string) => document.getElementById(id)!;

function create<K extends keyof HTMLElementTagNameMap>(
  name: K,
  { className, text }: { className?: string; text?: string } = {},
  ...children: (Node | undefined)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(name);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  element.append(...children.filter((child) => child !== undefined));
  return element;
}

/** Button whose `key` makes it possible to restore the focus after an update. */
function button(key: string, className: string, onClick: () => void, ...children: Node[]): HTMLButtonElement {
  const element = create("button", { className }, ...children);
  element.dataset.key = key;
  element.addEventListener("click", onClick);
  return element;
}

const run = (command: string) => () => vscode.postMessage({ type: "run", command });

function renderItem(key: string, { id, text, detail, hint, isHintUrgent, badge, checkbox, progress }: DashboardItem): HTMLLIElement {
  let check: HTMLInputElement | undefined;
  if (checkbox !== undefined) {
    check = create("input");
    check.type = "checkbox";
    check.ariaLabel = checkbox;
    check.dataset.key = `${key}:check`;
    check.addEventListener("change", () => vscode.postMessage({ type: "check", id }));
  }
  const label = create("span", { className: "text", text });
  if (badge !== undefined) label.append(create("span", { className: "badge", text: badge }));
  const content: Node[] = [label];
  if (detail !== undefined) {
    const element = create("span", { className: "detail", text: detail });
    element.title = detail;
    content.push(element);
  }
  if (hint !== undefined) content.push(create("span", { className: isHintUrgent ? "hint urgent" : "hint", text: hint }));
  if (progress !== undefined) {
    const bar = create("div");
    bar.style.width = `${Math.round(progress * 100)}%`;
    // The detail gives the same information as a text.
    const track = create("div", { className: "progress" }, bar);
    track.ariaHidden = "true";
    content.push(track);
  }
  return create(
    "li", {}, check,
    button(key, "item", () => vscode.postMessage({ type: "open", id }), ...content),
  );
}

/** Day chosen in the chart of each section: its items replace the groups. */
const selectedDays = new Map<string, string | undefined>();
let displayed: DashboardContent | undefined;

/** @param focused Key of the button that receives the focus, if the current one disappears. */
function selectDay(section: string, key: string | undefined, focused?: string): void {
  selectedDays.set(section, key);
  if (displayed) render(displayed, focused);
}

function renderTimelineTitle({ title, legend, days }: Timeline): HTMLElement {
  const isUsed = days.some(({ highlighted, isUrgent }) => highlighted > 0 && !isUrgent);
  return create("h3", { text: title }, isUsed ? create("span", { className: "legend", text: legend }) : undefined);
}

/** One bar for each day. Only the days with items are buttons. */
function renderTimeline(id: string, { title, days }: Timeline): HTMLElement {
  // A single task must not fill the whole height.
  const highest = Math.max(4, ...days.map(({ items }) => items.length));
  const columns = days.map(({ key, label, number, description, highlighted, isToday, isUrgent, items }) => {
    const bar = create("div", { className: "bar" });
    // The number is above the bar, within the height of the plot.
    bar.style.height = `calc((100% - 1.35em) * ${items.length / highest})`;
    const high = create("div", { className: "high" });
    high.style.height = `${(highlighted / Math.max(1, items.length)) * 100}%`;
    bar.append(high);
    const content = [
      create("div", { className: "plot" }, create("span", { text: items.length > 0 ? String(items.length) : "" }), bar),
      create("span", { className: "label", text: label }),
      create("span", { className: "label", text: number ?? "" }),
    ];
    const className = ["day", isToday && "today", isUrgent && "late"].filter((name) => name).join(" ");
    let column: HTMLElement;
    if (items.length > 0) {
      const isSelected = key === selectedDays.get(id);
      column = button(`${id}:day:${key}`, className, () => selectDay(id, isSelected ? undefined : key), ...content);
      column.ariaPressed = String(isSelected);
      column.ariaLabel = description;
    } else {
      column = create("div", { className }, ...content);
      column.ariaHidden = "true";
    }
    column.title = description;
    return column;
  });
  const chart = create("div", { className: "timeline" }, ...columns);
  chart.role = "group";
  chart.ariaLabel = title;
  return chart;
}

/**
 * One column for each week. Only the days with an activity are buttons. They are a single stop of
 * the Tab key: arrows go from one to another.
 */
function renderActivity(id: string, { title, summary, weeks }: Activity): HTMLElement[] {
  const buttons: HTMLButtonElement[] = [];
  const columns = weeks.map(({ month, days }) => create(
    "div", { className: "week" },
    create("span", { className: "month", text: month ?? "" }),
    ...days.map(({ key, description, level }) => {
      if (level === 0) {
        const cell = create("div", { className: "cell" });
        cell.title = description;
        return cell;
      }
      const isSelected = key === selectedDays.get(id);
      const cell = button(`${id}:day:${key}`, `cell level-${level}`, () => selectDay(id, isSelected ? undefined : key));
      cell.ariaPressed = String(isSelected);
      cell.ariaLabel = description;
      cell.title = description;
      buttons.push(cell);
      return cell;
    }),
  ));
  const setStop = (stop: HTMLButtonElement | undefined) => {
    for (const cell of buttons) cell.tabIndex = cell === stop ? 0 : -1;
  };
  setStop(buttons.find((cell) => cell.ariaPressed === "true") ?? buttons.at(-1));
  const calendar = create("div", { className: "activity" }, ...columns);
  calendar.role = "group";
  calendar.ariaLabel = `${title} · ${summary}`;
  calendar.addEventListener("focusin", ({ target }) => setStop(target as HTMLButtonElement));
  calendar.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + step]?.focus();
  });
  return [create("h3", { text: title }), calendar, create("p", { className: "empty", text: summary })];
}

function renderSection({ id, title, timeline, activity, count, empty, groups: all, more }: DashboardSection): HTMLElement {
  const day = timeline?.days.find(({ key, items }) => key === selectedDays.get(id) && items.length > 0);
  const groups: DashboardSection["groups"] = day
    ? [{ title: day.title, isUrgent: day.isUrgent ?? false, items: day.items }]
    : (activity?.weeks.flatMap(({ days }) => days).find(({ key }) => key === selectedDays.get(id))?.groups ?? all);
  const heading = create("h2", { text: title });
  if (count !== undefined) heading.append(create("span", { className: "count", text: String(count) }));
  const lists = groups.flatMap((group, i) => [
    ...(group.title === undefined
      ? []
      : [create("h3", { text: group.title, ...(group.isUrgent && { className: "urgent" }) })]),
    create("ul", {}, ...group.items.map((item, j) => renderItem(`${id}:${i}:${j}`, item))),
  ]);
  return create(
    "section", {}, heading,
    ...(timeline ? [renderTimelineTitle(timeline), renderTimeline(id, timeline)] : []),
    ...(activity ? renderActivity(id, activity) : []),
    ...(lists.length > 0 || activity ? lists : [create("p", { className: "empty", text: empty })]),
    day && timeline
      ? button(`${id}:all`, "more", () => selectDay(id, undefined, `${id}:day:${day.key}`), document.createTextNode(timeline.all))
      : more && button(`${id}:more`, "more", run(more.command), document.createTextNode(more.label)),
  );
}

function render(
  content: DashboardContent,
  focused = (document.activeElement as HTMLElement | null)?.dataset.key,
): void {
  displayed = content;
  const { title, subtitle, actions, sections } = content;
  byId("title").textContent = title;
  byId("subtitle").textContent = subtitle;
  byId("actions").replaceChildren(
    ...actions.map(({ label, command }) =>
      button(command, "", run(command), document.createTextNode(label)),
    ),
  );
  const column = (isWide: boolean) =>
    create(
      "div", { className: "column" },
      ...sections.filter((section) => (section.isWide ?? false) === isWide).map(renderSection),
    );
  byId("sections").replaceChildren(column(true), column(false));
  if (focused !== undefined) {
    document.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }
  vscode.postMessage({
    type: "rendered",
    items: Object.fromEntries(
      sections.flatMap(({ id, groups, timeline }) => [
        [id, groups.reduce((sum, { items }) => sum + items.length, 0)],
        ...(timeline ? [[`${id}:timeline`, timeline.days.reduce((sum, { items }) => sum + items.length, 0)]] : []),
      ]),
    ),
  });
}

window.addEventListener("message", ({ data }: MessageEvent<ToDashboard>) => render(data.content));
vscode.postMessage({ type: "ready" });
