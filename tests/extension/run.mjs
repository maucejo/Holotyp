// Runs the integration tests in a real VSCode, with its own profile. VSCODE_VERSION selects
// the version to download (default: the oldest supported one).
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTests } from "@vscode/test-electron";
import { build } from "esbuild";

const root = join(import.meta.dirname, "../..");
// A short path: on macOS, VSCode creates a socket in its profile.
const temporary = mkdtempSync(join(tmpdir(), "tsr-"));
const base = join(temporary, "base");
mkdirSync(base);
const tests = join(temporary, "tests.cjs");
try {
  await build({
    entryPoints: [join(import.meta.dirname, "extension.test.ts")],
    outfile: tests,
    bundle: true,
    platform: "node",
    format: "cjs",
    external: ["vscode"],
  });
  await runTests({
    version: process.env.VSCODE_VERSION ?? "1.103.0",
    extensionDevelopmentPath: root,
    extensionTestsPath: tests,
    launchArgs: [
      base,
      "--disable-extensions",
      "--disable-workspace-trust",
      "--skip-welcome",
      `--user-data-dir=${join(temporary, "u")}`,
    ],
  });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
