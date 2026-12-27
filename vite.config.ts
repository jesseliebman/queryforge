import { defineConfig } from "vitest/config";

// base "./" keeps the build portable (GitHub Pages project site or any static host).
export default defineConfig({
  base: "./",
  build: { outDir: "dist", sourcemap: false },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
