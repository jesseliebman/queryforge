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
/** One press copies, pastes, runs, downloads and hands the file back. */
const passed = (page: Page) => expect(h2(page)).toHaveText("The file passed.");
const runIt = async (page: Page) => { await press(page, "Copy, paste and run"); await passed(page); };
async function toRun(page: Page) { await page.goto("/#step=run"); await runIt(page); }
const found = (page: Page) => unfold(page, "What each check found");
/** The run's own file, saved the way a visitor would. */
async function save(page: Page) {
  await found(page);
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
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await expect(page.locator(".made-up")).toHaveText("Made-up company and data. No live AI.");
  await look();
  await expect(page.locator(".by")).toContainText("says what can't be matched");
  await press(page, "See what connects");
  await expect(page.locator(".by")).toBeHidden();
  await expect(page.locator(".kinds li")).toHaveText(["Joins exactlyWebsite activity, credited actions, ad and link clicks", "Only lines up in totalPre-orders, email", "Can't be connectedWhich ad sold the most pre-orders?"]);
  await look();
  await unfold(page, "How each pair connects");
  await expect(page.locator(".link.none")).toContainText("No ad, link or campaign comes with it.");
  await expect(page.locator(".link.none")).toContainText("Did the people who clicked go on to buy?");
  await doers("A rule");
  await look();
  await press(page, "See the queries");
  await expect(h2(page)).toHaveText("5 queries, one paste.");
  await expect(page.locator(".foot")).toContainText("Run the queries first.");
  await unfold(page, "Do it by hand");
  await expect(page.getByRole("region", { name: "The SQL" })).toContainText("SELECT");
  await doers("AI", "A rule");
  await expect(page.locator(".doers")).toContainText("AI wrote these ahead of time");
  await look();
  // One press does what a person does by hand. Each part is shown, with who does it and why, and the page stays the same step.
  await press(page, "Copy, paste and run");
  await expect(page.locator(".doers")).toHaveText("A person does it, because QueryForge can't log in to the database");
  await expect(page.locator(".chores li")).toHaveCount(5);
  await expect(page.locator(".chores")).toContainText(/Copy 5 queries.*Paste them into the SQL tool.*Press Run.*Download 191 rows.*Hand the file back/);
  await passed(page);
  await expect(page).toHaveURL(/#step=run$/);
  await expect(page.getByRole("button", { name: "See the report" })).toBeFocused();
  const csv = await save(page);
  // With the file out there is no report, until it's handed over.
  await press(page, "Take it out: The query result");
  await expect(h2(page)).toHaveText("Bring the file back.");
  await expect(page.locator(".need.ok")).toHaveCount(0);
  await expect(page.locator(".foot")).toContainText("Hand the file over first.");
  await expect(page.getByRole("button", { name: "Hand the file back" })).toBeVisible();
  await look();
  // The file goes back under another name. It is known by its stamp.
  await page.locator("#file").setInputFiles({ name: "untitled (7).csv", mimeType: "text/csv", buffer: csv });
  await expect(h2(page)).toHaveText("The file passed.");
  await expect(page.locator(".passed li")).toHaveCount(8);
  await expect(page.locator(".check.pass")).toHaveCount(8);
  // What the checks can't catch is said without opening anything.
  await expect(page.locator(".limit")).toBeVisible();
  await expect(page.locator(".limit")).toHaveText("A store that counts wrong every day can still pass, and change the winner.");
  await found(page);
  await doers("A rule");
  await look();
  await press(page, "See the report");
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await expect(page.locator(".says")).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  await more(page);
  await unfold(page, "Draft the email");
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
  await press(page, "Use the right file");
  await passed(page);
  await press(page, "See the report");
  await expect(page.getByRole("heading", { name: "Most people visit on a phone. A bigger share click through on a computer." })).toBeVisible();
  // The line is already open, because the answer to what was asked is in it.
  await unfold(page, "Draft the email");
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
    await expect(page.locator(".out .check.fail")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
    await audit(page); await fits(page);
  }
  // The address can't be used to get past a failed check.
  await page.evaluate(() => { location.hash = "#step=report"; });
  await expect(h2(page)).toHaveText("No report until this is fixed.");
  await press(page, "Use the right file");
  await expect(page.locator(".check.pass")).toHaveCount(8);
  // A strange day can be true, so it warns, in the check and under the headline it changes, and the report still opens.
  await press(page, "A day with two extra zeros");
  const warned = page.locator(".check.warn");
  await expect(warned).toContainText("Burrowbuy had 900 pre-orders on Mar 29. Its usual range is 3 to 21 a day.");
  await expect(page.locator(".check.fail")).toHaveCount(0);
  await audit(page); await fits(page);
  await press(page, "See the report");
  // With a number to check there is no short headline, and what to do first is in the open.
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. We can't say yet who gets the most pre-orders.");
  await expect(page.locator(".says")).toHaveCount(0);
  await expect(page.locator(".decide")).toHaveText("Don't move money on this. First ask Burrowbuy if its numbers are right.");
  await expect(page.locator(".sheet > .checks .warn")).toContainText("Without that day, Lanternshop gets the most pre-orders, not Burrowbuy.");
  await audit(page); await fits(page);
  await press(page, "Back");
  await press(page, "Use the right file");
  await expect(warned).toHaveCount(0);
  await press(page, "See the report");
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await expect(page.locator(".says")).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
  await expect(page.locator(".decide")).toContainText("Don't move money on this alone.");
});

