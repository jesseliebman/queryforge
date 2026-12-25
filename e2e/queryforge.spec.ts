import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** Real-browser tests of the production build: the whole launch, the refusals, keyboard use, axe with contrast, reflow and privacy. */
const press = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true }).click();
const unfold = (page: Page, name: string) => page.locator("summary", { hasText: name }).click();
const h2 = (page: Page) => page.locator(".stage h2");
async function audit(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  expect(r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
}
/** Inside the screen from left to right, without scrolling a table sideways. */
const seen = async (cell: Locator) => { const box = (await cell.boundingBox())!, edge = await cell.evaluate((e) => e.closest('[role="region"]')!.getBoundingClientRect().right); expect(box.x + box.width).toBeLessThanOrEqual(edge + 1); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
async function toRun(page: Page) { await page.goto("/#step=run"); await press(page, "Paste it for me"); await press(page, "Run"); await expect(page.getByText(/rows. Here are/)).toBeVisible(); }

for (const width of [1280, 390, 320]) test(`the whole launch at ${width}px, with every step accessible`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const outside: string[] = [], errors: string[] = [];
  page.on("request", (r) => { if (!/^(http:\/\/127\.0\.0\.1|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  page.on("pageerror", (e) => errors.push(e.message));
  const look = async () => { await audit(page); await fits(page); };
  // Each step says who acts, and AI's part is always said to be done ahead.
  const doers = (...who: string[]) => expect(page.locator(".doers b")).toHaveText(who);
  await page.goto("/");
  await expect(page.locator(".lede")).toContainText("builds a checked report");
  await doers("AI", "A rule", "A person");
  await expect(page.locator(".doers")).toContainText("AI wrote the queries ahead of time");
  await press(page, "Which ad sold the most pre-orders?");
  await expect(page.getByText("This data can't answer that.")).toBeVisible();
  await look();
  await press(page, "See what connects");
  await expect(page.locator(".link.none")).toContainText("Did the people who clicked go on to buy?");
  await doers("A rule");
  await look();
  await press(page, "Write the queries");
  await page.getByText("See the SQL").click();
  await doers("AI", "A rule");
  await expect(page.locator(".doers")).toContainText("AI wrote these ahead of time");
  await look();
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t: string) => { (window as unknown as { copied: string }).copied = t; } } }); });
  await press(page, "Copy the queries");
  await page.getByLabel("SQL tool").fill(await page.evaluate(() => (window as unknown as { copied: string }).copied));
  await press(page, "Run");
  await expect(page.getByText(/^\d+ rows\. Here are/)).toBeVisible();
  await doers("A person");
  await look();
  const saved = page.waitForEvent("download");
  await press(page, "Download the CSV");
  const csv = readFileSync((await (await saved).path())!);
  // The file goes back under another name. It is known by its stamp.
  await page.locator("#file").setInputFiles({ name: "untitled (7).csv", mimeType: "text/csv", buffer: csv });
  await expect(page.locator(".check.pass")).toHaveCount(7);
  await page.getByText("7 checks passed").click();
  await doers("A person", "A rule");
  await look();
  await press(page, "See the report");
  await expect(h2(page)).toHaveText("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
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
  const saved = page.waitForEvent("download");
  await press(page, "Download the CSV");
  const old = readFileSync((await (await saved).path())!);
  await press(page, "Use the file you just made");
  await press(page, "See the report");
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
  await page.getByRole("link", { name: "Run" }).click();
  await press(page, "Paste it for me");
  await press(page, "Run");
  await expect(page.getByText(/rows. Here are/)).toBeVisible();
  await press(page, "Skip the download");
  await press(page, "Use the file you just made");
  await press(page, "See the report");
  await expect(page.getByRole("heading", { name: "Most people visit on a phone. A bigger share click through on a computer." })).toBeVisible();
  await expect(page.getByLabel("The phone gap")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add device" })).toHaveCount(0);
});

for (const width of [1280, 320]) test(`visitors can break it, and it notices, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=copy");
  await unfold(page, "Try to break it");
  await press(page, "Ask who bought");
  await expect(page.locator(".check.fail")).toContainText('store_preorders has no column called "buyer_id".');
  await audit(page); await fits(page);
  await toRun(page);
  await press(page, "Skip the download");
  await unfold(page, "Try to break it");
  for (const [name, says] of [["Last week's file", "This file is from a different run"], ["Data that stops a day early", "preorders_by_store stops at 2026-03-28"], ["A download that stopped partway", "Part of the file is missing"]] as const) {
    await press(page, name);
    await expect(page.locator(".tried")).toContainText(name.toLowerCase());
    await expect(page.locator(".check").first()).toContainText(says);
    await expect(page.locator(".check.fail")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
    await audit(page); await fits(page);
  }
  // The address can't be used to get past a failed check.
  await page.evaluate(() => { location.hash = "#step=report"; });
  await expect(h2(page)).toHaveText("Bring the file back.");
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
  await press(page, "← Back");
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
  await page.goto("/");
  await page.getByRole("link", { name: "The partner pilot" }).click();
  await expect(h2(page)).toHaveText("Three files landed. One is wrong.");
  await expect(page.getByRole("navigation", { name: "Steps" }).getByRole("listitem")).toHaveText(["Files", "Send"]);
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
  await page.evaluate(() => scrollTo(0, 150));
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
  await expect(h2(page)).toHaveText("Which stores are people heading to?");
  await page.goto("/#step=check");
  await expect(page.locator(".check")).toHaveCount(0);
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

for (const width of [1280, 390, 320]) test(`the social team and the ads team each get what they asked for, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  const look = async () => { await audit(page); await fits(page); };
  await page.goto("/#step=report");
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
  await press(page, "Run");
  await expect(page.getByRole("alert")).toHaveText("Paste the queries first.");
  await page.getByLabel("SQL tool").fill("SELECT buyer FROM store_preorders");
  await press(page, "Run");
  await expect(page.getByRole("alert")).toContainText("no such column: buyer");
  await page.getByLabel("SQL tool").fill("SELECT COUNT(*) AS n FROM email_sends");
  await press(page, "Run");
  await expect(page.locator(".desk-out td")).toHaveText("5750");
  await press(page, "Skip the download");
  await press(page, "Use the file you just made");
  await expect(page.locator(".check.fail")).toContainText("This isn't one of ours");
});

