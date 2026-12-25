import { defineConfig } from "vite";

/** The earlier version, kept working at second-version/ inside the site. `npm run build` builds the current app first, then adds this. */
export default defineConfig({ root: import.meta.dirname, base: "./", build: { outDir: "../dist/second-version", emptyOutDir: true } });
