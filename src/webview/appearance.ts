// Hues follow those of the types in the `pkm` package (src/style.typ), adjusted to be visible
// on light and dark themes, with a contrast of at least 4.5:1 with the background of the editor.
// Colors alone cannot separate every type: each one has a shape too.

export interface Appearance {
  color: string;
  shape: Shape;
}

/** Polygons shared by the graph and the legend, in a square from -1 to 1. */
const polygons = {
  square: [-0.85, -0.85, 0.85, -0.85, 0.85, 0.85, -0.85, 0.85],
  triangle: [0, -1, 1, 0.85, -1, 0.85],
  diamond: [0, -1, 1, 0, 0, 1, -1, 0],
  hexagon: [-0.5, -0.9, 0.5, -0.9, 1, 0, 0.5, 0.9, -0.5, 0.9, -1, 0],
  pentagon: [0, -1, 1, -0.25, 0.62, 0.95, -0.62, 0.95, -1, -0.25],
  star: [0, -1, 0.28, -0.35, 1, -0.3, 0.45, 0.17, 0.62, 0.9, 0, 0.5, -0.62, 0.9, -0.45, 0.17, -1, -0.3, -0.28, -0.35],
  plus: [-0.35, -1, 0.35, -1, 0.35, -0.35, 1, -0.35, 1, 0.35, 0.35, 0.35, 0.35, 1, -0.35, 1, -0.35, 0.35, -1, 0.35, -1, -0.35, -0.35, -0.35],
  parallelogram: [-0.4, -0.75, 1, -0.75, 0.4, 0.75, -1, 0.75],
  triangleDown: [-1, -0.85, 1, -0.85, 0, 1],
  bookmark: [-0.75, -1, 0.75, -1, 0.75, 1, 0, 0.4, -0.75, 1],
  bowtie: [-1, -0.9, 0, -0.3, 1, -0.9, 1, 0.9, 0, 0.3, -1, 0.9],
} as const;

export type Shape = "circle" | keyof typeof polygons;

const types: Record<string, [string, string, Shape]> = {
  // type: [light theme, dark theme, shape]
  concept: ["#3949ab", "#8291e3", "circle"],
  literature: ["#00796b", "#4db6a6", "square"],
  capture: ["#b25900", "#e0913a", "triangle"],
  daily: ["#2e7d32", "#6fb35f", "diamond"],
  project: ["#546e7a", "#9aaab3", "hexagon"],
  composite: ["#8e24aa", "#c07ddb", "star"],
  // Not standard, but named by the package.
  research: ["#c2185b", "#f0709c", "plus"],
  technical: ["#00728a", "#4fb4ca", "parallelogram"],
  method: ["#795548", "#bf9f92", "triangleDown"],
  teaching: ["#1565c0", "#64a6ee", "bookmark"],
  collaboration: ["#666d0c", "#b4bc4c", "bowtie"],
};

/** The types of the user share an appearance: their name is in the legend and the tooltips. */
export function appearanceOf(type: string | undefined, dark: boolean): Appearance {
  const [light, night, shape] = types[type ?? ""] ?? ["#757575", "#a0a0a0", "pentagon"];
  return { color: dark ? night : light, shape };
}

export function pointsOf(shape: Shape): readonly number[] | undefined {
  return shape === "circle" ? undefined : polygons[shape];
}

/** Longest title displayed in the graph; the whole title is in the tooltip. */
const maxTitleLength = 30;

/** Title cut after a word, so that long titles do not cover the graph. */
export function shortTitle(title: string): string {
  if (title.length <= maxTitleLength) return title;
  const cut = title.slice(0, maxTitleLength + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > maxTitleLength / 2 ? cut.slice(0, space) : cut.slice(0, maxTitleLength)).replace(/[\s,.;:–—-]+$/u, "")}…`;
}
