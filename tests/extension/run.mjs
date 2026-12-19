// Runs the integration tests in a real VSCode, with its own profile. VSCODE_VERSION selects
// the version to download (default: the oldest supported one). TINYMIST_PATH, the folder of an
// installed Tinymist extension, also tests the preview. VSCODE_LOCALE selects another language.
// EXTENSION_PATH tests another copy of the extension, such as the content of a .vsix file.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runTests } from "@vscode/test-electron";
import { build } from "esbuild";

const extension = process.env.EXTENSION_PATH ?? join(import.meta.dirname, "../..");
// A short path: on macOS, VSCode creates a socket in its profile.
const temporary = mkdtempSync(join(tmpdir(), "tsr-"));
const base = join(temporary, "base");
mkdirSync(base);
const profile = join(temporary, "u");
const locale = process.env.VSCODE_LOCALE;
if (locale) {
  // Makes VSCode use a language without downloading its translations.
  const translations = join(temporary, "main.i18n.json");
  writeFileSync(translations, JSON.stringify({ version: "1.0.0", contents: {} }));
  mkdirSync(profile);
  writeFileSync(
    join(profile, "languagepacks.json"),
    JSON.stringify({
      [locale]: {
        hash: "0",
        label: locale,
        extensions: [{ extensionIdentifier: { id: "test.language-pack" }, version: "1.0.0" }],
        translations: { vscode: translations },
      },
    }),
  );
}
// In the folder of the extension, so that both share the same `vscode` API object.
const tests = join(extension, ".vscode-test/tests.cjs");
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
    extensionDevelopmentPath: [extension, process.env.TINYMIST_PATH].filter((path) => path),
    extensionTestsPath: tests,
    launchArgs: [
      base,
      "--disable-extensions",
      "--disable-workspace-trust",
      "--skip-welcome",
      `--user-data-dir=${profile}`,
      ...(locale ? [`--locale=${locale}`] : []),
    ],
  });
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
