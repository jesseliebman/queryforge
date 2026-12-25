import { defineConfig } from "vite";

/** The earlier version, kept working at second-version/ inside the site. `npm run build` builds the current app first, then adds this. Its rules and data are the current app's, in src/players/, so the dev server has to be let out of this folder. */
export default defineConfig({ root: import.meta.dirname, base: "./", server: { fs: { allow: [".."] } }, build: { outDir: "../dist/second-version", emptyOutDir: true } });
