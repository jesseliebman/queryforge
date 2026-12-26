import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Real-browser tests of the production build: the whole launch, the refusals, keyboard use, axe with contrast, reflow and privacy. */
const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).click();
const unfold = (page: Page, name: string) => page.locator("summary", { hasText: name }).click();
const h2 = (page: Page) => page.locator(".stage h2").first();
/** What to do with the report next is behind one line. */
const more = (page: Page) => unfold(page, "More from this run");
async function audit(page: Page) {
  // The bars stay on top of whatever is under them, and a button half behind one reads as too small. A window as tall as the page shows everything at once.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, await page.evaluate(() => document.documentElement.scrollHeight)) });
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  await page.setViewportSize(size);
}
/** Inside the screen from left to right, without scrolling a table sideways. */
const seen = async (cell: Locator) => { const box = (await cell.boundingBox())!, edge = await cell.evaluate((e) => e.closest('[role="region"]')!.getBoundingClientRect().right); expect(box.x + box.width).toBeLessThanOrEqual(edge + 1); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const chores = async (page: Page) => { await press(page, "Copy, paste and run"); await expect(page.locator(".chores .done")).toHaveCount(4); };
async function toRun(page: Page) { await page.goto("/#step=run"); await chores(page); await expect(page.getByRole("button", { name: "Hand the file back" })).toBeVisible(); }
/** The run's own file, saved the way a visitor would. */
async function save(page: Page) {
  await press(page, "Look inside: The query result");
  const saved = page.waitForEvent("download");
  await press(page, "Download it");
  const csv = readFileSync((await (await saved).path())!);
  await press(page, "Close");
  return csv;
}

for (const width of [1280, 390, 320]) test(`the whole launch at ${width}px, with every step accessible`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const outside: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  const look = async () => { await audit(page); await fits(page); };
  // Each step says who acts, and AI's part is always said to be done ahead.
  const doers = (...who: string[]) => expect(page.locator(".doers b")).toHaveText(who);
  // The answer, with no presses.
  await page.goto("/");
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  await doers("AI", "A rule");
  await expect(page.locator(".doers")).toContainText("AI wrote the queries ahead of time");
  await look();
  await press(page, "Which ad sold the most pre-orders?");
  await expect(page.getByText("This data can't answer that.")).toBeVisible();
  await expect(page.locator(".by")).toContainText("says what can't be matched");
  await press(page, "See what connects");
  await expect(page.locator(".by")).toBeHidden();
  await expect(page.locator(".link.none")).toContainText("Did the people who clicked go on to buy?");
  await doers("A rule");
  await look();
  await press(page, "See the queries");
  await expect(h2(page)).toHaveText("5 queries, one paste.");
  await expect(page.locator(".foot")).toContainText("Run the queries first.");
  await unfold(page, "See the SQL");
  await doers("AI", "A rule");
  await expect(page.locator(".doers")).toContainText("AI wrote these ahead of time");
  await look();
  await unfold(page, "See the SQL");
  // One press copies, pastes, runs and downloads. Each is shown, with who does it, and the page stays the same step.
  await chores(page);
  await expect(page.locator(".chores li")).toHaveText([/A person copies the queries.*stamped run-/, /A person pastes them/, /A person presses Run.*\d+ rows came back/, /A person downloads the result.*results\.csv/]);
  await expect(page).toHaveURL(/#step=run$/);
  await expect(h2(page)).toHaveText("Bring the file back.");
  await expect(page.getByRole("button", { name: "Hand the file back" })).toBeFocused();
  await doers("A person", "A rule", "A person", "A person", "A person", "A person");
  await look();
  const csv = await save(page);
  // Nothing is in until it's handed over.
  await expect(page.locator(".need.ok")).toHaveCount(0);
  await expect(page.locator(".foot")).toContainText("Hand the file over first.");
  // The file goes back under another name. It is known by its stamp.
  await page.locator("#file").setInputFiles({ name: "untitled (7).csv", mimeType: "text/csv", buffer: csv });
  await expect(h2(page)).toHaveText("The file passed.");
  await expect(page.locator(".passed li")).toHaveCount(7);
  await expect(page.locator(".check.pass")).toHaveCount(7);
  await unfold(page, "What each check found");
  await doers("A person", "A rule");
  await look();
  await press(page, "See the report");
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  await more(page);
  await doers("A rule", "A person", "AI");
  await expect(page.locator(".email .doers")).toContainText("AI wrote the wording ahead of time");
  await look();
  await press(page, /Cometcart's share of store clicks/);
  await expect(page.getByRole("dialog")).toContainText("970 ÷ 1,863 = 52%");
  await look();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Cometcart's share of store clicks/ })).toBeFocused();
  await page.getByLabel("The stores don't match").check();
  const draft = page.locator("#email");
  await expect(draft).toHaveValue(/What we can't tell/);
  await expect(page.locator(".verdict")).toHaveText("Every number here is in the report.");
  await draft.fill((await draft.inputValue()).replace("52%", "62%"));
  await expect(page.locator(".verdict")).toHaveText("Not in the report: 62%");
  await draft.fill("The site caused ninety-eight thousand people to buy.");
  await expect(page.locator(".verdict")).toHaveText("Not in the report: ninety-eight thousand. The report can't show why something happened. Check: caused");
  await expect(page.locator(".email")).toContainText("It can't catch a vague amount");
  await look();
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test("a hunch about device becomes a new metric, a new run and a new section, and the old file no longer counts", async ({ page }) => {
  await toRun(page);
  const old = await save(page);
  await press(page, "Hand the file back");
  await press(page, "See the report");
  await more(page);
  await unfold(page, "Is something going on with device?");
  await press(page, "Add device");
  // One press: it's run, checked, and open in the report.
  await expect(page.locator(".note")).toContainText("Added.");
  await expect(page.getByRole("heading", { name: "Most people visit on a phone. A bigger share click through on a computer." })).toBeInViewport();
  await page.goto("/#step=check&add=device");
  await page.locator("#file").setInputFiles({ name: "results.csv", mimeType: "text/csv", buffer: old });
  await expect(page.locator(".check.fail")).toContainText("This file is from a different run");
  await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
  await press(page, "Take it out: The query result");
  await press(page, "Hand the file back");
  await expect(h2(page)).toHaveText("The file passed.");
  await press(page, "See the report");
  await expect(page.getByRole("heading", { name: "Most people visit on a phone. A bigger share click through on a computer." })).toBeVisible();
  await more(page);
  await expect(page.getByLabel("The phone gap")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add device" })).toHaveCount(0);
});

for (const width of [1280, 320]) test(`visitors can break it, and it notices, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await toRun(page);
  await unfold(page, "Try to break it");
  await press(page, "Ask who bought");
  await expect(page.locator(".check.fail")).toContainText('store_preorders has no column called "buyer_id".');
  await expect(page.locator(".check.fail")).toBeInViewport();
  await audit(page); await fits(page);
  for (const [name, says] of [["Last week's file", "This file is from a different run"], ["Data that stops a day early", "preorders_by_store stops at 2026-03-28"], ["A download that stopped partway", "Part of the file is missing"]] as const) {
    await press(page, name);
    await expect(page.locator(".tried")).toContainText(name.toLowerCase());
    await expect(h2(page)).toHaveText("No report until this is fixed.");
    await expect(page.locator(".check").first()).toContainText(says);
    // What it said is on the screen, though the press was further down.
    await expect(page.locator(".check").first()).toBeInViewport({ ratio: 1 });
    await expect(page.locator(".needs + div .check.fail")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
    await audit(page); await fits(page);
  }
  // The address can't be used to get past a failed check.
  await page.evaluate(() => { location.hash = "#step=report"; });
  await expect(h2(page)).toHaveText("No report until this is fixed.");
  await press(page, "Use the right file");
  await expect(page.locator(".check.pass")).toHaveCount(7);
  // A strange day can be true, so it warns, in the check and under the headline it changes, and the report still opens.
  await press(page, "A day with two extra zeros");
  const warned = page.locator(".check.warn");
  await expect(warned).toContainText("Burrowbuy had 900 pre-orders on Mar 29. Its usual range is 3 to 21 a day.");
  await expect(page.locator(".check.fail")).toHaveCount(0);
  await audit(page); await fits(page);
  await press(page, "See the report");
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Burrowbuy gets the most pre-orders.");
  await expect(page.locator(".sheet > .checks .warn")).toContainText("Without that day, Lanternshop gets the most pre-orders, not Burrowbuy.");
  await audit(page); await fits(page);
  await press(page, "Back");
  await press(page, "Use the right file");
  await expect(warned).toHaveCount(0);
  await press(page, "See the report");
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  await expect(page.locator(".decide")).toContainText("Don't move money on this alone.");
});

for (const width of [1280, 390, 320]) test(`the partner pilot: catch the wrong file, flip the page, and only the right copy can go, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const outside: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  const look = async () => { await audit(page); await fits(page); };
  // It comes after the store report, at the end.
  await page.goto("/#step=report");
  await expect(page.locator(".end")).toContainText("Three files landed. One is wrong.");
  await press(page, "Find the wrong file");
  await expect(h2(page)).toHaveText("Three files landed. One is wrong.");
  // The rest is somebody who came straight here from a link, so the store report is still to see.
  await page.goto("about:blank");
  await page.goto("/#launch=pilot");
  await expect(h2(page)).toHaveText("Three files landed. One is wrong.");
  await expect(page.getByRole("navigation", { name: "Steps" }).getByRole("listitem")).toHaveText([/Step 1: Files$/, /Step 2: Send$/]);
  await expect(page.locator(".doers b")).toHaveText(["A person", "A rule"]);
  await expect(page.locator(".carries")).toHaveCount(0);
  await look();
  // The wrong pick is told apart from the right one, and the file can be read in full.
  await press(page, "Send this one back: Website visits");
  await expect(page.locator(".landed", { hasText: "Website visits" }).locator(".tried")).toContainText("It passes every check.");
  await press(page, "See all of it: Skyhoof's report");
  await expect(page.getByRole("dialog").locator("tbody tr")).toHaveCount(20);
  const d = page.waitForEvent("download");
  await press(page, "Download it");
  expect(readFileSync((await (await d).path())!).subarray(0, 5).toString()).toBe("%PDF-");
  await press(page, "Close");
  // The address can't be used to get past the wrong file.
  await page.evaluate(() => { location.hash = "#launch=pilot&step=report"; });
  await expect(h2(page)).toHaveText("Three files landed. One is wrong.");
  await press(page, "Send this one back: Skyhoof's report");
  await expect(page.locator(".check.fail")).toContainText("days are missing");
  await look();
  await press(page, "Get the right one from Skyhoof");
  await expect(page.locator(".landed.ok")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "See what Skyhoof gets" })).toBeFocused();
  // Once the files pass, it shows what this launch shares with the first and what changed.
  await expect(page.locator(".carries .same li")).toHaveCount(4);
  await expect(page.locator(".carries tbody tr")).toHaveText([/Goes in.*store totals.*A PDF, a CSV/, /Reads it.*Skyhoof, and us/]);
  await look();
  // Two more mistakes, in a different file and in a different way.
  await press(page, "Hide another mistake");
  await press(page, "Send this one back: Our own numbers");
  await expect(page.locator(".check.fail")).toContainText("This file is from a different run");
  await press(page, "Run the queries again");
  await press(page, "Hide another mistake");
  await press(page, "I can't tell. Check them for me");
  await expect(page.locator(".check.fail")).toContainText("the total doesn't match its own days");
  await press(page, "Get the right one from Skyhoof");
  await expect(page.getByRole("button", { name: "Hide another mistake" })).toHaveCount(0);
  await look();
  await press(page, "See what Skyhoof gets");
  // The partner's copy
  await expect(h2(page)).toHaveText("Over three weeks, people going on to a store fell from 16 to 13 to 10 per 100 who started.");
  await expect(page.locator(".sheet")).not.toContainText("65.51");
  await expect(page.locator(".sheet")).not.toContainText(/ad spend|on ads/i);
  await expect(page.locator(".secret")).toHaveCount(0);
  await expect(page.locator(".copy .panel")).toContainText("the newest players may still go");
  for (const n of await page.locator(".week-table .number").all()) await expect(n).toBeVisible();
  // Two days tie for the highest, and both are named.
  await expect(page.locator(".marks")).toHaveText("Highest: 123 on May 18 and May 21. Newest: 120 on May 24.");
  await expect(page.locator(".day.marked")).toHaveCount(3);
  // The number a finding rests on is on the screen, not off to the side.
  await unfold(page, "People from Email went to a store more often.");
  await seen(page.locator(".finding-row[open] tbody tr").first().locator("td").last());
  await look();
  await press(page, "Send this to Skyhoof");
  await expect(page.locator(".send .check.pass")).toContainText("Safe to send to Skyhoof");
  await page.getByRole("radio", { name: "How long people play" }).check();
  await expect(page.locator(".verdict")).toHaveText("Every number here is in the report.");
  await look();
  // The same page, with what stays inside in yellow. It keeps its place, and it can't be sent.
  await page.evaluate(() => scrollTo(0, 80));
  await page.getByRole("link", { name: "What we see" }).click();
  await expect(page.locator(".secret")).toHaveCount(9);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
  await expect(page.getByRole("link", { name: "What we see" })).toBeFocused();
  await expect(page.locator(".only-us")).toContainText("rose from $42.92 to $65.51.");
  const spend = page.locator(".only-us .number").last(), said = (await spend.textContent())!;
  await spend.click();
  await expect(page.getByRole("dialog")).toContainText("Stays inside.");
  await page.keyboard.press("Escape");
  await press(page, "Send this to Skyhoof");
  await expect(page.locator(".send .check.fail")).toContainText("this can't go to Skyhoof");
  await expect(page.locator("#email")).toHaveCount(0);
  await look();
  // The drilldown
  await unfold(page, "Dig in by day and channel");
  await press(page, "All days");
  await expect(page.getByRole("button", { name: "All days" })).toBeFocused();
  await press(page, "Week");
  await expect(page.locator(".drill-grid").first().locator("tbody tr")).toHaveCount(3);
  await expect(page.locator(".card.secret")).toContainText("Ad spend");
  await press(page, "Fan forum");
  await expect(page.locator(".card", { hasText: "Ad spend" })).toContainText("Can't be split by channel");
  await expect(page.locator(".card", { hasText: "Skyhoof sessions" })).toContainText("Can't be split by channel");
  await page.getByLabel("To", { exact: true }).selectOption("2026-05-06");
  await expect(page.locator(".drill-out")).toBeVisible();
  await look();
  // An inside number typed into the partner's email is caught.
  await press(page, "Switch to what Skyhoof sees");
  await press(page, "Send this to Skyhoof");
  await page.getByRole("radio", { name: "How long people play" }).check();
  await page.locator("#email").fill(`We spent ${said}.`);
  await expect(page.locator(".verdict")).toHaveText(`Not for Skyhoof: ${said} (ad spend)`);
  // Switching launches never carries a file or a report across.
  await press(page, "See the game launch");
  await expect(h2(page)).toHaveText(/^Cometcart gets/);
  await page.goto("/#step=check");
  await expect(page.locator(".check")).toHaveCount(0);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

for (const width of [1280, 390, 320]) test(`the social team and the ads team each get what they asked for, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const look = async () => { await audit(page); await fits(page); };
  await page.goto("/#step=report");
  await more(page);
  await unfold(page, "How did our own posts do?");
  await look();
  await press(page, "Add their export");
  await expect(page.getByRole("heading", { name: /^Our own posts brought \d+ people to a store$/ })).toBeInViewport();
  await look();
  // The ads team's version is a tab from the start.
  await page.getByRole("link", { name: "The ads team's version" }).click();
  await expect(h2(page)).toHaveText("Search by name costs least per person who goes to a store.");
  await expect(page.getByRole("link", { name: "The ads team's version" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(h2(page)).toHaveText(/Cometcart/);
  await page.goto("/#step=report&add=social,ads&view=ads");
  await expect(h2(page)).toHaveText("Search by name costs least per person who goes to a store.");
  await seen(page.locator(".drill-grid tbody tr").first().locator("td").first());
  await press(page, "Ad");
  await expect(page.locator(".few")).toContainText("Too few to read");
  await look();
  await page.reload();
  await expect(page.getByRole("link", { name: "The ads team's version" })).toHaveAttribute("aria-current", "page");
  // A version nobody asked for can't be opened from the address.
  await page.goto("/#step=report&view=ads");
  await expect(h2(page)).toHaveText(/Cometcart/);
});

test("the build brief downloads, and a printed report opens every table and leaves the controls out", async ({ page }) => {
  await page.goto("/#step=report");
  await more(page);
  const d = page.waitForEvent("download");
  await press(page, "Download the build brief");
  expect((await d).suggestedFilename()).toBe("game-build-brief.md");
  expect(readFileSync((await (await d).path())!, "utf8")).toContain("## Still done by hand");
  await page.goto("/#launch=pilot&step=report");
  await expect(page.locator(".copy")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => { dispatchEvent(new Event("beforeprint")); });
  await expect(page.locator(".sheet table")).toHaveCount(2);
  for (const t of await page.locator(".sheet table").all()) await expect(t).toBeVisible();
  await expect(page.locator(".send")).toBeHidden();
  await expect(page.locator("header.top")).toBeHidden();
  await page.evaluate(() => { dispatchEvent(new Event("afterprint")); });
  await expect(page.locator(".sheet details[open]")).toHaveCount(0);
});

test("the SQL tool runs what is typed, and shows the database's own error", async ({ page }) => {
  await page.goto("/#step=run");
  await unfold(page, "Use the SQL tool yourself");
  await press(page, "Run");
  await expect(page.getByRole("alert")).toHaveText("Paste the queries first.");
  await page.getByLabel("SQL tool").fill("SELECT buyer FROM store_preorders");
  await press(page, "Run");
  await expect(page.getByRole("alert")).toContainText("no such column: buyer");
  await page.getByLabel("SQL tool").fill("SELECT COUNT(*) AS n FROM email_sends");
  await press(page, "Run");
  await expect(page.locator(".desk-out td")).toHaveText("5750");
  await expect(page.locator(".chores")).toHaveCount(0);
  await press(page, "Hand this one back");
  await expect(page.locator(".check.fail")).toContainText("This isn't one of ours");
});

test("a shared report link works and says how it got there; Back, reload and old links work", async ({ page }) => {
  await page.goto("/#step=report&add=device");
  await expect(page.locator(".note")).toContainText("run and checked for you");
  await expect(h2(page)).toHaveText(/Cometcart/);
  await page.reload();
  await expect(h2(page)).toHaveText(/Cometcart/);
  await page.goto("/#launch=movie&step=report");
  await expect(h2(page)).toHaveText(/Cometcart/);
  await expect(page.locator(".start")).toBeVisible();
  // Steps the pilot no longer has open its first one.
  await page.goto("/#launch=pilot&step=connect");
  await expect(h2(page)).toHaveText("Three files landed. One is wrong.");
  await page.goto("/#q=which%20channels%20bring%20players&meaning=retention_d90");
  await expect(page.locator(".start")).toBeVisible();
  await press(page, "See what connects");
  await press(page, "See the queries");
  await page.goBack();
  await expect(h2(page)).toHaveText(/never meet/);
  await page.goBack();
  await expect(page.locator(".start")).toBeVisible();
});

test("Back and reload work at every step, and so does a link to each one", async ({ page }) => {
  const stops: [string, RegExp][] = [["", /^Cometcart gets/], ["#step=sources", /^Social ads brought the most clicks/], ["#step=ask", /^Cometcart gets/], ["#step=connect", /never meet/], ["#step=copy", /one paste/], ["#step=run", /one paste/], ["#step=check", /one paste/], ["#step=report", /^Cometcart gets/], ["#launch=pilot", /^Three files landed/]];
  for (const [hash, says] of stops) {
    await page.goto(`/${hash}`);
    await expect(h2(page)).toHaveText(says);
    await page.reload();
    await expect(h2(page)).toHaveText(says);
    expect(new URL(page.url()).hash).toBe(hash);
  }
  // The report ran the queries, so going back to the run finds its file handed over.
  for (const [hash, says] of stops.slice(0, -1).reverse()) { await page.goBack(); await expect(h2(page)).toHaveText(/copy|run|check/.test(hash) ? "The file passed." : says); }
  // A link to what the partner gets opens it, but not once a wrong file has landed in this visit.
  await page.goto("about:blank");
  await page.goto("/#launch=pilot&step=report");
  await expect(h2(page)).toHaveText(/^Over three weeks/);
  await page.reload();
  await expect(h2(page)).toHaveText(/^Over three weeks/);
  // The bar's own Back goes up to the answer from both launches.
  for (const [hash, presses] of [["#step=connect", 1], ["#step=run", 2], ["#launch=pilot", 1], ["#step=sources", 1]] as const) {
    await page.goto(`/${hash}`);
    for (let i = 0; i < presses; i++) await press(page, "Back");
    await expect(page.locator(".start")).toBeVisible();
    await expect(page.locator("#back")).toBeHidden();
  }
});

test("if copying is blocked, there is still a way on", async ({ page }) => {
  await page.goto("/#step=copy");
  await unfold(page, "See the SQL");
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("no"); } } }); });
  await press(page, "Copy the queries");
  await expect(page.locator(".hint", { hasText: "didn't allow copying" })).toBeVisible();
  await chores(page);
});

test("works from the keyboard", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari's Tab key skips links by default");
  await page.goto("/");
  await expect(page.locator(".start")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to content")).toBeFocused();
  await page.keyboard.press("Enter");
  // Four numbers, the refusal, the case study, then the one button that moves on.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await expect(page.locator(".start .number").last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Which ad sold the most pre-orders?" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(".by a")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "See what connects" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".stage")).toBeFocused();
  await expect(page.getByRole("status").first()).toHaveText("Step 2 of 4: Connect");
  // The run is one page, and the keyboard is always on the next thing to press.
  await page.locator("#next").press("Enter");
  await page.getByRole("button", { name: "Copy, paste and run" }).press("Enter");
  await expect(page.getByRole("button", { name: "Hand the file back" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "See the report" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").first()).toHaveText("Step 4 of 4: Report");
});

for (const width of [1280, 390, 320]) test(`the same question counted three ways moves the winner, and the bars match the numbers, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=report");
  await unfold(page, "Social ads brought the most clicks, but the fewest people per click.");
  const box = page.locator(".compare"), names = box.locator("li .bar-name");
  await expect(box.locator(".way-says")).toHaveText("Social ads got the most.");
  await expect(names).toHaveText(["Social ads", "Search ads", "Creator videos", "Our own posts", "Email"]);
  for (const [name, says, last] of [["Clicks on our links", "Social ads got the most.", "Email"], ["People who went to a store", "Creator videos and Social ads are too close to call.", "Our own posts"], ["Out of 100 clicks", "Email did best. Social ads came last.", "Social ads"]] as const) {
    await press(page, name);
    await expect(page.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    await expect(box.locator(".way-says")).toHaveText(says);
    await expect(names.last()).toHaveText(last);
    // The name to follow keeps its color, wherever it lands.
    await expect(box.locator("li.follow-me .bar-name")).toHaveText("Social ads");
    await page.waitForTimeout(350); // the bars' own movement
    // Drawn length over printed number is the same for every bar, within rounding. The luck line crosses its bar's end.
    const drawn = await box.locator("li").evaluateAll((rows) => rows.map((r) => { const b = r.querySelector(".bar")!.getBoundingClientRect(), l = r.querySelector(".luck")!.getBoundingClientRect(), t = r.querySelector(".track")!.getBoundingClientRect(); return { px: b.width, n: Number(r.querySelector(".number")!.textContent!.replace(",", "")), spans: l.left < b.right && l.right > b.right, inside: l.right <= t.right + 1 }; }));
    for (const d of drawn) { expect(Math.abs(d.px / drawn[0]!.px - d.n / drawn[0]!.n)).toBeLessThan(0.035); expect(d.spans && d.inside).toBe(true); }
    await audit(page); await fits(page);
  }
  await press(page, /People from Email who go to a store/);
  await expect(page.getByRole("dialog")).toContainText("201 ÷ 491 × 100 = 41");
  await expect(page.getByRole("dialog")).toContainText("Luck alone could put it anywhere from 37 to 45, 19 times out of 20.");
  await audit(page);
});

for (const width of [1280, 320]) test(`a file can be looked at, taken out and put back, and every step can be reached again, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const step = (name: string) => page.getByRole("navigation", { name: "Steps" }).getByRole("link", { name });
  await toRun(page);
  await press(page, "Hand the file back");
  // The keyboard lands on what comes next.
  await expect(page.getByRole("button", { name: "See the report" })).toBeFocused();
  await press(page, "Look inside: The query result");
  await expect(page.getByRole("dialog")).toContainText("rows. Here are the first few.");
  await audit(page); await fits(page);
  await press(page, "Close");
  await press(page, "Take it out: The query result");
  await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
  await press(page, "Hand the file back");
  await audit(page); await fits(page);
  await press(page, "See the report");
  // Back a step, further back, and forward again with nothing lost.
  await press(page, "Back");
  await expect(page.locator(".need.ok")).toHaveCount(1);
  await step("Connect").click();
  await step("Report").click();
  await expect(h2(page)).toHaveText(/Cometcart/);
  // With the file out, the report can't be opened from the steps.
  await step("Run").click();
  await press(page, "Take it out: The query result");
  await expect(step("Report")).toHaveCount(0);
  // The pilot has a way back too, and the files are still right.
  await page.goto("/#launch=pilot&step=report");
  await press(page, "Back");
  await expect(page.locator(".landed.ok")).toHaveCount(3);
});

test("the demo ends, and points somewhere else", async ({ page }) => {
  await page.goto("/#step=report");
  const end = page.locator(".end");
  await expect(end).toContainText("That's the whole run.");
  const apps = async () => {
    await expect(end.getByRole("link", { name: "What does our best ad say?" })).toHaveAttribute("href", "https://jesseliebman.github.io/productfoundry-ai/");
    await expect(end.getByRole("link", { name: "What does your team do?" })).toHaveAttribute("href", "https://jesseliebman.github.io/capability-atlas/");
  };
  await apps();
  await press(page, "Find the wrong file");
  await press(page, "I can't tell. Check them for me");
  await press(page, "Get the right one from Skyhoof");
  await press(page, "See what Skyhoof gets");
  await expect(end).toContainText("That's the whole demo.");
  await apps();
  await expect(end.getByRole("button")).toHaveCount(0);
  // The two apps and "Which players stay?". The case study is in the bottom bar.
  await expect(end.getByRole("link")).toHaveCount(3);
  await expect(page.locator("#built")).toHaveAttribute("href", "https://jesseliebman.github.io/jesse-liebman-portfolio/case-studies/queryforge/");
  await expect(page.getByRole("button", { name: /PDF/ })).toHaveCount(0);
});

for (const width of [345, 320]) test(`on a phone the weekly table shows every number whole, and a wrong pick answers beside the card, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 740 });
  await page.goto("/#launch=pilot");
  // The last digit of a total can't be off the side of its card.
  await expect(page.getByRole("region", { name: "The end of skyhoof-daily-report.pdf" }).locator("tr").last()).toContainText("6924");
  for (const t of await page.locator(".page .table-wrap").all()) expect(await t.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  for (const name of ["Website visits", "Our own numbers"]) {
    await press(page, `Send this one back: ${name}`);
    const card = page.locator(".landed", { hasText: name });
    await expect(page.locator(".tried")).toHaveCount(1);
    await expect(card.locator(".tried")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: `Send this one back: ${name}` })).toBeFocused();
    await audit(page); await fits(page);
  }
  await press(page, "I can't tell. Check them for me");
  await press(page, "Get the right one from Skyhoof");
  await press(page, "See what Skyhoof gets");
  for (const [copy, columns] of [["What Skyhoof sees", 7], ["What we see", 9]] as const) {
    await page.getByRole("link", { name: copy }).click();
    await expect(page.getByRole("link", { name: copy })).toHaveAttribute("aria-current", "page");
    const box = page.locator(".week-table .table-wrap");
    // Still a table to a screen reader, with nothing off to the side.
    await expect(box.getByRole("columnheader")).toHaveCount(columns);
    await expect(box.getByRole("row")).toHaveCount(4);
    expect(await box.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    const cost = box.getByRole("button", { name: /Skyhoof's cost: \$/ }).last();
    await expect(cost).toBeVisible();
    for (const n of await box.locator(".number").all()) { await seen(n); expect(await n.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true); }
    for (const h of await box.locator("th").all()) expect(await h.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), (await h.textContent())!).toBe(true);
    await audit(page); await fits(page);
  }
});

for (const [width, height] of [[1440, 900], [390, 800], [345, 740], [320, 740]] as const) test(`the first screen: the answer with no presses, the refusal with one, and nothing else to choose, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.goto("/");
  await expect(h2(page)).toBeInViewport({ ratio: 1 });
  // Both stores are in both pictures, in the opposite order, and each keeps its color.
  const pictures = page.locator(".start .panel");
  await expect(pictures).toHaveCount(2);
  await expect(pictures.nth(0).locator("li")).toHaveText([/Cometcart.*52%/, /Lanternshop.*30%/]);
  await expect(pictures.nth(1).locator("li")).toHaveText([/Lanternshop.*49%/, /Cometcart.*34%/]);
  for (const n of await page.locator(".start .number").all()) await expect(n).toBeInViewport({ ratio: 1 });
  const color = (i: number, name: string) => pictures.nth(i).locator("li", { hasText: name }).locator(".bar").evaluate((b) => getComputedStyle(b).backgroundColor);
  expect(await color(0, "Cometcart")).toBe(await color(1, "Cometcart"));
  expect(await color(0, "Lanternshop")).toBe(await color(1, "Lanternshop"));
  expect(await color(0, "Cometcart")).not.toBe(await color(0, "Lanternshop"));
  await press(page, /Lanternshop's share of pre-orders/);
  await expect(page.getByRole("dialog")).toContainText("= 49%");
  await press(page, "Close");
  await press(page, "Which ad sold the most pre-orders?");
  await expect(page.locator(".refusal")).toContainText("This data can't answer that.");
  await expect(page.locator(".refusal")).toContainText("No ad, link or campaign comes with it.");
  await audit(page); await fits(page);
  // One idea: four numbers and the refusal are all there is to press.
  await expect(page.locator(".stage").locator("button, a, summary, input")).toHaveCount(5);
  // The source question kept its address. The one with the most clicks is last, in view.
  await page.goto("/#step=sources");
  await expect(h2(page)).toHaveText("Social ads brought the most clicks, but the fewest people per click.");
  await expect(page.locator(".way-says")).toHaveText("Email did best. Social ads came last.");
  await expect(page.locator(".way li").last()).toContainText("Social ads");
  await expect(page.locator(".way li").last()).toBeInViewport({ ratio: 1 });
  await audit(page); await fits(page);
  await press(page, "Clicks on our links");
  await expect(page.locator(".way li").first()).toContainText("Social ads");
});

test("the frame stays put: Back and Next keep their place, and the steps stay in view on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 });
  await page.goto("/#step=connect");
  const place = async (id: string) => { const b = (await page.locator(id).boundingBox())!; return [b.x, b.y, b.width, b.height].map(Math.round); };
  // A page whose height isn't a whole number can round the bar by one pixel.
  const same = (a: number[], b: number[]) => a.forEach((n, i) => expect(Math.abs(n - b[i]!)).toBeLessThanOrEqual(1));
  await expect(page.locator("#next")).toBeVisible();
  const back = await place("#back"), next = await place("#next");
  await toRun(page);
  for (const name of ["Hand the file back", "See the report"]) {
    await press(page, name);
    if (name === "See the report") break;
    same(await place("#back"), back);
    same(await place("#next"), next);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 2));
    await expect(page.locator(".path [aria-current]")).toBeInViewport();
    same(await place("#next"), next);
  }
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
});

test("the report is under 2,200px on a phone until something is opened, and the rest is behind one line", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 });
  await page.goto("/#step=report");
  await expect(page.locator(".cannot")).toContainText("What this report can't tell you");
  // Opened from a link, it also carries the note on how it got here, so this is the tallest it gets.
  await expect(page.locator(".note")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(2200);
  for (const s of [".email", ".asks"]) await expect(page.locator(s).first()).toBeHidden();
  await more(page);
  await expect(page.locator(".email")).toBeVisible();
  await expect(page.getByText("If people ask for more")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download the build brief" })).toBeVisible();
  await audit(page); await fits(page);
});

test("the answer on the first screen is never a visitor's broken file, and starting over clears it", async ({ page }) => {
  await toRun(page);
  await unfold(page, "Try to break it");
  await press(page, "A day with two extra zeros");
  await expect(page.locator(".check.warn")).toContainText("900 pre-orders");
  await page.evaluate(() => { location.hash = ""; });
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  // Their run is still there until they start again.
  await page.goBack();
  await expect(page.locator(".check.warn")).toContainText("900 pre-orders");
  // A report opened from a link offers a new run, with nothing handed over.
  await page.goto("about:blank");
  await page.goto("/#step=report");
  await press(page, "See how it was built");
  await expect(h2(page)).toHaveText(/never meet/);
  await press(page, "See the queries");
  await expect(h2(page)).toHaveText("5 queries, one paste.");
  await expect(page.locator(".check")).toHaveCount(0);
  await expect(page.locator(".need.ok")).toHaveCount(0);
});

for (const width of [1440, 390, 345, 320]) test(`which players stay: the winner changes, every number opens, and a typed question is answered or refused, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 740 });
  const outside: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  const look = async () => { await audit(page); await fits(page); };
  await page.goto("/#step=report");
  await page.locator(".end").getByRole("link", { name: "Which players stay?" }).click();
  await expect(h2(page)).toHaveText("TV Show players keep playing. Social Ads players keep paying.");
  await expect(page.locator(".stay")).toContainText("another of Moosetail's games");
  const pictures = page.locator(".stay .panel");
  await expect(pictures.nth(0).locator("li")).toHaveText([/TV Show.*60%/, /Social Ads.*34%/]);
  await expect(pictures.nth(1).locator("li")).toHaveText([/Social Ads.*50%/, /TV Show.*32%/]);
  const color = (i: number, name: string) => pictures.nth(i).locator("li", { hasText: name }).locator(".bar").evaluate((b) => getComputedStyle(b).backgroundColor);
  expect(await color(0, "TV Show")).toBe(await color(1, "TV Show"));
  expect(await color(0, "TV Show")).not.toBe(await color(0, "Social Ads"));
  await look();
  await pictures.nth(0).getByRole("button", { name: /^TV Show.*60%/ }).click();
  await expect(page.getByRole("dialog")).toContainText("689 ÷ 1,143 = 60%");
  await look();
  await press(page, "Close");
  await press(page, "Take out the prepaid passes");
  await expect(pictures.nth(2).locator("li")).toHaveText([/TV Show.*18%/, /Social Ads.*10%/]);
  await expect(page.locator(".cannot")).toContainText("What this can't tell you");
  await look();
  // A word with more than one meaning is asked about, not guessed. Each answer has its own address.
  const box = page.getByLabel("Type a question about these players");
  await box.fill("Which channel's players stay?");
  await box.press("Enter");
  await expect(h2(page)).toHaveText("What counts as staying?");
  await look();
  await press(page, "Still paying after 90 days. Counts money, not play.");
  await expect(h2(page)).toHaveText("Social Ads keeps far more paying.");
  await expect(page.locator(".way li").last()).toHaveText("PodcastToo few");
  await expect(page.locator(".doers")).toHaveText("A rule read your question and worked out every number");
  await look();
  await page.reload();
  await expect(h2(page)).toHaveText("Social Ads keeps far more paying.");
  await page.goBack();
  await expect(h2(page)).toHaveText("What counts as staying?");
  for (const [q, says] of [["What was our profit by channel?", "This data can't answer that."], ["Why did November sign-ups from ads jump?", "This data can't show why."], ["Paid at day 90 by player type", "I didn't run it. It would mislead."], ["What is day 90 retention for December?", "Too early to tell."], ["x".repeat(200), "This data can't answer that."]]) {
    await box.fill(q!);
    await press(page, "Get an answer");
    await expect(h2(page)).toHaveText(says!);
    await look();
  }
  await box.fill("What was our profit by channel?");
  await press(page, "Get an answer");
  await page.locator(".instead button").first().click();
  await expect(h2(page)).toHaveText("TV Show keeps far more players.");
  // Back in the bar goes to the question's own screen, then to the first one.
  await press(page, "Back");
  await expect(h2(page)).toHaveText("TV Show players keep playing. Social Ads players keep paying.");
  await press(page, "Back");
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

for (const width of [1280, 320]) test(`the report's end leads to who stays, and Back returns, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=report");
  await page.locator(".end").getByRole("link", { name: "Which players stay?" }).click();
  await expect(page).toHaveURL(/#step=stay$/);
  await expect(h2(page)).toHaveText("TV Show players keep playing. Social Ads players keep paying.");
  await page.goBack();
  await expect(page.locator(".cannot")).toContainText("What this report can't tell you");
  await expect(page.locator("a[href*='second-version']")).toHaveCount(0);
});

test("four steps, short enough for a phone, each named, and every press shows what it changed", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 });
  await page.goto("/");
  await expect(page.locator(".start")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const names = page.getByRole("navigation", { name: "Steps" }).locator(".name");
  await expect(names).toHaveText(["Answer", "Connect", "Run", "Report"]);
  for (const n of await names.all()) await expect(n).toBeInViewport({ ratio: 1 });
  // The report has its own limit. Two phone screens is 1,480 pixels, and the frame's words count too.
  const short = async (height: number) => { const [w, h] = await page.evaluate(() => [document.body.innerText.split(/\s+/).filter(Boolean).length, document.documentElement.scrollHeight]); expect(w).toBeLessThanOrEqual(170); expect(h).toBeLessThanOrEqual(height); };
  await short(1150);
  await press(page, "See what connects");
  await expect(h2(page)).toHaveText(/never meet/);
  await short(1300);
  await press(page, "See the queries");
  await expect(h2(page)).toHaveText("5 queries, one paste.");
  await short(1150);
  /** On the screen, and not behind the bar at the bottom. */
  const clear = async (what: Locator) => { const b = (await what.boundingBox())!, bar = (await page.locator(".foot").boundingBox())!; expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(bar.y); };
  await clear(page.getByRole("button", { name: "Copy, paste and run" }));
  await chores(page);
  await clear(page.getByRole("button", { name: "Hand the file back" }));
  await clear(h2(page));
  await short(1200);
  await press(page, "Hand the file back");
  await clear(h2(page));
  await clear(page.locator(".passed"));
  await short(1200);
});

test("a bad file with no run behind it still leaves a way on", async ({ page }) => {
  await page.goto("/#step=run");
  await unfold(page, "Try to break it");
  await press(page, "Last week's file");
  await expect(h2(page)).toHaveText("No report until this is fixed.");
  await press(page, "Copy, paste and run");
  await expect(page.locator(".chores .done")).toHaveCount(4);
  await press(page, "Hand the file back");
  await expect(h2(page)).toHaveText("The file passed.");
});
