import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The optional tour. The app has to make sense to somebody who never opens it, so it never opens itself. */
const STOPS = 3;
const FIRST_CONTROL = ".example.lead";
const RESULTS = "#answer, #clarify";
const card = (page: Page) => page.locator(".intro-card");
const tour = (page: Page) => page.locator("dialog.intro");
const scan = async (page: Page) => (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id);
test.beforeEach(async ({ page }) => { await page.goto("/"); });

for (const [width, height] of [[1280, 720], [375, 667], [320, 640]] as const) {
  test(`arrives on the app, not on the tour, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.reload();
    await expect(tour(page)).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    await expect(page.locator("#intro-replay")).toBeInViewport({ ratio: 1 });
    if (width > 320) await expect(page.locator(FIRST_CONTROL).first()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
  });

  test(`the tour points at each real control without covering it, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.locator("#intro-replay").click();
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
    await expect(tour(page)).toBeHidden();
    await expect(page.locator(RESULTS)).toHaveCount(0);
  });
}

test("Back, Skip, Escape and Replay all work from the keyboard", async ({ page }) => {
  await page.locator("#intro-replay").focus();
  await page.keyboard.press("Enter");
  await page.locator("#intro-next").press("Enter");
  await expect(page.locator(".intro-count")).toHaveText(`2 of ${STOPS}`);
  await page.locator("#intro-back").press("Enter");
  await expect(page.locator(".intro-count")).toHaveText(`1 of ${STOPS}`);
  await page.locator("#intro-skip").press("Enter");
  await expect(tour(page)).toBeHidden();
  await expect(page.locator("#intro-replay")).toBeFocused();
  await expect(page.locator("#intro-replay")).toHaveText("Replay tour");
  await page.keyboard.press("Enter");
  await expect(page.locator(".intro-count")).toHaveText(`1 of ${STOPS}`);
  await page.keyboard.press("Escape");
  await expect(tour(page)).toBeHidden();
});

test("the tour gives you back what you were doing", async ({ page }) => {
  await page.locator("#q").fill("How many players signed up by platform?"); await page.keyboard.press("Enter"); await expect(page.locator("#answer")).toBeVisible();
  const before = await page.locator("main").innerText();
  await page.locator("#intro-replay").click();
  for (let i = 0; i < STOPS; i++) await page.locator("#intro-next").click();
  expect(await page.locator("main").innerText()).toBe(before);
});
