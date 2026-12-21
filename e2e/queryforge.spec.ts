import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EXAMPLES } from "../src/ui/examples";

/**
 * Real-browser tests of the production build: keyboard use, results and refusals as a visitor sees them,
 * axe with colour contrast, reflow, and that nothing leaves the page.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const results = (page: Page) => page.getByRole("region", { name: "Results" });
const status = (page: Page) => page.locator('[role="status"].sr');
const example = (page: Page, q: string) => page.getByRole("button", { name: new RegExp(q.replace(/[?]/g, "\\?")) }).first();

async function audit(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test.describe("keyboard use", () => {
  test("the skip link is the first tab stop and moves focus to main", async ({ page }) => {
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: /Skip to/ });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test("typing a question and pressing Enter asks it, with focus staying where the visitor is", async ({ page }) => {
    const q = page.getByLabel("Ask a question about the data");
    await q.click();
    await page.keyboard.type("What was net revenue by region?");
    await page.keyboard.press("Enter");
    await expect(results(page).getByText(/Trusted result|all \d+ checks passed/).first()).toBeVisible();
    await expect(results(page).locator("table").first()).toBeVisible();
    await expect(status(page)).toHaveText(/^Trusted result: all \d+ checks passed\. 4 rows returned\./);
  });

  test("an example button works with Enter and with Space", async ({ page }) => {
    const b = example(page, EXAMPLES[0]!.question);
    await b.focus();
    await page.keyboard.press("Enter");
    await expect(results(page).locator("table").first()).toBeVisible();
    const b2 = example(page, EXAMPLES[2]!.question);
    await b2.focus();
    await page.keyboard.press("Space");
    await expect(results(page)).toContainText(/average order value/i);
  });

  test("the draft-metric override is reachable by keyboard and moves focus to Results", async ({ page }) => {
    await example(page, EXAMPLES[5]!.question).click();
    await expect(status(page)).toHaveText(/^Blocked:/);
    const run = page.getByRole("button", { name: "Run anyway with draft metric" });
    await run.focus();
    await page.keyboard.press("Enter");
    await expect(results(page)).toBeFocused();
    await expect(results(page)).toContainText(/draft/i);
  });

  test("focus ring is visible on controls", async ({ page }) => {
    const q = page.getByLabel("Ask a question about the data");
    await q.focus();
    const w = await q.evaluate((e) => parseFloat(getComputedStyle(e).outlineWidth) * (getComputedStyle(e).outlineStyle === "none" ? 0 : 1));
    expect(w).toBeGreaterThanOrEqual(2);
  });
});

test.describe("what a visitor sees for each kind of question", () => {
  for (const ex of EXAMPLES) {
    test(`${ex.expect}: ${ex.question}`, async ({ page }) => {
      await example(page, ex.question).click();
      const s = status(page);
      if (ex.expect === "refused") await expect(s).toHaveText(/^Not answered:/);
      else if (ex.expect === "blocked") await expect(s).toHaveText(/^Blocked:/);
      else if (ex.expect === "warning") await expect(s).toHaveText(/^Result with caution:/);
      else await expect(s).toHaveText(/^Trusted result:/);
      if (ex.expect === "warning") await expect(results(page)).toContainText(/small|sample|warn/i);
      if (ex.expect === "refused" || ex.expect === "blocked") await expect(results(page).locator("table")).toHaveCount(0); // no numbers on a refusal
      else await expect(results(page).locator("table").first()).toBeVisible();
    });
  }

  test("the manual builder produces a checked result", async ({ page }) => {
    await page.getByText(/Build a query manually|manual/i).first().click();
    await page.getByLabel("Group by (first)").selectOption("channel");
    await page.getByRole("checkbox", { name: /Average order value/i }).check();
    await page.getByRole("button", { name: "Run query" }).click();
    await expect(status(page)).toHaveText(/^Trusted result:/);
  });
});

test.describe("accessibility in a real browser, including colour contrast", () => {
  test("axe: initial page, panels open, and a result of every kind", async ({ page }) => {
    await audit(page);
    await page.locator("details").evaluateAll((l) => l.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await audit(page);
    for (const ex of EXAMPLES) {
      await example(page, ex.question).click();
      await expect(status(page)).not.toHaveText("");
      await audit(page);
    }
    await example(page, EXAMPLES[5]!.question).click();
    await page.getByRole("button", { name: "Run anyway with draft metric" }).click();
    await audit(page);
  });
});

test.describe("reflow", () => {
  for (const width of [320, 375]) {
    test(`no horizontal page scroll at ${width}px, including the widest result`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await page.goto("/");
      const check = async (label: string) => {
        const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        const wide = sw <= cw ? [] : await page.evaluate((limit) => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > limit + 0.5).slice(0, 6).map((e) => `${e.tagName.toLowerCase()}.${e.className} right=${Math.round(e.getBoundingClientRect().right)}`), cw);
        expect(sw, `${label} at ${width}px; wider than the screen: ${wide.join(" | ")}`).toBeLessThanOrEqual(cw);
      };
      await check("initial");
      for (const ex of EXAMPLES) {
        await example(page, ex.question).click();
        await check(ex.question);
      }
    });
  }
});

test.describe("privacy and safety", () => {
  test("makes no requests beyond the app's own files, and stores nothing", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.hostname !== "127.0.0.1" && u.protocol.startsWith("http")) external.push(r.url());
    });
    await page.goto("/");
    for (const ex of EXAMPLES) await example(page, ex.question).click();
    expect(external).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
  });

  test("markup typed into the question box is shown as text, never run", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").fill('<img src=x onerror="window.__pwned=1"> revenue by region');
    await page.keyboard.press("Enter");
    await expect(page.locator("#app img, main img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  });
});