for (const width of [1280, 390, 320]) test(`the partner pilot: catch the wrong file, flip the page, and only the right copy can go, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const outside: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  const look = async () => { await audit(page); await fits(page); };
  // It comes after the store report and the ads team's version, at the end.
  await page.goto("/#step=report");
  await press(page, "The ads team's version");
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
  await expect(page.locator(".verdict")).toHaveText(`Not for Skyhoof: ${said} (ad spend), we spent (ad spend)`);
  // And it can't be copied until it's taken out.
  await press(page, "Copy the email");
  await expect(page.locator(".email")).toContainText("Not copied. Take out what isn't for Skyhoof first.");
  await audit(page); await fits(page);
  // Nor can talk of it without a number.
  await page.locator("#email").fill("Our ad budget went up.");
  await expect(page.locator(".verdict")).toHaveText("Not for Skyhoof: ad budget (ad spend)");
  await press(page, "Copy the email");
  await expect(page.locator(".email")).toContainText("Not copied. Take out what isn't for Skyhoof first.");
  await page.locator("#email").fill("Hi all.");
  await expect(page.locator(".email")).not.toContainText("Not copied.");
  // Switching launches never carries a file or a report across.
  await press(page, "See the game launch");
  await expect(h2(page)).toHaveText("Two stores, two winners.");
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
  // The ads team's version is the next step, and has a way back at the top.
  await press(page, "The ads team's version");
  await expect(h2(page)).toHaveText("Search by name costs least.");
  await expect(page.locator(".says")).toHaveText("For each person who goes to a store.");
  await expect(page.getByRole("link", { name: "The ads team's version" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await page.goto("/#step=report&add=social,ads&view=ads");
  await expect(h2(page)).toHaveText("Search by name costs least.");
  await expect(page.locator(".says")).toHaveText("For each person who goes to a store.");
  await seen(page.locator(".drill-grid tbody tr").first().locator("td").first());
  await unfold(page, "Filter it");
  await press(page, "Ad");
  await expect(page.locator(".few")).toContainText("Too few to read");
  await look();
  await page.reload();
  await expect(page.getByRole("link", { name: "The ads team's version" })).toHaveAttribute("aria-current", "page");
  // A version nobody asked for can't be opened from the address.
  await page.goto("/#step=report&view=ads");
  await expect(h2(page)).toHaveText("Two stores, two winners.");
});

test("the build brief downloads, and a printed report opens every table and leaves the controls out", async ({ page }) => {
  await page.goto("/#step=report");
  await more(page);
  const d = page.waitForEvent("download");
  await unfold(page, "Could this run by itself?");
  await press(page, "Download the build brief");
  expect((await d).suggestedFilename()).toBe("game-build-brief.md");
  expect(readFileSync((await (await d).path())!, "utf8")).toContain("## Still done by hand");
  // On paper the store report carries its other findings, and none of what to do with it next.
  await page.emulateMedia({ media: "print" });
  await page.evaluate(() => { dispatchEvent(new Event("beforeprint")); });
  await expect(page.locator(".findings .way")).toBeVisible();
  await expect(page.locator(".findings table").first()).toBeVisible();
  await expect(page.locator(".email")).toBeHidden();
  await page.evaluate(() => { dispatchEvent(new Event("afterprint")); });
  await page.emulateMedia({ media: "screen" });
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
  await unfold(page, "Do it by hand");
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
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await page.reload();
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await page.goto("/#launch=movie&step=report");
  await expect(h2(page)).toHaveText("Two stores, two winners.");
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
  const stops: [string, RegExp][] = [["", /^Two stores, two winners/], ["#step=sources", /^Social ads brought the most clicks/], ["#step=ask", /^Two stores, two winners/], ["#step=connect", /never meet/], ["#step=copy", /one paste/], ["#step=run", /one paste/], ["#step=check", /one paste/], ["#step=report", /^Two stores, two winners/], ["#launch=pilot", /^Three files landed/]];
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
  await unfold(page, "Do it by hand");
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("no"); } } }); });
  await press(page, "Copy the queries");
  await expect(page.locator(".hint", { hasText: "didn't allow copying" })).toBeVisible();
  await runIt(page);
});

test("works from the keyboard", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari's Tab key skips links by default");
  await page.goto("/");
  await expect(page.locator(".start")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to content")).toBeFocused();
  await page.keyboard.press("Enter");
  // Four numbers, the case study, then the one button that moves on.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  await expect(page.locator(".start .number").last()).toBeFocused();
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
  await expect(page.getByRole("button", { name: "See the report" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status").first()).toHaveText("Step 4 of 4: Report");
});

for (const width of [1280, 390, 320]) test(`the same question counted three ways moves the winner, and the bars match the numbers, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=report");
  await more(page);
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
  // The keyboard lands on what comes next.
  await expect(page.getByRole("button", { name: "See the report" })).toBeFocused();
  await found(page);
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
  await passed(page);
  await step("Connect").click();
  await step("Report").click();
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  // With the file out, the report can't be opened from the steps.
  await step("Run").click();
  await found(page);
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
  // The report has one way on, and the version it leads to is where the demo ends.
  await expect(end).toHaveCount(0);
  await press(page, "The ads team's version");
  await expect(end).toContainText("Three files landed. One is wrong.");
  const apps = async () => {
    await expect(end.getByRole("link", { name: "ProductFoundry" })).toHaveAttribute("href", "https://jesseliebman.github.io/productfoundry-ai/");
    await expect(end.getByRole("link", { name: "Capability Atlas" })).toHaveAttribute("href", "https://jesseliebman.github.io/capability-atlas/");
  };
  await apps();
  await press(page, "Find the wrong file");
  await press(page, "I can't tell. Check them for me");
  await press(page, "Get the right one from Skyhoof");
  await press(page, "See what Skyhoof gets");
  await apps();
  await expect(end.getByRole("button")).toHaveCount(0);
  // The two apps, and nothing else. The case study is in the bottom bar.
  await expect(end.getByRole("link")).toHaveCount(2);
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

for (const [width, height] of [[1440, 900], [390, 800], [345, 740], [320, 740]] as const) test(`the first screen: the answer with no presses, and nothing else to choose, at ${width}px`, async ({ page }) => {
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
  await audit(page); await fits(page);
  // One idea: the four numbers are all there is to press.
  await expect(page.locator(".stage").locator("button, a, summary, input")).toHaveCount(4);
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
  same(await place("#back"), back);
  same(await place("#next"), next);
  await unfold(page, "Try to break it");
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight / 2));
  await expect(page.locator(".path [aria-current]")).toBeInViewport();
  same(await place("#next"), next);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
});

