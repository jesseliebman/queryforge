import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests run the production build in a real browser.
 * They use the Chrome already installed on the machine (and on GitHub's runners), so nothing is downloaded.
 * Set E2E_CHANNEL=msedge to use Edge instead.
 */
// Its own port: ProductFoundry uses 4173, and a server left running there would be tested by mistake.
const PORT = 4175;
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    channel: process.env.E2E_CHANNEL ?? "chrome",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
