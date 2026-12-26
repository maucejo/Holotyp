import cytoscape from "cytoscape";
import { filterNetwork, type EdgeKind, type Network, type NetworkNode } from "../graph/network.ts";
import { appearanceOf, pointsOf, shortTitle } from "./appearance.ts";
import { arrangeInSteps } from "./layout.ts";
import type { FromView, GraphTexts, Scope, ToView } from "./messages.ts";

interface State {
  scope: Scope;
  depth: number;
  kinds: EdgeKind[];
  hiddenTypes: string[];
  status?: string;
  tag?: string;
  /** Path of its note. */
  project?: string;
  orphansOnly: boolean;
}

declare function acquireVsCodeApi(): {
  postMessage(message: FromView): void;
  getState(): Partial<State> | undefined;
  setState(state: State): void;
};

const vscode = acquireVsCodeApi();
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const texts = JSON.parse(document.body.dataset.texts!) as GraphTexts;
const fill = (text: string, ...args: (string | number)[]) =>
  text.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)]));
const container = element("graph");
const tooltip = element("tooltip");
const search = element<HTMLInputElement>("search");

const state: State = {
  scope: document.body.dataset.scope as Scope,
  depth: 1,
  kinds: ["relation", "link", "inclusion", "project"],
  hiddenTypes: [],
  orphansOnly: false,
  ...vscode.getState(),
};
let network: Network = { nodes: [], edges: [] };
let active: string | undefined;

/** Positions are kept, so that notes do not move when the index or the filters change. */
const positions = new Map<string, cytoscape.Position>();
const cy = cytoscape({ container, minZoom: 0.1, maxZoom: 3 });

const isDark = () =>
  document.body.classList.contains("vscode-dark") ||
  (document.body.classList.contains("vscode-high-contrast") &&
    !document.body.classList.contains("vscode-high-contrast-light"));

// --- Graph

const isHighContrast = () => document.body.classList.contains("vscode-high-contrast");

/** Canvas used to read colors and to measure titles. */
const canvas = document.createElement("canvas").getContext("2d")!;

/** Red, green and blue of a CSS color, if the browser can read it. */
function channels(color: string): number[] | undefined {
  canvas.fillStyle = "#000000";
  canvas.fillStyle = color;
  const value = String(canvas.fillStyle);
  return /^#[0-9a-f]{6}$/i.test(value) ? [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16)) : undefined;
}

/** `share` of `color`, the rest of `base`. */
function mix(color: string, base: string, share: number): string {
  const [a, b] = [channels(color), channels(base)];
  if (!a || !b) return color;
  return `rgb(${a.map((value, index) => Math.round(value * share + b[index]! * (1 - share))).join(", ")})`;
}

