import type { Core, CytoscapeOptions } from "cytoscape";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

// The view runs in a browser: this is the little of it that the script needs.

let cy: Core;
vi.mock("cytoscape", async (original) => {
  const { default: cytoscape } = await original<{ default: (options: CytoscapeOptions) => Core }>();
  return { default: () => (cy = cytoscape({ headless: true, styleEnabled: true })) };
});

function fakeElement() {
  const listeners = new Map<string, (event: unknown) => void>();
  return {
    dataset: {} as Record<string, string>,
    style: { setProperty() {} },
    classList: { contains: () => false, toggle() {}, remove() {} },
    value: "",
    clientWidth: 800,
    clientHeight: 600,
    append() {},
    replaceChildren() {},
    setAttribute() {},
    getContext: () => ({ fillStyle: "" }),
    addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    dispatch: (type: string, event: unknown = {}) => listeners.get(type)?.(event),
  };
}

const elements = new Map<string, ReturnType<typeof fakeElement>>();
const element = (id: string) => {
  if (!elements.has(id)) elements.set(id, fakeElement());
  return elements.get(id)!;
};
const page = fakeElement();
const show = (...titles: string[]) => page.dispatch("message", {
  data: {
    type: "network",
    network: { nodes: titles.map((title) => ({ path: title, title, tags: [], orphan: true })), edges: [] },
  },
});

beforeAll(async () => {
  const body = element("body");
  body.dataset = { texts: JSON.stringify({ count: "", countOrphans: "" }), scope: "base" };
  class Observer {
    observe() {}
  }
  const globals = {
    document: {
      body, getElementById: element, querySelector: element, createElement: fakeElement, createElementNS: fakeElement,
    },
    window: page,
    getComputedStyle: () => ({ fontFamily: "sans-serif", getPropertyValue: () => "" }),
    acquireVsCodeApi: () => ({ postMessage() {}, getState() {}, setState() {} }),
    MutationObserver: Observer,
    ResizeObserver: Observer,
    Option: class {},
  };
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value);
  // Not a literal: the types of the browser are not those of the tests.
  const script = "../../src/webview/graph.ts";
  await import(script);
});
afterAll(() => vi.unstubAllGlobals());

test("a search remains applied when the graph is updated", () => {
  const faded = () => cy.nodes(".faded").map((node) => node.id()).sort();

  show("Kernels", "Écoute");
  expect(faded()).toEqual([]);
  element("search").value = "ecoute";
  element("search").dispatch("input");
  expect(faded()).toEqual(["Kernels"]);
  // A note is saved, then another one is created.
  show("Kernels", "Écoute");
  expect(faded()).toEqual(["Kernels"]);
  show("Kernels", "Écoute", "Processes");
  expect(faded()).toEqual(["Kernels", "Processes"]);
  element("search").value = "";
  element("search").dispatch("input");
  expect(faded()).toEqual([]);
});

test("notes of a project", () => {
  page.dispatch("message", {
    data: {
      type: "network",
      network: {
        nodes: ["Bridge", "Model", "Other"].map((title) => ({ path: title, title, tags: [], orphan: false })),
        edges: [{ from: "Model", to: "Bridge", kind: "project", count: 1 }],
      },
    },
  });
  element("project").dispatch("change", { target: { value: "Bridge" } });
  expect(cy.nodes().map((node) => node.id()).sort()).toEqual(["Bridge", "Model"]);
  element("project").dispatch("change", { target: { value: "" } });
  expect(cy.nodes()).toHaveLength(3);
});

test("a large graph is arranged even if it is updated in the meantime", async () => {
  const titles = Array.from({ length: 200 }, (_, i) => `Note ${i}`);
  const width = () => cy.nodes().boundingBox({ includeLabels: false }).w;
  show(...titles);
  expect(width()).toBeLessThan(200);
  await new Promise((resolve) => setTimeout(resolve, 5));
  // The new elements replace those of the layout in progress.
  show(...titles);
  await vi.waitFor(() => expect(width()).toBeGreaterThan(400), { timeout: 4000 });
  const before = cy.getElementById("Note 7").position("x");
  show(...titles);
  expect(cy.getElementById("Note 7").position("x")).toBe(before);
});
