import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { appearanceOf, pointsOf, shortTitle } from "../../src/webview/appearance.ts";

test("long titles are cut after a word in the graph", () => {
  expect(shortTitle("Spaced repetition")).toBe("Spaced repetition");
  expect(shortTitle("A thirty-character title, ok.")).toBe("A thirty-character title, ok.");
  expect(shortTitle("Reading: The art of learning well, from memory to habits")).toBe("Reading: The art of learning…");
  expect(shortTitle("Representation, of the problem")).toBe("Representation, of the problem");
  expect(shortTitle("Representation, of the problem space")).toBe("Representation, of the problem…");
  expect(shortTitle("Supercalifragilisticexpialidocious-and-more")).toBe("Supercalifragilisticexpialidoc…");
});

test("each type named by the package has its own symbol, visible on light and dark themes", () => {
  const { types } = JSON.parse(
    readFileSync(new URL("../../packages/pkm/src/i18n/en.json", import.meta.url), "utf8"),
  ) as { types: Record<string, string> };
  const luminance = (color: string) => {
    const [r, g, b] = [1, 3, 5].map((index) => {
      const value = parseInt(color.slice(index, index + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (high! + 0.05) / (low! + 0.05);
  };
  const names = [...Object.keys(types), "experiment"];
  for (const [dark, background] of [[false, "#ffffff"], [true, "#1f1f1f"]] as const) {
    const looks = names.map((name) => appearanceOf(name, dark));
    expect(new Set(looks.map(({ shape }) => shape)).size).toBe(names.length);
    expect(new Set(looks.map(({ color }) => color)).size).toBe(names.length);
    for (const { color } of looks) expect(contrast(color, background)).toBeGreaterThanOrEqual(4.5);
  }
  for (const name of names) {
    const points = pointsOf(appearanceOf(name, false).shape) ?? [];
    expect(points.length % 2).toBe(0);
    expect(points.every((value) => Math.abs(value) <= 1)).toBe(true);
  }
  expect(appearanceOf("experiment", false)).toEqual(appearanceOf(undefined, false));
});
