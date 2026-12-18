import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

// See § 1 of docs/core-specification.md.
const allowed: Record<string, string[]> = {
  domain: [],
  parser: ["domain"],
  extraction: ["domain", "parser"],
  bibliography: [],
  resolution: ["domain"],
  graph: ["domain", "resolution"],
  validation: ["domain", "resolution", "graph"],
  indexing: ["domain", "resolution", "bibliography"],
  search: ["domain"],
  storage: ["domain"],
  // The only layer that chooses implementations.
  application: [
    "domain", "parser", "extraction", "resolution", "graph", "validation", "indexing", "search",
    "storage",
  ],
};

const root = join(import.meta.dirname, "../src");
const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((path) =>
  path.endsWith(".ts"),
);

test.each(files)("dependencies of %s", (path) => {
  const layer = path.split(/[\\/]/)[0]!;
  expect(Object.keys(allowed)).toContain(layer);
  const source = readFileSync(join(root, path), "utf8");
  for (const [, specifier] of source.matchAll(/^(?:import|export|\}) (?:.* from |from )?"([^"]+)";$/gm)) {
    if (specifier!.startsWith("node:")) {
      expect(layer).not.toBe("domain");
    } else if (specifier!.startsWith("../")) {
      expect(allowed[layer]).toContain(specifier!.split("/")[1]);
    } else {
      // No `vscode`, and no runtime package.
      expect(specifier).toMatch(/^\.\//);
    }
  }
});
