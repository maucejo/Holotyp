import { defineConfig } from "vitest/config";

export default defineConfig({
  // The tests of `tests/extension/` run inside VSCode.
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/extension/**"] },
});
