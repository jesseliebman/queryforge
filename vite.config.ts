import { defineConfig } from "vitest/config";

// The current app. The earlier one has its own config in second-version/. Unit tests for both read this file.
// base "./" keeps the build portable (GitHub Pages project site or any static host).
export default defineConfig({
  base: "./",
  build: { outDir: "dist", sourcemap: false },
  test: { include: ["tests/**/*.test.ts", "second-version/tests/**/*.test.ts"], environment: "node" },
});
