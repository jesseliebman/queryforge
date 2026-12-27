import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests run the production build in a real browser.
 * They use the Chrome already installed on the machine (and on GitHub's runners), so nothing is downloaded.
 * Set E2E_CHANNEL=msedge to use Edge instead.
 * Set E2E_BROWSER=firefox or webkit to use Playwright's own build of that engine (npx playwright install firefox).
 * Set E2E_PREBUILT=1 to test the dist/ folder that is already there, so a release uploads exactly what was tested.
 */
const BROWSERS = ["chromium", "firefox", "webkit"] as const;
const browserName = BROWSERS.find((b) => b === process.env.E2E_BROWSER);
if (process.env.E2E_BROWSER && !browserName) throw new Error(`E2E_BROWSER must be one of ${BROWSERS.join(", ")}`);
// Its own port: ProductFoundry uses 4173, and a server left running there would be tested by mistake.
const PORT = 4175;
const SITE = `http://127.0.0.1:${PORT}/`;
const serve = `npx vite preview --port ${PORT} --strictPort --host 127.0.0.1`;
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  // The run takes about 5 seconds on purpose, so a check that follows it has to wait longer than that.
  expect: { timeout: 12_000 },
  use: {
    baseURL: SITE,
    ...(browserName ? { browserName } : { channel: process.env.E2E_CHANNEL ?? "chrome" }),
    trace: "retain-on-failure",
  },
  webServer: {
    command: process.env.E2E_PREBUILT ? serve : `npm run build && ${serve}`,
    url: SITE,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
