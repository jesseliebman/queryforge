import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** What somebody sees the very first time, with nobody there to explain it. */
const STOPS = 4;
const card = (page: Page) => page.locator(".intro-card");
const scan = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id);
test.beforeEach(async ({ page }) => { await page.goto("/"); });

for (const [width, height] of [[1280, 720], [390, 700]] as const)
  test(`the walkthrough points at each real control without covering it, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await expect(page.locator("#intro-tour")).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#intro-skip")).toBeInViewport({ ratio: 1 });
    expect(await scan(page)).toEqual([]);
    await page.locator("#intro-tour").click();
    for (let i = 1; i <= STOPS; i++) {
      await expect(page.locator(".intro-count")).toHaveText(`${i} of ${STOPS}`);
      await expect(card(page)).toBeInViewport({ ratio: 1 });
      const [a, b] = [(await page.locator(".intro-ring").boundingBox())!, (await card(page).boundingBox())!];
      const both = (p: number, pl: number, q: number, ql: number) => Math.max(0, Math.min(p + pl, q + ql) - Math.max(p, q));
      const hidden = (both(a.y, a.height, b.y, b.height) * both(a.x, a.width, b.x, b.width)) / (a.height * a.width);
      expect(hidden, `stop ${i} covers what it points at`).toBeLessThan(0.02);
      expect(await scan(page), `stop ${i}`).toEqual([]);
      await page.locator("#intro-next").click();
    }
    await expect(page.locator("dialog.intro")).toBeHidden();
    await expect(page.locator(".example.lead")).toBeInViewport();
    await expect(page.locator("#answer, .says, .race, .cards")).toHaveCount(0);
  });

test("skipping works, nothing is stored, and there's a way back in", async ({ page }) => {
  await page.locator("#intro-skip").click();
  await expect(page.locator("dialog.intro")).toBeHidden();
  expect(await page.evaluate(() => localStorage.length + document.cookie.length)).toBe(0);
  await page.locator("#intro-replay").click();
  await page.locator("#intro-tour").click();
  await page.locator("#intro-next").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog.intro")).toBeHidden();
  await expect(page.locator("#answer, .says, .race, .cards")).toHaveCount(0);
});
