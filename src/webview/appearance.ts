// Hues follow those of the types in the `pkm` package (src/style.typ), adjusted to be visible
// on light and dark themes. Colors alone cannot separate every type: each one has a shape too.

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
} as const;

export type Shape = "circle" | keyof typeof polygons;

const types: Record<string, [string, string, Shape]> = {
  // type: [light theme, dark theme, shape]
  concept: ["#3949ab", "#7c8ce0", "circle"],
  literature: ["#1e88e5", "#42a5f5", "square"],
  capture: ["#b26a00", "#d08a1d", "triangle"],
  daily: ["#2e7d4f", "#4fae78", "diamond"],
  project: ["#546e7a", "#90a4ae", "hexagon"],
  composite: ["#8e24aa", "#c77ddb", "star"],
};

/** Other types share an appearance: their name is in the legend and the tooltips. */
export function appearanceOf(type: string | undefined, dark: boolean): Appearance {
  const [light, night, shape] = types[type ?? ""] ?? ["#767676", "#a0a0a0", "pentagon"];
  return { color: dark ? night : light, shape };
}

export function pointsOf(shape: Shape): readonly number[] | undefined {
  return shape === "circle" ? undefined : polygons[shape];
}
