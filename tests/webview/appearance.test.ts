import { expect, test } from "vitest";
import { shortTitle } from "../../src/webview/appearance.ts";

test("long titles are cut after a word in the graph", () => {
  expect(shortTitle("Spaced repetition")).toBe("Spaced repetition");
  expect(shortTitle("A thirty-character title, ok.")).toBe("A thirty-character title, ok.");
  expect(shortTitle("Reading: The art of learning well, from memory to habits")).toBe("Reading: The art of learning…");
  expect(shortTitle("Representation, of the problem")).toBe("Representation, of the problem");
  expect(shortTitle("Representation, of the problem space")).toBe("Representation, of the problem…");
  expect(shortTitle("Supercalifragilisticexpialidocious-and-more")).toBe("Supercalifragilisticexpialidoc…");
});