test("a shared report link works and says how it got there; Back, reload and old links work", async ({ page }) => {
  await page.goto("/#step=report&add=device");
  await expect(page.locator(".note")).toContainText("run and checked for you");
  await expect(h2(page)).toHaveText(/Cometcart/);
  await page.reload();
  await expect(h2(page)).toHaveText(/Cometcart/);
  await page.goto("/#launch=movie&step=report");
  await expect(h2(page)).toHaveText("Which stores are people heading to?");
  // Steps the pilot no longer has open its first one.
  await page.goto("/#launch=pilot&step=connect");
  await expect(h2(page)).toHaveText("Three files landed. One is wrong.");
  await page.goto("/#q=which%20channels%20bring%20players&meaning=retention_d90");
  await expect(h2(page)).toHaveText("Which stores are people heading to?");
  await press(page, "See what connects");
  await page.goBack();
  await expect(h2(page)).toHaveText("Which stores are people heading to?");
});

test("if copying is blocked, there is still a way on", async ({ page }) => {
  await page.goto("/#step=copy");
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("no"); } } }); });
  await press(page, "Copy the queries");
  await press(page, "Go on");
  await expect(h2(page)).toHaveText("Paste, run, download.");
});

test("works from the keyboard", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Safari's Tab key skips links by default");
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByText("Skip to content")).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "The partner pilot" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "See what connects" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".stage")).toBeFocused();
  await expect(page.getByRole("status").first()).toHaveText("Step 2 of 6: Connect");
});

for (const width of [1280, 390, 320]) test(`the same question counted three ways moves the winner, and the bars match the numbers, at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=report");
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
  await press(page, "Skip the download");
  await press(page, "Use the file you just made");
  // The keyboard lands on what comes next.
  await expect(page.getByRole("button", { name: "See the report" })).toBeFocused();
  await press(page, "Look inside: The query result");
  await expect(page.getByRole("dialog")).toContainText("rows. Here are the first few.");
  await audit(page); await fits(page);
  await press(page, "Close");
  await press(page, "Take it out: The query result");
  await expect(page.getByRole("button", { name: "See the report" })).toHaveCount(0);
  await press(page, "Use the file you just made");
  await audit(page); await fits(page);
  await press(page, "See the report");
  // Back a step, further back, and forward again with nothing lost.
  await press(page, "← Back");
  await expect(page.locator(".need.ok")).toHaveCount(1);
  await step("Connect").click();
  await step("Report").click();
  await expect(h2(page)).toHaveText(/Cometcart/);
  // With the file out, the report can't be opened from the steps.
  await step("Check").click();
  await press(page, "Take it out: The query result");
  await expect(step("Report")).toHaveCount(0);
  // The pilot has a way back too, and the files are still right.
  await page.goto("/#launch=pilot&step=report");
  await press(page, "← Back");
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
  await press(page, "See the partner pilot");
  await press(page, "I can't tell. Check them for me");
  await press(page, "Get the right one from Skyhoof");
  await press(page, "See what Skyhoof gets");
  await expect(end).toContainText("That's the whole demo.");
  await apps();
  await expect(end.getByRole("button")).toHaveCount(0);
  // The two apps, the earlier version and the case study.
  await expect(end.getByRole("link")).toHaveCount(4);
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

for (const [where, width] of [[".compare", 1280], [".compare", 320], [".end", 1280], [".end", 320]] as const) test(`the report leads to the earlier version, and Back returns, from ${where} at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 });
  await page.goto("/#step=report");
  const line = page.locator(`${where} .earlier`);
  await expect(line).toHaveText("Same players, opposite winner. Ask your own question in the earlier version.");
  await audit(page); await fits(page);
  await line.getByRole("link").click();
  await expect(page).toHaveURL(/\/second-version\/$/);
  await expect(page.getByRole("heading", { name: "Which players stay?" })).toBeVisible();
  await page.goBack();
  await expect(line).toBeVisible();
});