test("the report is under 1,150px on a phone until something is opened, and the rest is behind one line", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 });
  await page.goto("/#step=report");
  await expect(page.locator(".cannot")).toContainText("What this report can't tell you");
  // Opened from a link, it also carries the note on how it got here, so this is the tallest it gets.
  await expect(page.locator(".note")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1150);
  for (const s of [".email", ".asks", ".findings"]) await expect(page.locator(s).first()).toBeHidden();
  await more(page);
  await unfold(page, "Draft the email");
  await expect(page.locator(".email")).toBeVisible();
  await unfold(page, "Could this run by itself?");
  await expect(page.getByText("If people ask for more")).toBeVisible();
  await expect(page.getByRole("button", { name: "Download the build brief" })).toBeVisible();
  await audit(page); await fits(page);
});

test("a word where a number goes stops the file, and so does a number changed after the download", async ({ page }) => {
  await toRun(page);
  const csv = (await save(page)).toString("utf8");
  const hand = (text: string) => page.locator("#file").setInputFiles({ name: "results.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  const orders = /^(run-\w+,preorders_by_store,\d+,[\d-]+,Cometcart,)(\d+),/gm;
  await hand(csv.replace(/^(run-\w+,preorders_by_store,\d+,[\d-]+,Burrowbuy,)\d+,/m, "$1abc,"));
  await expect(page.locator(".check.fail")).toHaveCount(1);
  await expect(page.locator(".check.fail")).toContainText('units says "abc"');
  await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
  await audit(page); await fits(page);
  await hand(csv.replace(orders, (_, a: string, n: string) => `${a}${Number(n) * 4},`));
  await expect(page.locator(".check.fail")).toHaveCount(1);
  await expect(page.locator(".check.fail")).toContainText("A number changed after the download");
  await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
  await audit(page); await fits(page);
});

test("the answer on the first screen is never a visitor's broken file, and starting over clears it", async ({ page }) => {
  await toRun(page);
  await unfold(page, "Try to break it");
  await press(page, "A day with two extra zeros");
  await expect(page.locator(".check.warn")).toContainText("900 pre-orders");
  await page.evaluate(() => { location.hash = ""; });
  await expect(h2(page)).toHaveText("Two stores, two winners.");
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
  await more(page);
  await page.getByRole("link", { name: "Which players stay?" }).click();
  await expect(h2(page)).toHaveText("Which players stay?");
  // Each answer is a sentence on a line of its own, on a phone too.
  const winners = page.locator(".winners");
  await expect(winners).toHaveText("TV Show players keep playing. Social Ads players keep paying.");
  for (const width of [320, 345, 390]) {
    await page.setViewportSize({ width, height: 740 });
    expect(await winners.evaluate((e) => e.clientHeight / parseFloat(getComputedStyle(e).lineHeight)), `${width}`).toBeCloseTo(2, 0);
  }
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
  for (const [q, says] of [["What was our profit by channel?", "This data can't answer that."], ["Why did sign-ups jump?", "This data can't show why."], ["Paid at day 90 by player type", "I didn't run it. It would mislead."], ["What is day 90 retention for December?", "Too early to tell."], ["x".repeat(200), "This data can't answer that."]]) {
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
  await expect(h2(page)).toHaveText("Which players stay?");
  await press(page, "Back");
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

for (const width of [1280, 320]) test(`the report leads to who stays, and Back returns, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=report");
  await more(page);
  await page.getByRole("link", { name: "Which players stay?" }).click();
  await expect(page).toHaveURL(/#step=stay$/);
  await expect(h2(page)).toHaveText("Which players stay?");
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
  // Each step fits one phone screen with nothing to scroll. The report has its own limit.
  const short = async (words = 110) => { const [w, h] = await page.evaluate(() => [document.body.innerText.split(/\s+/).filter(Boolean).length, document.documentElement.scrollHeight]); expect(w).toBeLessThanOrEqual(words); expect(h).toBeLessThanOrEqual(740); };
  await short();
  await press(page, "See what connects");
  await expect(h2(page)).toHaveText(/never meet/);
  await short();
  await press(page, "See the queries");
  await expect(h2(page)).toHaveText("5 queries, one paste.");
  await short();
  /** On the screen, and not behind the bar at the bottom. */
  const clear = async (what: Locator) => { const b = (await what.boundingBox())!, bar = (await page.locator(".foot").boundingBox())!; expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.height).toBeLessThanOrEqual(bar.y); };
  await clear(page.getByRole("button", { name: "Copy, paste and run" }));
  await press(page, "Copy, paste and run");
  await clear(page.locator(".chores"));
  await short();
  await passed(page);
  await clear(h2(page));
  await clear(page.locator(".passed"));
  await clear(page.locator(".limit"));
  // This step also says what the checks can't catch.
  await short(125);
});

test("a bad file with no run behind it still leaves a way on", async ({ page }) => {
  await page.goto("/#step=run");
  await page.locator("#file").setInputFiles({ name: "results.csv", mimeType: "text/csv", buffer: Buffer.from("a,b\n1,2\n") });
  await expect(h2(page)).toHaveText("No report until this is fixed.");
  await runIt(page);
});

test("on a phone every button is one line, and the report leads on to a short ads team's version", async ({ page }) => {
  await page.goto("/#step=report");
  for (const width of [345, 320]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("about:blank"); await page.goto("/#step=report");
    await page.evaluate(() => document.fonts.ready);
    // A second line would make any of these taller than 56 pixels, and a long word would stick out of its side.
    const oneLine = async () => { for (const b of await page.locator(".foot :is(button, a):visible, .end :is(button, a):visible").all()) expect(await b.evaluate((e) => [e.clientHeight <= 56, e.scrollWidth <= e.clientWidth + 1]), (await b.textContent())!).toEqual([true, true]); };
    await oneLine();
    await press(page, "The ads team's version");
    await expect(h2(page)).toHaveText("Search by name costs least.");
    await expect(page.locator(".controls")).toBeHidden();
    await oneLine();
    if (width === 345) expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1600);
    await audit(page); await fits(page);
  }
  // Back goes to the report, not past it, and nothing on it has opened by itself.
  await page.locator("#back").click();
  await expect(h2(page)).toHaveText("Two stores, two winners.");
  await expect(page.locator(".after")).not.toHaveAttribute("open", "");
});

for (const width of [1440, 345, 320]) test(`a "why" question shows what is known, what isn't and what would settle it, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 1440 ? 900 : 740 });
  await page.goto("/#step=stay");
  await press(page, "Why did November sign-ups from ads jump?");
  await expect(h2(page)).toHaveText("We know what changed, not why.");
  await expect(page.locator(".clues .says")).toHaveText(["Yes. Chance rarely moves it this much.", "No. Just Social Ads.", "Yes. More of them paid up front.", "Less than the month before."]);
  await expect(page.locator(".cannot")).toContainText("What caused it."); await expect(page.locator(".settle")).toContainText("picked at random");
  await audit(page); await fits(page);
  await page.locator(".clues .panel").nth(2).getByRole("button", { name: /^November/ }).click();
  await expect(page.getByRole("dialog")).toContainText("÷"); await audit(page); await press(page, "Close");
  await page.reload(); await expect(h2(page)).toHaveText("We know what changed, not why.");
  await press(page, "Back"); await expect(h2(page)).toHaveText("Which players stay?");
});

test("an old link to the November question still opens it", async ({ page }) => {
  await page.goto(`/second-version/#q=${encodeURIComponent("Why did November sign-ups from ads jump?")}`);
  await expect(h2(page)).toHaveText("We know what changed, not why.");
});

for (const [old, to, heading] of [
  ["", "#step=stay", "Which players stay?"],
  ["#q=How%20many%20players%20signed%20up%20by%20month%3F", "#step=stay&q=How%20many%20players%20signed%20up%20by%20month%3F", /./],
  ["#metrics=retention_d90&by=channel", "#step=stay", "Which players stay?"],
] as const)
  test(`an old link opens the same question in the one version there is: ${old || "no question"}`, async ({ page }) => {
    await page.goto(`/second-version/${old}`);
    await expect(h2(page)).toHaveText(heading);
    expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(`/${to}`);
    if (to.includes("&q=")) await expect(page.locator(".asked")).toContainText("How many players signed up by month?");
  });

for (const width of [320, 345, 768, 1280]) test(`each button to another app is one line at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 740 });
  await page.goto("/#step=report");
  await press(page, "The ads team's version");
  await expect(page.locator(".end a.onward")).toHaveText(["ProductFoundry", "Capability Atlas"]);
  const n = await page.locator(".end a.onward").evaluateAll((all) => all.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)); })); expect(n).toEqual([1, 1]);
});

test("the look: the step you're on is yellow, and a phone reads in the same sizes as the other apps", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 }); await page.goto("./#step=connect");
  await expect(page.locator(".progress [aria-current]")).toHaveCSS("color", "rgb(255, 207, 26)");
  await expect(page.locator(".top")).toHaveCSS("background-color", "rgb(10, 71, 173)");
  await expect(page.locator(".finding")).toHaveCSS("font-family", /Plex Mono/);
  await expect(page.locator("main h3").first()).toHaveCSS("font-size", "19px");
  await expect(page.locator("body")).toHaveCSS("font-size", "17px");
});

/** How many lines the words of the first match take. */
const lines = (at: Locator) => at.first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); let n = 0, end = -1e9; for (const b of [...r.getClientRects()].filter((x) => x.width > 1).sort((x, y) => x.top - y.top)) { if ((b.top + b.bottom) / 2 > end) { n += 1; end = b.bottom; } } return n; });
test("what fits on one line of a phone stays on one line", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 });
  for (const [step, said] of [["answer", "Two stores, two winners."], ["run", "5 queries, one paste."], ["report", "Two stores, two winners."]]) {
    await page.goto("about:blank"); await page.goto(`/#step=${step}`);
    await expect(h2(page)).toHaveText(said!); expect(await lines(h2(page)), said).toBe(1);
    for (const b of await page.locator(".foot :is(button, a):visible").all()) expect(await lines(b), (await b.textContent())!).toBe(1);
  }
  expect(await lines(page.locator(".cannot h3"))).toBe(1);
});

test("the run goes slowly enough to read each step", async ({ page }) => {
  await page.goto("/#step=run"); await press(page, "Copy, paste and run");
  const start = Date.now(); await passed(page);
  expect(Date.now() - start).toBeGreaterThan(4000);
});

for (const width of [345, 1440]) test(`each kind of link has its picture on a phone only, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 740 });
  await page.goto("/#step=connect");
  const pics = page.locator(".kinds .sketch"); await expect(pics).toHaveCount(3);
  for (const p of await pics.all()) await expect(p).toBeVisible({ visible: width < 481 });
  await page.getByText("How each pair connects").click();
  await expect(page.locator(".sources li").first()).toHaveText("Website activity One row per visit or store click. From the game's own website.");
});

/** What a reader that doesn't run scripts gets, such as a search engine or an AI tool. */
for (const [path, heading, words] of [
  ["./", "QueryForge", "The company and data are made up."],
] as const)
  test(`says what it is without JavaScript: ${heading}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 320, height: 740 } }), page = await context.newPage();
    await page.goto(new URL(path, baseURL).href);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByRole("main")).toContainText(words);
    expect((await page.locator("body").boundingBox())!.width).toBeLessThanOrEqual(320);
    await context.close();
  });
for (const path of ["./", "./#step=stay"])
  test(`the app takes the place of its description: ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("main")).toHaveCount(1);
    await expect(page.locator(".words")).toHaveCount(0);
  });
