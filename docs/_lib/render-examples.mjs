// Checks the notes of `docs/_examples` with the engine of Holotyp, then compiles them to the
// images of the tutorials. Run `npm run build` first: the Typst package is taken from `dist/`.
//
//   node docs/_lib/render-examples.mjs
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initializeBase } from "../../src/application/initialize-base.ts";
import { WorkspaceService } from "../../src/application/workspace-service.ts";

const docs = join(import.meta.dirname, "..");
const project = join(docs, "..");
const base = mkdtempSync(join(tmpdir(), "holotyp-docs-"));

const images = {
  "notes/half-power-method": "note",
  "projects/footbridge-study": "project",
  "notes/modal-testing-theory-practice-and-application": "reading-note",
  "publications/vibration-report": "report",
  "daily/2026-12-18": "daily",
};

try {
  cpSync(join(docs, "_examples"), base, { recursive: true });
  await initializeBase(base, join(project, "dist/base"));
  const engine = new WorkspaceService({ parserPath: join(project, "src/parser/typst-parser.wasm") });
  const workspace = await engine.open(base);
  await workspace.index.updateAll();
  const problems = [...(await workspace.validation.base())].filter(([, items]) => items.length > 0);
  console.log(`${workspace.notes.list().length} notes, ${problems.length} files with problems`);
  await workspace.close();
  if (problems.length > 0) {
    console.error(JSON.stringify(problems, null, 2));
    process.exitCode = 1;
  } else {
    for (const [note, image] of Object.entries(images)) {
      // Images as high as their content, instead of whole pages.
      const path = join(base, `${note}.typ`);
      const page = "page: (height: auto)";
      const source = readFileSync(path, "utf8")
        .replace("#show: theme.with(", `#show: theme.with(${page}, `)
        .replace(/^#show: theme$/m, `#show: theme.with(${page})`);
      writeFileSync(path, source);
      execFileSync("typst", [
        "compile", "--root", base, "--ppi", "130", "--ignore-system-fonts",
        path, join(docs, `assets/examples/${image}.png`),
      ], { stdio: "inherit" });
    }
  }
} finally {
  rmSync(base, { recursive: true, force: true });
}