function applyStyle(): void {
  const css = getComputedStyle(document.body);
  const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const dark = isDark();
  const contrast = isHighContrast();
  const background = color("--vscode-editor-background", dark ? "#1f1f1f" : "#ffffff");
  const text = color("--vscode-editor-foreground", dark ? "#cccccc" : "#3b3b3b");
  const muted = color("--vscode-descriptionForeground", "#808080");
  const focus = color("--vscode-focusBorder", "#0078d4");
  const link = contrast ? muted : mix(text, background, dark ? 0.32 : 0.3);
  const relation = contrast ? text : mix(text, background, dark ? 0.6 : 0.65);
  const look = (node: cytoscape.NodeSingular) => appearanceOf(node.data("type"), dark);
  const size = (node: cytoscape.NodeSingular) => node.data("size") * 0.72;
  cy.style([
    {
      selector: "node",
      style: {
        width: size,
        height: size,
        "background-color": (node: cytoscape.NodeSingular) => look(node).color,
        shape: (node: cytoscape.NodeSingular) => (pointsOf(look(node).shape) ? "polygon" : "ellipse"),
        "shape-polygon-points": (node: cytoscape.NodeSingular) =>
          (pointsOf(look(node).shape) ?? [0, -1, 1, 1, -1, 1]) as unknown as number[],
        "border-width": 0,
        label: "data(label)",
        color: contrast ? text : muted,
        "font-family": css.fontFamily,
        "font-size": 12,
        "font-weight": 500,
        "min-zoomed-font-size": 8,
        "text-valign": "bottom",
        "text-margin-y": 5,
        "text-wrap": "wrap",
        "text-max-width": "130px",
        "line-height": 1.15,
        "text-outline-color": background,
        "text-outline-width": 2.5,
      },
    },
    {
      // Hollow: orphans stand out without relying on their color.
      selector: "node[?orphan]",
      style: { "background-opacity": 0, "border-width": 1.5, "border-color": (node: cytoscape.NodeSingular) => look(node).color },
    },
    {
      // The whole title of the note under the pointer, and of the active note.
      selector: "node.hovered, node.active",
      style: { label: "data(title)", color: text, "text-max-width": "220px", "z-index": 10 },
    },
    {
      selector: "node.active",
      style: contrast
        ? { "font-weight": 700, "outline-width": 2, "outline-offset": 3, "outline-color": focus }
        : { "font-weight": 700, "underlay-color": focus, "underlay-padding": 7, "underlay-opacity": 0.22, "underlay-shape": "ellipse" },
    },
    {
      selector: "edge",
      style: {
        width: 1.1,
        "line-color": link,
        "target-arrow-color": link,
        "target-arrow-shape": "vee",
        "arrow-scale": 0.55,
        "curve-style": "unbundled-bezier",
        "control-point-distances": 18,
        "control-point-weights": 0.5,
      },
    },
    { selector: 'edge[kind = "inclusion"]', style: { "line-style": "dashed", "line-dash-pattern": [5, 4], "target-arrow-shape": "diamond" } },
    {
      selector: 'edge[kind = "project"]',
      style: { "line-style": "dotted", "line-dash-pattern": [1, 4], "line-cap": "round", width: 1.6, "target-arrow-shape": "square" },
    },
    {
      selector: 'edge[kind = "relation"]',
      style: {
        width: 1.6,
        "line-color": relation,
        "target-arrow-color": relation,
        label: "data(type)",
        color: contrast ? text : muted,
        "font-family": css.fontFamily,
        "font-size": 10,
        "font-weight": 500,
        "min-zoomed-font-size": 8,
        "text-background-shape": "round-rectangle",
        "text-background-color": background,
        "text-background-opacity": 1,
        "text-background-padding": "3px",
        "text-border-width": 1,
        "text-border-color": link,
        "text-border-opacity": 1,
      },
    },
    { selector: ".faded", style: { opacity: 0.1 } },
  ] as cytoscape.StylesheetJson);
}

function render(): void {
  const center = state.scope === "note" ? active : undefined;
  const visible =
    state.scope === "note" && center === undefined
      ? { nodes: [], edges: [] }
      : filterNetwork(network, { ...state, ...(center !== undefined && { center }) });

  for (const node of cy.nodes()) positions.set(node.id(), { ...node.position() });
  const degrees = new Map<string, number>();
  for (const { from, to } of network.edges) {
    for (const path of [from, to]) degrees.set(path, (degrees.get(path) ?? 0) + 1);
  }
  const isNew = visible.nodes.filter(({ path }) => !positions.has(path));
  const nearNeighbor = besideNeighbors(visible);
  const before = new Set(cy.nodes().map((node) => node.id()));
  cy.batch(() => {
    cy.elements().remove();
    cy.add([
      ...visible.nodes.map((node) => ({
        group: "nodes" as const,
        data: { ...node, id: node.path, label: shortTitle(node.title), size: 14 + 5 * Math.sqrt(Math.min(degrees.get(node.path) ?? 0, 40)) },
        position: { ...(positions.get(node.path) ?? nearNeighbor(node)) },
      })),
      ...visible.edges.map((edge) => ({
        group: "edges" as const,
        data: { ...edge, id: JSON.stringify([edge.from, edge.to, edge.kind, edge.type]), source: edge.from, target: edge.to },
      })),
    ]);
  });
  markActive();
  // The new elements do not have the classes of the previous ones.
  applySearch();
  const isSame = before.size === visible.nodes.length && visible.nodes.every(({ path }) => before.has(path));
  if (isNew.length > 0 || running || (state.scope === "note" && !isSame)) {
    // An interrupted layout starts again: the positions it was given are only provisional.
    arrange(running?.randomize || isNew.length > visible.nodes.length / 2);
  } else if (!isSame) {
    cy.fit(undefined, 40);
  }

  const { length: nodes } = visible.nodes;
  const orphans = visible.nodes.filter(({ orphan }) => orphan).length;
  element("count").textContent = fill(
    orphans > 0 ? texts.countOrphans : texts.count,
    nodes, network.nodes.length, visible.edges.length, orphans,
  );
  const empty = element("empty");
  empty.hidden = nodes > 0;
  empty.textContent =
    network.nodes.length === 0 ? texts.emptyBase
    : state.scope === "note" && center === undefined ? texts.noActiveNote
    : texts.noMatch;
  vscode.postMessage({ type: "rendered", nodes, edges: visible.edges.length });
}

