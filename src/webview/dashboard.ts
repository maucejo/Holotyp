import type {
  DashboardContent, DashboardItem, DashboardSection, FromDashboard, ToDashboard,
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

function renderItem(key: string, { id, text, detail, badge, checkbox, progress }: DashboardItem): HTMLLIElement {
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

function renderSection({ id, title, count, empty, groups, more }: DashboardSection): HTMLElement {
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
    ...(lists.length > 0 ? lists : [create("p", { className: "empty", text: empty })]),
    more && button(`${id}:more`, "more", run(more.command), document.createTextNode(more.label)),
  );
}

function render({ title, subtitle, actions, sections }: DashboardContent): void {
  const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
  byId("title").textContent = title;
  byId("subtitle").textContent = subtitle;
  byId("actions").replaceChildren(
    ...actions.map(({ label, command }) =>
      button(command, "", run(command), document.createTextNode(label)),
    ),
  );
  // The first section is the longest: the others are next to it.
  const [first, ...others] = sections.map(renderSection);
  byId("sections").replaceChildren(
    create("div", { className: "column" }, first),
    create("div", { className: "column" }, ...others),
  );
  if (focused !== undefined) {
    document.querySelector<HTMLElement>(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  }
  vscode.postMessage({
    type: "rendered",
    items: Object.fromEntries(
      sections.map(({ id, groups }) => [id, groups.reduce((sum, { items }) => sum + items.length, 0)]),
    ),
  });
}

window.addEventListener("message", ({ data }: MessageEvent<ToDashboard>) => render(data.content));
vscode.postMessage({ type: "ready" });
