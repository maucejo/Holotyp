// Writes THIRD-PARTY-NOTICES.txt: the licenses of the components distributed with the extension.
// To run after updating Cytoscape.js, d3-force, yaml, the icons or the dependencies of `crates/typst-parser`.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const crate = "crates/typst-parser";
const target = "wasm32-unknown-unknown";
const cargo = (...args) =>
  execFileSync("cargo", args, { cwd: crate, encoding: "utf8", maxBuffer: 1 << 28 });

// Only the crates compiled into the WebAssembly module, without build tools.
const compiled = new Set(
  cargo("tree", "--locked", "--target", target, "-e", "normal,no-proc-macro", "--prefix", "none", "-f", "{p}")
    .split("\n")
    .map((line) => line.split(" ").slice(0, 2).join("@").replace("@v", "@")),
);
const { packages } = JSON.parse(
  cargo("metadata", "--locked", "--format-version", "1", "--filter-platform", target),
);
const crates = packages
  .filter(({ name, version, source }) => source && compiled.has(`${name}@${version}`))
  .sort((a, b) => a.name.localeCompare(b.name, "en"))
  .map((item) => ({ ...item, folder: dirname(item.manifest_path) }));

const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim();
const texts = new Map();
const add = (text, component) => texts.set(text, [...(texts.get(text) ?? []), component]);

const components = [];
const declare = (name, license, url) => components.push(`- ${name}: ${license}${url ? `, ${url}` : ""}`);

const cytoscape = JSON.parse(read("node_modules/cytoscape/package.json"));
declare(`Cytoscape.js ${cytoscape.version}`, "MIT", "https://js.cytoscape.org");
add(read("node_modules/cytoscape/LICENSE"), "Cytoscape.js");
for (const name of ["d3-force", "d3-dispatch", "d3-quadtree", "d3-timer"]) {
  const { version, license } = JSON.parse(read(`node_modules/${name}/package.json`));
  declare(`${name} ${version}`, license, `https://github.com/d3/${name}`);
  add(read(`node_modules/${name}/LICENSE`), name);
}
const yaml = JSON.parse(read("node_modules/yaml/package.json"));
declare(`yaml ${yaml.version}`, "ISC", "https://eemeli.org/yaml");
add(read("node_modules/yaml/LICENSE"), "yaml");
declare("Octicons", "MIT", "https://github.com/primer/octicons");
add(read("packages/pkm/src/icons/LICENSE"), "Octicons");

const apache = [];
for (const { name, version, license, repository, folder } of crates) {
  declare(`${name} ${version}`, license, repository);
  const file = ["LICENSE-MIT", "LICENSE.txt", "LICENSE"].find((item) => existsSync(join(folder, item)));
  if (license === "Apache-2.0") apache.push(name);
  else if (file) add(read(join(folder, file)), name);
  else throw new Error(`No license file was found for ${name}.`);
  if (license.includes("Unicode-3.0")) add(read(join(folder, "LICENSE-UNICODE")), name);
}
// These crates do not contain the text of the license.
const apacheText = crates
  .map(({ folder }) => join(folder, "LICENSE-APACHE"))
  .find((path) => existsSync(path) && read(path).includes("END OF TERMS AND CONDITIONS"));
if (!apacheText) throw new Error("The text of the Apache License 2.0 was not found.");
add(read(apacheText), apache.join(", "));
add(read("scripts/typst-notice.txt"), "typst-syntax, notice of the Typst project");

const line = "=".repeat(80);
writeFileSync(
  "THIRD-PARTY-NOTICES.txt",
  `Holotyp includes the following components. When several licenses are offered, MIT is used.\n\n${
    components.join("\n")
  }\n\n${
    [...texts].map(([text, names]) => `${line}\n${names.join(", ")}\n${line}\n\n${text}\n`).join("\n")
  }`,
);