/** Gives the initial position of new notes: next to a note they are connected to. */
function besideNeighbors({ edges }: Network): (node: NetworkNode) => cytoscape.Position {
  const known = new Map<string, cytoscape.Position>();
  for (const { from, to } of edges) {
    for (const [path, other] of [[from, to], [to, from]] as const) {
      const position = positions.get(other);
      if (position && !known.has(path)) known.set(path, position);
    }
  }
  const jitter = () => (Math.random() - 0.5) * 120;
  return ({ path }) => {
    const { x, y } = known.get(path) ?? { x: 0, y: 0 };
    return { x: x + jitter(), y: y + jitter() };
  };
}

/** Above this number of notes, the layout of Cytoscape would block the view for too long. */
const maxDirectLayout = 150;
/** Layout of a large graph being computed. */
let running: { cancel: () => void; randomize: boolean } | undefined;

function arrange(randomize: boolean): void {
  running?.cancel();
  running = undefined;
  container.classList.remove("arranging");
  if (cy.nodes().length === 0) return;
  if (cy.nodes().length > maxDirectLayout) {
    container.classList.toggle("arranging", randomize);
    const cancel = arrangeInSteps(
      cy.nodes().map((node) => ({ id: node.id(), ...node.position() })),
      cy.edges().map((edge) => ({ source: edge.source().id(), target: edge.target().id() })),
      randomize,
      (places) => {
        running = undefined;
        container.classList.remove("arranging");
        cy.batch(() => {
          for (const { id, x, y } of places) cy.getElementById(id).position({ x, y });
        });
        cy.fit(undefined, 40);
        frame(randomize);
      },
    );
    running = { cancel, randomize };
    return;
  }
  cy.layout({
    name: "cose",
    animate: false,
    randomize,
    padding: 40,
    nodeDimensionsIncludeLabels: true,
    idealEdgeLength: () => 70,
    nodeRepulsion: () => 8000,
    nodeOverlap: 12,
    componentSpacing: 60,
    numIter: 1000,
    gravity: 2,
  }).run();
  frame(randomize);
}

/** Adjusts the view after a layout. */
function frame(randomize: boolean): void {
  // The layout ignores the shape of the panel: turn the graph to make the most of it.
  const { w, h } = cy.elements().boundingBox();
  if (randomize && w > h !== container.clientWidth > container.clientHeight) {
    cy.nodes().positions((node) => ({ x: node.position().y, y: node.position().x }));
    cy.fit(undefined, 40);
  }
  if (cy.zoom() > 1.4) {
    cy.zoom(1.4);
    cy.center();
  }
}

function markActive(): void {
  cy.nodes().removeClass("active");
  if (active !== undefined) cy.getElementById(active).addClass("active");
}

type Target = cytoscape.NodeSingular | cytoscape.EdgeSingular;
// `isNode` is not a type guard in the types of Cytoscape.
const isNode = (target: Target): target is cytoscape.NodeSingular => target.isNode();

function highlight(target: Target | undefined): void {
  cy.elements().removeClass("faded");
  cy.nodes().removeClass("hovered");
  if (target && isNode(target)) target.addClass("hovered");
  if (!target) {
    applySearch();
    return;
  }
  const near = isNode(target)
    ? target.closedNeighborhood()
    : target.connectedNodes().union(target as unknown as cytoscape.CollectionArgument);
  cy.elements().difference(near).addClass("faded");
}

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function applySearch(): cytoscape.NodeCollection {
  const searched = normalize(search.value.trim());
  cy.elements().removeClass("faded");
  const found = cy.nodes().filter((node) => normalize(node.data("title")).includes(searched));
  if (searched !== "") cy.elements().difference(found).addClass("faded");
  return found;
}

function showTooltip(target: Target, { x, y }: cytoscape.Position): void {
  const lines: string[] = [];
  if (isNode(target)) {
    const { title, type, status, tags, orphan, path } = target.data();
    lines.push(title, [type, status].filter(Boolean).join(", "), tags.join(", "), path);
    if (orphan) lines.push(texts.orphan);
  } else {
    const { kind, type, count } = target.data();
    const [from, to] = [target.source().data("title"), target.target().data("title")];
    const label = { relation: type, link: texts.linksTo, inclusion: texts.includes, project: texts.belongsTo }[kind as EdgeKind];
    lines.push(`${from} → ${to}`, count > 1 ? fill(texts.times, label, count) : label);
  }
  tooltip.replaceChildren(
    ...lines.filter((line) => line !== "").map((line) => {
      const row = document.createElement("div");
      row.textContent = line;
      return row;
    }),
  );
  tooltip.hidden = false;
  const { offsetWidth, offsetHeight } = tooltip;
  // The graph is inside the view, below the floating controls.
  const { offsetLeft, offsetTop } = container;
  tooltip.style.left = `${offsetLeft + Math.max(4, Math.min(x + 14, container.clientWidth - offsetWidth - 4))}px`;
  tooltip.style.top = `${offsetTop + Math.max(4, Math.min(y + 14, container.clientHeight - offsetHeight - 4))}px`;
}

cy.on("mouseover", "node, edge", ({ target, renderedPosition }) => {
  container.style.cursor = target.isNode() ? "pointer" : "default";
  highlight(target);
  showTooltip(target, renderedPosition);
});
cy.on("mouseout", "node, edge", () => {
  container.style.cursor = "default";
  tooltip.hidden = true;
  highlight(undefined);
});
cy.on("tap", "node", ({ target }) => {
  tooltip.hidden = true;
  vscode.postMessage({ type: "open", path: target.id() });
});

// --- Filters

function update(change: Partial<State>): void {
  Object.assign(state, change);
  vscode.setState(state);
  showFilters();
  render();
}

function checkbox(label: string, checked: boolean, icon: SVGElement | undefined, onChange: (checked: boolean) => void): HTMLElement {
  const row = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  row.append(input, ...(icon ? [icon] : []), label);
  return row;
}

function svg(width: number, content: [string, Record<string, string>][]): SVGElement {
  const create = (name: string, attributes: Record<string, string>) => {
    const item = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) item.setAttribute(key, value);
    return item;
  };
  const result = create("svg", { width: String(width), height: "12", viewBox: `0 0 ${width} 12`, "aria-hidden": "true" });
  result.append(...content.map(([name, attributes]) => create(name, attributes)));
  return result as SVGElement;
}

function nodeIcon(type: string): SVGElement {
  const { color: fill, shape } = appearanceOf(type, isDark());
  const points = pointsOf(shape)?.map((value) => 6 + 5 * value);
  return svg(12, [
    points ? ["polygon", { points: points.join(" "), fill }] : ["circle", { cx: "6", cy: "6", r: "5", fill }],
  ]);
}

function edgeIcon(kind: EdgeKind): SVGElement {
  const width = kind === "relation" ? "2" : "1";
  const line = { x1: "0", y1: "6", x2: "24", y2: "6", stroke: "currentColor", "stroke-width": width };
  const dashes = { inclusion: "4 3", project: "1 2" } as Partial<Record<EdgeKind, string>>;
  return svg(24, [["line", dashes[kind] ? { ...line, "stroke-dasharray": dashes[kind] } : line]]);
}

const toggle = <T>(list: T[], item: T, isIn: boolean) => (isIn ? [...list, item] : list.filter((other) => other !== item));

function options(
  select: HTMLSelectElement,
  all: string,
  values: string[],
  selected: string | undefined,
  label: (value: string) => string = (value) => value,
): void {
  // The selected value is kept even if no note has it any more.
  const items = [...new Set(selected === undefined ? values : [...values, selected])].sort((a, b) => label(a).localeCompare(label(b)));
  select.replaceChildren(new Option(all, ""), ...items.map((value) => new Option(label(value), value)));
  select.value = selected ?? "";
}

function showFilters(): void {
  const isLocal = state.scope === "note";
  element("scope-base").setAttribute("aria-pressed", String(!isLocal));
  element("scope-note").setAttribute("aria-pressed", String(isLocal));
  element("depth-label").hidden = !isLocal;
  element<HTMLSelectElement>("depth").value = String(state.depth);

  const counts = new Map<string, number>();
  for (const { type = "" } of network.nodes) counts.set(type, (counts.get(type) ?? 0) + 1);
  for (const type of state.hiddenTypes) if (!counts.has(type)) counts.set(type, 0);
  element("types").replaceChildren(
    ...[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([type, count]) =>
      checkbox(`${type || texts.noType} (${count})`, !state.hiddenTypes.includes(type), nodeIcon(type), (checked) =>
        update({ hiddenTypes: toggle(state.hiddenTypes, type, !checked) }),
      ),
    ),
  );
  const labels: [EdgeKind, string][] = [
    ["relation", texts.relations],
    ["link", texts.links],
    ["inclusion", texts.inclusions],
    ["project", texts.projects],
  ];
  element("kinds").replaceChildren(
    ...labels.map(([kind, label]) =>
      checkbox(label, state.kinds.includes(kind), edgeIcon(kind), (checked) =>
        update({ kinds: toggle(state.kinds, kind, checked) }),
      ),
    ),
  );
  const statuses = network.nodes.flatMap(({ status }) => status ?? []);
  options(element<HTMLSelectElement>("status"), texts.anyStatus, statuses, state.status);
  const tags = new Map(network.nodes.flatMap((node) => node.tags).map((tag) => [tag.toLowerCase(), tag]));
  options(element<HTMLSelectElement>("tag"), texts.anyTag, [...tags.values()], state.tag);
  const projects = new Map(network.nodes.filter(({ type }) => type === "project").map(({ path, title }) => [path, title]));
  const titles = [...projects.values()];
  options(element<HTMLSelectElement>("project"), texts.anyProject, [...projects.keys()], state.project, (path) => {
    const title = projects.get(path) ?? path;
    // Two projects can have the same title.
    return titles.filter((other) => other === title).length > 1 ? `${title} (${path})` : title;
  });
  element("orphan-icon").replaceChildren(
    svg(12, [["circle", { cx: "6", cy: "6", r: "4.5", fill: "none", stroke: "currentColor", "stroke-width": "1.5" }]]),
  );
  element<HTMLInputElement>("orphans").checked = state.orphansOnly;
}

const choose = (key: "status" | "tag" | "project") => ({ target }: Event) => {
  delete state[key];
  const { value } = target as HTMLSelectElement;
  update(value === "" ? {} : { [key]: value });
};
element("scope-base").addEventListener("click", () => update({ scope: "base" }));
element("scope-note").addEventListener("click", () => update({ scope: "note" }));
element("depth").addEventListener("change", ({ target }) => update({ depth: Number((target as HTMLSelectElement).value) }));
element("status").addEventListener("change", choose("status"));
element("tag").addEventListener("change", choose("tag"));
element("project").addEventListener("change", choose("project"));
element("orphans").addEventListener("change", ({ target }) => update({ orphansOnly: (target as HTMLInputElement).checked }));
element("arrange").addEventListener("click", () => arrange(true));
element("fit").addEventListener("click", () => cy.fit(undefined, 40));
element("toggle-filters").addEventListener("click", ({ currentTarget }) => {
  const filters = element("filters");
  filters.hidden = !filters.hidden;
  (currentTarget as HTMLElement).setAttribute("aria-expanded", String(!filters.hidden));
  cy.resize();
});
search.addEventListener("input", applySearch);
search.addEventListener("keydown", ({ key }) => {
  if (key !== "Enter" || search.value.trim() === "") return;
  const found = applySearch();
  if (found.length > 0) cy.animate({ fit: { eles: found, padding: 120 } }, { duration: 200 });
});

// --- Extension

window.addEventListener("message", ({ data }: MessageEvent<ToView>) => {
  if (data.type === "network") {
    network = data.network;
    active = data.active;
    showFilters();
    render();
  } else if (data.type === "scope") {
    update({ scope: data.scope });
  } else if (data.path !== active) {
    active = data.path;
    if (state.scope === "note") render();
    else markActive();
  }
});
new MutationObserver(() => {
  applyStyle();
  showFilters();
}).observe(document.body, { attributes: true, attributeFilter: ["class"] });
new ResizeObserver(() => cy.resize()).observe(container);
// The graph starts below the floating controls, whose height depends on the width of the panel.
const header = document.querySelector("header")!;
new ResizeObserver(() => document.body.style.setProperty("--controls", `${header.offsetTop + header.offsetHeight}px`)).observe(header);

applyStyle();
vscode.postMessage({ type: "ready" });
