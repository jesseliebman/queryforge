import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { EXAMPLES, PAYING_WITHOUT_PASSES, STILL_PAYING, STILL_PLAYING } from "../src/ui/examples";

/**
 * Real-browser tests of the production build: the complete visitor journey (ambiguous question, definition,
 * validated result, decision brief, audit export), keyboard use, each kind of outcome, axe with colour contrast,
 * reflow, and that nothing leaves the page.
 */
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];
const results = (page: Page) => page.getByRole("region", { name: "Results" });
const status = (page: Page) => page.locator('[role="status"].sr');
const example = (page: Page, q: string) => page.getByRole("button", { name: q, exact: false }).first();
const HERO = EXAMPLES[0]!;

async function audit(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(r.violations.map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
}

async function visit(page: Page) { await page.goto("./"); }

test.beforeEach(async ({ page }) => {
  await visit(page);
  // The long tail of examples lives under "More questions"; keep it open so every example is reachable.
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.more").forEach((d) => (d.open = true)));
});

async function openEvidence(page: Page) {
  if ((await page.locator("#dig").getAttribute("open")) === null) await page.locator("#dig > summary").click();
  for (const row of await page.locator("#evidence > details").all()) if ((await row.getAttribute("open")) === null) await row.locator("> summary").click();
}

test.describe("the complete visitor journey (AC-46)", () => {
  test("ambiguous question → definition → validated result → decision brief → audit export that matches the screen", async ({ page }, info) => {
    // 1. Ask the ambiguous question in plain words.
    await page.getByLabel("Ask a question about the data").fill(HERO.question);
    await page.getByRole("button", { name: "Get an answer", exact: true }).click();

    // 2. QueryForge asks for a definition and analyzes nothing yet.
    const clarify = page.locator("#clarify");
    await expect(clarify).toBeVisible();
    await expect(status(page)).toHaveText(/needs a definition/);
    await expect(clarify.getByRole("button")).toHaveCount(3);
    await expect(results(page).locator("table")).toHaveCount(0);
    await expect(clarify).toContainText(/Still playing after 90 days/);
    await expect(clarify).toContainText(/Still paying after 90 days/);

    // 3. Choose "active at day 90".
    await clarify.getByRole("button", { name: /^Still playing after 90 days/ }).click();
    await expect(results(page)).toBeFocused();
    await expect(status(page)).toHaveText(/^Result with caution:/);
    await expect(results(page)).toContainText(/you chose this definition/i);

    // 4. Level 1: the answer. Finding, numbers, caution and next decision are visible without opening anything.
    const answer = page.locator("#answer");
    await expect(page.locator("#dig")).not.toHaveAttribute("open", "");
    await expect(page.locator("#context")).toBeHidden(); // nothing but the answer until asked
    await expect(answer.getByRole("heading", { level: 2 })).toHaveText("TV Show keeps far more players.");
    // The comparison is people out of ten, with the exact rate beside it.
    await expect(answer.locator(".pp-row.lead svg.on")).toHaveCount(6);
    await expect(answer.locator(".pp-row.lag svg.on")).toHaveCount(3);
    await expect(answer.locator(".pp-row.lead")).toContainText("60%");
    await expect(answer.locator(".pp-row.lag")).toContainText("34%");
    await expect(answer).toContainText("Result with caution");
    // The story: and / but / so.
    // Everyday words on the answer; the registry name is in the evidence and the record.
    await expect(answer.locator(".eyebrow")).toContainText("Still playing after 90 days · by channel");
    await expect(answer.locator(".pp-key").first()).toHaveText("Likely range for TV Show: 57 to 63.");
    await expect(answer.locator("#others")).toHaveText("Four more channels are in the evidence.");
    await expect(answer.locator(".abt")).toHaveText("And Free and Season Pass both show it. But this data doesn't show the cost. So find the cost before moving money.");
    await expect(answer).not.toContainText(/high confidence/i);
    // One press away: two takeaways, three proportionate steps, then everything behind the answer.
    await expect(page.locator(".bands")).toBeHidden();
    await page.locator("#dig > summary").click();
    const bands = page.locator(".bands");
    await expect(bands.getByRole("region", { name: "What holds up" })).toContainText(/63% vs 35%/);
    await expect(bands.getByRole("region", { name: "What holds up" })).toContainText(/60% vs 34%/);
    await expect(bands.getByRole("region", { name: "What's unknown" })).toContainText(/worth more money, or did it just reach people/);
    const steps = page.locator(".steps3 .stepc");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText("Find out what each player cost");
    await steps.nth(1).locator("summary").click();
    await steps.nth(2).locator("summary").click();
    await expect(steps.nth(1)).toContainText(/2,609 recent sign-ups \(27%\)/);
    await expect(steps.nth(2)).toContainText(/before proposing a controlled budget test/);
    await expect(page.locator(".steps3")).not.toContainText(/small shift/i);

    // 5. Level 2: the cautions are counted, and one press shows every one as a line; the reason is behind an expander.
    const context = page.locator("#context");
    await expect(context.locator("summary").first()).toHaveText("5 cautions");
    await context.locator("summary").first().click();
    await expect(context).toContainText(/27% of players \(2,609 of 9,557\) are too new to evaluate/);
    await expect(context).toContainText(/Social Ads has a different pass mix/);
    await expect(context).toContainText(/Podcast has only \d+ players measured/);
    await expect(context).toContainText(/Observed differences do not establish/);
    await expect(context).toContainText(/cost per acquired player/);
    const why = context.getByText("Why this matters").first();
    await expect(why).toBeVisible();
    await why.click();
    await expect(context).toContainText(/has not had time to stay or leave/);

    // 6a. The evidence is one step further in, closed until asked for.
    await expect(page.locator("#evidence > details[open]")).toHaveCount(0);
    await openEvidence(page);
    const table = page.locator("#evidence table").first();
    await expect(table).toBeVisible();
    await expect(page.locator("#evidence")).toContainText(/Recent players not counted/);
    await expect(page.locator("#evidence")).toContainText(/Wilson score/);
    await expect(page.locator("#evidence")).toContainText(/Who is in each group/);
    await expect(page.locator("#evidence")).toContainText(/Day-90 retention \(active\)/);
    // The next decision and the three separate indicators are part of the working.
    await expect(page.locator("#evidence")).toContainText(/Next decision\. Investigate whether the leading group's advantage holds/);
    for (const t of ["Measurement", "Comparability", "Decision readiness"]) await expect(page.locator("#evidence .ind-t", { hasText: t })).toBeVisible();
    await expect(page.locator("#evidence .ind-v", { hasText: "Not yet" })).toBeVisible();

    // 6. Export the audit record and check it against what is on screen.
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save as JSON" }).click()]);
    expect(dl.suggestedFilename()).toBe("queryforge-audit.json");
    const rec = JSON.parse(readFileSync(await dl.path(), "utf8"));
    expect(rec.clarification.chosen).toBe("retention_d90");
    expect(rec.clarification.options).toHaveLength(3);
    expect(rec.planner).toMatch(/no LLM/);
    expect(rec.provenance.syntheticData).toBe(true);
    expect(rec.sql).toMatch(/mature_d90 = 1 AND active_d90 = 1/);
    expect(rec.brief.establishes.length).toBeGreaterThan(0);
    const top = rec.calculations[0];
    const rowText = await table.locator("tbody tr").first().innerText();
    await expect(answer.locator(".pp-row.lead")).toContainText(Math.round(top.values.retention_d90 * 100) + "%"); // rounded on the answer, exact in the table and the record
    await expect(answer).toContainText(top.dims.channel);
    expect(rowText).toContain(top.dims.channel);
    expect(rowText).toContain((top.values.retention_d90 * 100).toFixed(1) + "%");
    expect(rowText).toContain(top.n.toLocaleString("en-US"));
    await info.attach("audit-record.json", { body: JSON.stringify(rec, null, 2), contentType: "application/json" });

    // 7. The readable version carries the same numbers.
    const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save to read" }).click()]);
    const md = readFileSync(await dl2.path(), "utf8");
    expect(md).toContain("## Definition chosen");
    expect(md).toContain(`${(top.values.retention_d90 * 100).toFixed(1)}% = ${top.calc.retention_d90.numerator} / ${top.calc.retention_d90.denominator}`);
    await audit(page);
  });

  test("the same journey with the keyboard alone (AC-47)", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").focus();
    await page.keyboard.type(HERO.question);
    await page.keyboard.press("Enter");
    await expect(page.locator("#clarify")).toBeVisible();

    // The definitions are the first thing after the question, past Start over.
    await page.getByRole("button", { name: "Start over" }).focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab"); // the second one, day 90 active
    await expect(page.getByRole("button", { name: /^Still playing after 90 days/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(results(page)).toBeFocused();
    await expect(page.locator("#answer")).toBeVisible();

    // Level 3 opens with the keyboard, then the audit download is reachable by Tab alone.
    await page.locator("#dig > summary").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#dig")).toHaveAttribute("open", "");
    const summary = page.locator("#part-record > summary");
    let onSummary = false;
    for (let i = 0; i < 60 && !onSummary; i++) {
      await page.keyboard.press("Tab");
      onSummary = await summary.evaluate((el) => el === document.activeElement);
    }
    expect(onSummary, "the evidence disclosure should be reachable by Tab").toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.locator("#part-record")).toHaveAttribute("open", "");
    const target = page.getByRole("button", { name: "Save as JSON" });
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) {
      await page.keyboard.press("Tab");
      reached = await target.evaluate((el) => el === document.activeElement);
    }
    expect(reached, "audit download should be reachable by Tab").toBe(true);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("Enter")]);
    expect(dl.suggestedFilename()).toBe("queryforge-audit.json");
  });
});

test.describe("keyboard use", () => {
  test("the skip link is the first tab stop and moves focus to main", async ({ page }) => {
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: /Skip to/ });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();
  });

  test("typing a plain question and pressing Enter runs it", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").click();
    await page.keyboard.type("How many players signed up by platform?");
    await page.keyboard.press("Enter");
    await expect(status(page)).toHaveText(/^Trusted result: all \d+ checks passed\. 3 rows returned\./);
    await expect(page.locator("#answer")).toBeVisible();
  });

  test("an example button works with Enter and with Space", async ({ page }) => {
    const b = example(page, EXAMPLES[1]!.question);
    await b.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#answer")).toBeVisible();
    const b2 = example(page, EXAMPLES[2]!.question);
    await b2.focus();
    await page.keyboard.press("Space");
    await expect(results(page)).toContainText(/Still playing after 30 days/);
  });

  test("the draft-metric override is reachable by keyboard and moves focus to Results", async ({ page }) => {
    await example(page, EXAMPLES[6]!.question).click();
    await expect(status(page)).toHaveText(/^Blocked:/);
    const run = page.getByRole("button", { name: "Run the draft anyway" });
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

test.describe("what a visitor sees for each kind of question (AC-44)", () => {
  for (const ex of EXAMPLES) {
    test(`${ex.expect}: ${ex.question}`, async ({ page }) => {
      await example(page, ex.question).click();
      const s = status(page);
      if (ex.expect === "refused") {
        await expect(s).toHaveText(/^Not answered:/);
        await expect(results(page).locator("table")).toHaveCount(0);
        await expect(results(page).locator(".nextq button")).toHaveCount(3); // questions that do work
      } else if (ex.expect === "blocked") {
        await expect(s).toHaveText(/^Blocked:/);
        await expect(results(page).locator("table")).toHaveCount(0);
        await expect(results(page)).toContainText(/Failed:/);
      } else if (ex.expect === "clarify") {
        await expect(s).toHaveText(/needs a definition/);
        await expect(results(page).locator("table")).toHaveCount(0);
      } else if (ex.expect === "causal") {
        await expect(s).toHaveText(/^Causal question/);
        await page.locator("#dig > summary").click();
        // Short clues first. Everything else is one press further.
        await expect(page.locator(".clues li")).toHaveCount(4);
        await expect(page.locator(".clues")).toContainText("No. Just Social Ads.");
        await expect(page.getByRole("region", { name: "What would settle it" })).toBeVisible();
        // The SQL is named on a row of its own, and one press shows every query (AC-93).
        await expect(page.locator("#evidence > details > summary").first()).toHaveText("See the SQL 4 queries");
        await expect(page.locator("pre.sql:visible")).toHaveCount(0);
        await page.locator("#part-sql > summary").click();
        await expect(page.locator("pre.sql:visible")).toHaveCount(4);
        await page.locator("#part-unknown > summary").click();
        for (const t of ["What caused it.", "What would have happened anyway.", "Whether it paid off."]) await expect(page.locator("#part-unknown")).toContainText(t);
        await page.locator("#part-record > summary").click();
        await expect(results(page).locator("#answer .finding")).toHaveText("We know what changed, not why.");
        await expect(results(page)).toContainText(/Cause not established/);
        await expect(page.getByRole("button", { name: "Save as JSON" })).toBeVisible();
      } else {
        await expect(s).toHaveText(ex.expect === "warning" ? /^Result with caution:/ : /^Trusted result:/);
        await expect(page.locator("#answer")).toBeVisible();
        await expect(page.locator("#answer .finding")).not.toBeEmpty();
        await expect(page.locator("#dig > summary")).toBeVisible();
        await page.locator("#dig > summary").click();
        await expect(page.locator("#context")).toBeVisible();
        await expect(page.locator("#evidence")).toHaveCount(1);
        await openEvidence(page);
        await expect(page.locator("#evidence table").first()).toBeVisible();
        await expect(page.getByRole("button", { name: "Save to read" })).toBeVisible();
      }
    });
  }

  test("a month with no one old enough shows n/a, not 0%", async ({ page }) => {
    await example(page, EXAMPLES[3]!.question).click();
    await expect(results(page)).toContainText("n/a");
    await expect(results(page).locator("#answer .finding")).toHaveText("Too early to tell.");
    await expect(results(page)).toContainText("not 0%");
    await expect(results(page).locator(".tl")).toContainText("March 1, 2026");
    await expect(results(page)).not.toContainText("0.0%");
  });

  test("a cut the data does not have is refused by name, with no number shown (AC-70)", async ({ page }) => {
    await page.getByRole("textbox").first().fill("Day 90 retention by country");
    await page.keyboard.press("Enter");
    const results = page.getByRole("region", { name: "Results" });
    await expect(results).toContainText('This data cannot be limited to or split by "country"');
    await expect(results).not.toContainText("%");
    await expect(results).not.toContainText("Trusted result");
  });
  test("a blocked cut explains the governed reason", async ({ page }) => {
    await example(page, EXAMPLES[5]!.question).click();
    await expect(results(page)).toContainText(/pay up front/);
  });

  test("a causal question never claims a cause and the examinations use real numbers", async ({ page }) => {
    await example(page, EXAMPLES[4]!.question).click();
    await openEvidence(page);
    const text = await results(page).innerText();
    expect(text).not.toMatch(/(was|were|is) caused by|proves/i);
    // Every number on a clue is the engine's: the same ones the record holds.
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#dl-json").click()]);
    const { response } = JSON.parse(readFileSync(await dl.path(), "utf8")).causal;
    expect(response.know[0]).toMatch(/Social Ads\) was [\d,]+ in November 2025, against [\d,]+ in October 2025/);
    for (const e of response.canExamine) { expect(text).toContain(e.clue.to); expect(text).toContain(e.clue.answer); }
    expect(await page.locator("#part-sql pre.sql").allInnerTexts()).toEqual(response.canExamine.map((e: { sql: string }) => e.sql));
    await expect(results(page).locator("pre.sql").first()).toContainText("FROM players");
  });

  test("choosing an example from the lower list brings the result into view", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 420 });
    const lower = page.locator("details.more button.example", { hasText: "What was our customer lifetime value by channel?" });
    await lower.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300); // we really are far below the results
    await lower.click();
    await expect(page.locator("#answer")).toBeInViewport();
  });

  test("a new question starts with the evidence closed", async ({ page }) => {
    await example(page, EXAMPLES[1]!.question).click();
    await openEvidence(page);
    await example(page, EXAMPLES[3]!.question).click();
    await expect(page.locator("#dig")).not.toHaveAttribute("open", "");
  });

  test("Start over returns to the opening questions, and only one of the two is ever on the page", async ({ page }) => {
    await expect(page.locator(".askbox")).toBeVisible();
    await page.locator(".example.lead").click();
    await expect(page.locator(".askbox")).toBeHidden();
    await expect(page.locator(".asked")).toContainText(HERO.question);
    await page.getByRole("button", { name: "Start over" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Which players stay?" })).toBeFocused();
    await expect(results(page)).toBeEmpty();
  });

  test("every kind of answer has the same frame: finding and story, then what we can say, what to do, and the rows of working (AC-69)", async ({ page }) => {
    for (const ex of EXAMPLES.filter((e) => e.expect !== "refused" && e.expect !== "blocked")) {
      await example(page, ex.question).click();
      if (ex.expect === "clarify") {
        await page.getByRole("button", { name: /^Still playing after 90 days/ }).click();
      }
      const where = `${ex.expect}: ${ex.question}`;
      const answer = page.locator("#answer");
      await expect(answer.getByRole("heading", { level: 2 }), where).not.toBeEmpty();
      await expect(answer.locator(".abt"), where).toContainText(/^And .+But .+So .+/);
      const why = ex.expect === "causal"; // clues and what would settle it, in place of takeaways and steps
      await expect(page.locator(why ? ".clues > li" : ".bands > section"), where).toHaveCount(why ? 4 : 2);
      if (!why) await expect(page.locator(".steps3 .stepc"), where).toHaveCount(3);
      await expect(page.locator("#dig > summary"), where).toHaveText("See the evidence");
      await page.locator("#dig > summary").click();
      // Same order on the page: answer, the evidence, takeaways, steps.
      const order = await page.evaluate((after) => ["#answer", "#dig", ...after, "#evidence"].map((q) => document.querySelector(q)!.getBoundingClientRect().top), why ? [".clues", ".settle"] : [".bands", ".steps-wrap"]);
      expect(order, where).toEqual([...order].sort((a, b) => a - b));
      for (const el of await page.locator(".stepc").allInnerTexts()) expect(el, where).not.toMatch(/\{|\(\)|undefined/);
    }
  });

  test("the manual builder produces a checked result", async ({ page }) => {
    await page.getByText("For analysts").click();
    await page.getByLabel("Group by (first)").selectOption("channel");
    await page.getByRole("checkbox", { name: /Day-30 retention/i }).check();
    await page.getByRole("button", { name: "Run query" }).click();
    await expect(status(page)).toHaveText(/^(Trusted result|Result with caution):/);
    // The builder sits below the results, so the result must be brought into view, not left off screen.
    await expect(page.locator("#answer")).toBeInViewport();
  });
});

test.describe("accessibility in a real browser, including colour contrast (AC-48)", () => {
  test("axe: initial page, panels open, clarification, and a result of every kind", async ({ page }) => {
    await audit(page);
    await page.locator("details").evaluateAll((l) => l.forEach((d) => ((d as HTMLDetailsElement).open = true)));
    await audit(page);
    for (const ex of EXAMPLES) {
      await example(page, ex.question).click();
      await expect(status(page)).not.toHaveText("");
      await audit(page);
      if (ex.expect === "clarify") {
        await page.getByRole("button", { name: /^Still playing after 90 days/ }).click();
        await audit(page); // radio checked, button enabled
        await audit(page);
        await openEvidence(page);
        await page.locator("#context summary").evaluateAll((l) => l.forEach((x) => x.parentElement?.setAttribute("open", "")));
        await audit(page); // evidence and every explanation open
      }
    }
    await example(page, EXAMPLES[6]!.question).click();
    await page.getByRole("button", { name: "Run the draft anyway" }).click();
    await audit(page);
  });
});

test.describe("reflow (AC-49)", () => {
  for (const width of [320, 375]) {
    test(`with the evidence open at ${width}px, every table can be reached and scrolled by keyboard`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await visit(page);
      await page.locator(".example.lead").click();
      await page.getByRole("button", { name: /^Still playing after 90 days/ }).click();
      await openEvidence(page);
      const table = page.getByRole("region", { name: "Query result" });
      await table.focus();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => table.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
      await audit(page);
    });
    test(`no horizontal page scroll at ${width}px${width === 375 ? " or 1280px" : ""}, including the widest result`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await visit(page);
      await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.more").forEach((d) => (d.open = true)));
      const check = async (label: string) => {
        if (width === 375) {
          await page.setViewportSize({ width: 1280, height: 700 });
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${label} at 1280px`).toBeLessThanOrEqual(0);
          await page.setViewportSize({ width, height: 700 });
        }
        const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        const wide = sw <= cw ? [] : await page.evaluate((limit) => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > limit + 0.5).slice(0, 6).map((e) => `${e.tagName.toLowerCase()}.${e.className} right=${Math.round(e.getBoundingClientRect().right)}`), cw);
        expect(sw, `${label} at ${width}px; wider than the screen: ${wide.join(" | ")}`).toBeLessThanOrEqual(cw);
      };
      await check("initial");
      for (const ex of EXAMPLES) {
        await example(page, ex.question).click();
        await check(ex.question);
        if (ex.expect === "clarify") {
          await page.getByRole("button", { name: /^Still playing after 90 days/ }).click();
          await check("chosen result");
          await openEvidence(page);
          await check("chosen result with the evidence open");
        }
      }
    });
  }
});

test.describe("privacy and safety (AC-50)", () => {
  test("makes no requests beyond the app's own files, and stores nothing", async ({ page }) => {
    const external: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.hostname !== "127.0.0.1" && u.protocol.startsWith("http")) external.push(r.url());
    });
    await visit(page);
    await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.more").forEach((d) => (d.open = true)));
    for (const ex of EXAMPLES) await example(page, ex.question).click();
    expect(external).toEqual([]);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
  });

  test("markup typed into the question box is shown as text, never run", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").fill('<img src=x onerror="window.__pwned=1"> retention by channel');
    await page.keyboard.press("Enter");
    await expect(page.locator("#app img, main img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  });

  test("the page states plainly that the company and data are fictional and the planner is rule-based", async ({ page }) => {
    await expect(page.locator("header")).toContainText("Moosetail Media is made up.");
    await expect(page.locator("footer")).toContainText(/rule-based, not an LLM/);
    await expect(page.locator("footer")).toContainText(/synthetic/i);
  });
});

test.describe("a first-time visitor always knows what to press (AC-78, AC-79)", () => {
  const MEANINGS = [["playing for 90 days", "retention_d90", STILL_PAYING], ["paying for 90 days", "paid_retention_d90", STILL_PLAYING], ["playing for 30 days", "retention_d30", STILL_PAYING]] as const;
  for (const [width, height] of [[1280, 720], [390, 760]] as const)
    for (const [name, metric, other] of MEANINGS)
      test(`starting from ${name}, yellow buttons alone lead to the other meaning, the comparison and the end, at ${width}px (AC-85)`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await visit(page);
        const lead = page.locator(".example.lead");
        await expect(lead).toBeInViewport({ ratio: 1 });
        await lead.click();
        await expect(page.locator("#clarify h2")).toBeInViewport({ ratio: 1 });
        await expect(page.locator("#clarify button").first()).toBeInViewport({ ratio: 1 });
        await page.locator(`#clarify [data-metric=${metric}]`).click();
        await expect(page.locator("#answer h2")).toBeInViewport({ ratio: 1 });

        // The other meaning, then the same two channels under both.
        await expect(page.locator("#next-question")).toHaveText(other);
        await page.locator("#next-question").click();
        await expect(page.locator("#answer h2")).toHaveText("Same players, opposite winner.");
        await expect(page.locator("#answer h2")).toBeInViewport({ ratio: 1 });
        const versus = page.locator("#versus");
        await expect(versus).toBeInViewport({ ratio: 1 });
        await expect(versus.locator("tbody tr").nth(0)).toHaveText(/^TV Show60%57 to 63Leads32%29 to 35$/);
        await expect(versus.locator("tbody tr").nth(1)).toHaveText(/^Social Ads34%32 to 3750%47 to 52Leads$/);
        await expect(page.locator("#answer")).toContainText("The winner depends on the meaning.");
        await expect(page.locator("#answer")).toContainText("Season Pass players pay up front");
        await expect(page.locator("#answer")).not.toContainText(/worth|better/i);

        // The third result, one press on: the same paying question without the prepaid passes (AC-94).
        await expect(page.locator("#next-question")).toHaveText("Take out the prepaid passes");
        await page.locator("#next-question").click();
        await expect(page.locator("#answer h2")).toHaveText("Now TV Show beats Social Ads.");
        await expect(page.locator("#answer h2")).toBeInViewport({ ratio: 1 });

        await page.locator("#next-question").click();
        await expect(page.locator("#answer h2")).toBeInViewport({ ratio: 1 });
        await expect(page.locator("#answer")).toContainText("Cause not established");
        await expect(page.getByRole("link", { name: "How I built this" }).last()).toHaveAttribute("href", /case-studies\/queryforge\/$/);
        await page.getByRole("button", { name: "Try another" }).press("Enter");
        await expect(page.getByLabel("Ask a question about the data")).toBeFocused();
        await expect(page.locator(".more-body button").first()).toBeInViewport({ ratio: 1 });
      });

  test("too few players is said, and the draft result makes no false claim (AC-98 to AC-100)", async ({ page }) => {
    await page.setViewportSize({ width: 345, height: 740 });
    await page.goto("./#q=" + encodeURIComponent("Why did signups fall in December?"));
    await openEvidence(page);
    await expect(page.locator("body")).toContainText("Too few players to tell.");
    await expect(page.locator("body")).not.toContainText("More than the month before.");
    await audit(page);
    await page.goto("./#q=" + encodeURIComponent("Why did TV Show sign-ups drop in February?"));
    await openEvidence(page);
    await expect(page.locator("body")).toContainText("The gap could be chance.");
    await expect(page.locator("body")).toContainText("Yes, about as much.");
    await expect(page.locator("body")).not.toContainText("Less than the month before.");
    await audit(page);
    await page.goto("./#q=" + encodeURIComponent("Why did Podcast sign-ups jump in August?"));
    await openEvidence(page);
    await expect(page.locator("body")).toContainText("Too few players to tell.");
    await expect(page.locator("body")).not.toContainText("Just Podcast");
    await audit(page);
    await page.goto("./#q=" + encodeURIComponent(EXAMPLES[6]!.question));
    await page.getByRole("button", { name: "Run the draft anyway" }).click();
    await expect(results(page)).toContainText("TV Show is highest at 46.2%");
    await expect(page.locator("body")).not.toContainText("only group with enough");
    await audit(page);
  });

  test("the comparison says which one result its evidence and audit record cover (AC-85)", async ({ page }) => {
    for (const [q, metric, half, other] of [[STILL_PAYING, "paid_retention_d90", "paying", STILL_PLAYING], [STILL_PLAYING, "retention_d90", "playing", STILL_PAYING]] as const) {
      await page.goto("./#q=" + encodeURIComponent(q));
      await openEvidence(page);
      await expect(page.locator("#audit-scope")).toHaveText(`This record covers one result: who is still ${half} after 90 days. For the other one, ask "${other}"`);
      const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#dl-json").click()]);
      expect(JSON.parse(readFileSync(await dl.path(), "utf8")).spec.metrics).toEqual([metric]);
      await audit(page);
    }
  });

  test("the opening shows one filled button, the question box control and the case study at 345px (AC-90)", async ({ page }) => {
    await page.setViewportSize({ width: 345, height: 740 });
    await visit(page);
    const filled = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("a, button, summary")].filter((e) => e.checkVisibility() && getComputedStyle(e).backgroundColor === "rgb(10, 71, 173)").length);
    expect(filled).toBe(1);
    const own = page.locator("details.more > summary");
    await expect(own).toBeInViewport({ ratio: 1 });
    expect((await own.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // One link to the case study, in the line that says whose demo this is.
    const caseStudy = page.locator('a[href$="/case-studies/queryforge/"]');
    await expect(caseStudy).toHaveCount(1);
    await expect(caseStudy).toHaveText("How I made it");
    await expect(caseStudy).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(255, 255, 255)");
    // Every label has to be readable against its own button, not only pass on average.
    for (const b of await page.locator(".askbox .example").all()) expect(await b.evaluate((e) => `${getComputedStyle(e).color} on ${getComputedStyle(e).backgroundColor}`)).toMatch(/^(rgb\(255, 255, 255\) on rgb\(10, 71, 173\)|rgb\(20, 19, 17\) on rgb\(255, 255, 255\))$/);
    await expect(page.locator(".askbox")).not.toContainText(/worth|value|return/i);
    await audit(page);
  });

  test("a cause question it cannot take explains itself and offers a next step (AC-83)", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").fill("Why did retention drop in October?");
    await page.keyboard.press("Enter");
    await expect(page.locator("#answer")).toContainText("not retention");
    await expect(page.locator("#next-question")).toHaveText("Why did sign-ups jump in November?");
    await expect(page.locator(".nextq button")).toHaveCount(3);
    await audit(page);
  });

  for (const width of [320, 375])
    test(`no sideways scroll at ${width}px on any kind of answer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 667 });
      for (const ex of EXAMPLES) {
        await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.more").forEach((d) => (d.open = true)));
        await page.getByLabel("Ask a question about the data").fill(ex.question);
        await page.keyboard.press("Enter");
        if (ex.choose) await page.locator(`#clarify [data-metric=${ex.choose}]`).click();
        await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), ex.question).toBeLessThanOrEqual(0);
      }
    });

  test("Ask works with an empty box, and opening More brings it into view", async ({ page }) => {
    await visit(page);
    await page.locator("details.more > summary").click();
    await expect(page.locator(".more-body button").first()).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: "Get an answer", exact: true }).click();
    await expect(page.locator("#clarify")).toBeInViewport();
  });
});

test.describe("every screen has its own address (AC-87)", () => {
  const seenFocus = (page: Page) => page.evaluate(() => document.activeElement?.tagName);
  const heading = (page: Page) => page.locator("#answer h2, #clarify h2");

  test("Back and Forward step through the questions, and only then leave the app", async ({ page }) => {
    await page.goto("about:blank");
    await visit(page);
    await page.locator(".example.lead").click();
    await page.locator("[data-metric=retention_d90]").click();
    await page.locator("#next-question").click();
    await expect(heading(page)).toHaveText("Same players, opposite winner.");
    await page.goBack();
    await expect(heading(page)).toHaveText(/^TV Show keeps far more players/);
    await expect(results(page)).toBeFocused();
    await page.goBack();
    await expect(heading(page)).toHaveText(/What counts as staying/);
    await page.goBack();
    await expect(page.locator(".askbox")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Which players stay?" })).toBeFocused();
    for (let i = 0; i < 3; i++) await page.goForward();
    await expect(heading(page)).toHaveText("Same players, opposite winner.");
    for (let i = 0; i < 4; i++) await page.goBack();
    expect(page.url()).toBe("about:blank");
  });

  test("reload and a copied address show the same question, meaning and result", async ({ page, context }) => {
    const same = async (after: () => Promise<unknown>) => {
      const url = page.url();
      const text = await results(page).innerText();
      await after();
      expect(await results(page).innerText()).toBe(text);
      const other = await context.newPage();
      await other.goto(url);
      expect(await results(other).innerText()).toBe(text);
      await other.close();
    };
    await page.locator(".example.lead").click();
    await same(() => page.reload());
    await page.locator("[data-metric=paid_retention_d90]").click();
    expect(new URL(page.url()).search).toBe("");
    await same(() => page.reload());
    for (const [q, press] of [[EXAMPLES[5]!.question, "Run it without player type"], [EXAMPLES[6]!.question, "Run the draft anyway"]] as const) {
      await page.goto("./#q=" + encodeURIComponent(q));
      await page.getByRole("button", { name: press }).click();
      await expect(results(page)).toBeFocused();
      await expect(page.locator("#dig")).toBeVisible(); // it ran
      await same(() => page.reload());
    }
    await visit(page);
    await page.locator("details.more > summary").click();
    await page.getByText("For analysts").click();
    await page.getByLabel("Group by (first)").selectOption("channel");
    await page.getByLabel("Filter dimension").selectOption("platform");
    await page.getByLabel("Filter value").selectOption("Android");
    await page.getByRole("checkbox", { name: /Day-30 retention/i }).check();
    await page.getByRole("button", { name: "Run query" }).click();
    await expect(results(page)).toBeFocused();
    await expect(page.locator(".eyebrow")).toContainText("Android");
    await same(() => page.reload());
  });

  test("a damaged or unknown address opens the start screen with no error", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const q = encodeURIComponent(HERO.question);
    for (const bad of ["#nope", "#main", "#q=", "#q=%E0%A4%A", "#%%%", `#q=${q}&meaning=profit`, `#q=${q}&draft=1`, "#q=Day+90+retention+by+channel&without=channel", "#q=Day+90+retention+by+channel&meaning=retention_d30", "#metrics=nope", "#metrics=retention_d90&by=planet", "#metrics=retention_d90&only=channel:Radio"]) {
      await page.goto("about:blank");
      await page.goto("./" + bad);
      await expect(page.locator(".askbox"), bad).toBeVisible();
      await expect(results(page), bad).toBeEmpty();
    }
    expect(errors).toEqual([]);
  });

  test("focus lands on the new content after every press, never on the body", async ({ page }) => {
    await visit(page);
    await page.locator(".example.lead").click();
    await expect(results(page)).toBeFocused();
    await page.locator("[data-metric=retention_d90]").click();
    await expect(results(page)).toBeFocused();
    for (let i = 0; i < 3; i++) { await page.locator("#next-question").click(); await expect(results(page)).toBeFocused(); }
    await page.getByRole("button", { name: "Start over" }).click();
    expect(await seenFocus(page)).toBe("H2");
    await page.goto("./#q=" + encodeURIComponent("What's the weather?"));
    await page.locator("#next-question").click();
    await expect(results(page)).toBeFocused();
  });

  test("the skip link moves focus and leaves the question in the address alone", async ({ page }) => {
    await page.goto("about:blank");
    await page.goto("./#q=" + encodeURIComponent(HERO.question));
    const url = page.url();
    await page.getByRole("link", { name: /Skip to/ }).press("Enter");
    await expect(page.locator("main")).toBeFocused();
    expect(page.url()).toBe(url);
    await expect(page.locator("#clarify")).toBeVisible();
  });

  test("markup in an address is shown as text", async ({ page }) => {
    await page.goto("./#q=" + encodeURIComponent('<img src=x onerror="window.__pwned=1"> retention'));
    await expect(page.locator(".asked")).toContainText("<img src=x");
    await expect(page.locator("main img")).toHaveCount(0);
    await expect(page.locator("footer")).toContainText("a link you share shows your question");
  });
});

test.describe("a no is as clear as a yes (AC-86)", () => {
  const NO = ["What's the weather?", "Which customers are worth paying for?", "churn rate by plan", "Day 90 retention by country", "Day 90 retention excluding Social Ads", "Top 3 channels by day 90 retention", "Compare day 30 and day 90 retention by channel", "Why did retention drop in October?", EXAMPLES[5]!.question, EXAMPLES[6]!.question];
  test("one reason, no evidence button, no And/But/So, no homework, and every button runs", async ({ page }) => {
    for (const q of NO) {
      const url = "./#q=" + encodeURIComponent(q);
      await page.goto(url);
      await expect(page.locator(".asked"), q).toContainText(q);
      await expect(page.locator("#answer .why-not"), q).toHaveCount(1);
      await expect(page.locator("#dig, .abt"), q).toHaveCount(0);
      const text = await results(page).innerText();
      expect(text, q).not.toMatch(/See the evidence|\b(And|But|So) [a-z]/);
      expect(text, q).not.toMatch(/registry|certif|register|define it|governed/i);
      expect(text.replace(q, ""), q).not.toContain("%");
      const buttons = page.locator(".nextq button, .actions button");
      const n = await buttons.count();
      expect(n, q).toBeGreaterThanOrEqual(2);
      expect(n, q).toBeLessThanOrEqual(3);
      for (let i = 0; i < n; i++) {
        await page.goto(url);
        await buttons.nth(i).click();
        await expect(status(page), `${q} -> button ${i + 1}`).toHaveText(/^(Trusted result|Result with caution|Causal question|This question needs a definition)/);
      }
    }
  });
  test("the portfolio's question offers the choice of meaning, then compares the channels", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").fill("Which channels bring customers who stick around?");
    await page.keyboard.press("Enter");
    await page.locator("[data-metric=retention_d90]").click();
    await expect(page.locator(".pp-row")).toHaveCount(2);
    await expect(page.locator("#next-question")).toHaveText(STILL_PAYING);
  });
});

test("opening the evidence adds at most 1,500px at 345px, and says each caution once (AC-89)", async ({ page }) => {
  await page.setViewportSize({ width: 345, height: 740 });
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  for (const hash of [`q=${encodeURIComponent(HERO.question)}&meaning=retention_d30`, `q=${encodeURIComponent(HERO.question)}&meaning=retention_d90`, `q=${encodeURIComponent(HERO.question)}&meaning=paid_retention_d90`, ...[STILL_PAYING, STILL_PLAYING, PAYING_WITHOUT_PASSES, ...EXAMPLES.filter((e) => ["clean", "warning", "causal"].includes(e.expect)).map((e) => e.question)].map((q) => `q=${encodeURIComponent(q)}`)]) {
    await page.goto("about:blank");
    await page.goto("./#" + hash);
    const before = await height();
    await page.locator("#dig > summary").click();
    expect((await height()) - before, hash).toBeLessThanOrEqual(1500);
    if (hash.endsWith("=retention_d90")) {
      await page.locator("#context > summary").click();
      const text = await page.locator("#dig").innerText();
      for (const once of [/2,609/g, /Podcast/g, /pass mix/g, /do not establish/g, /acquired player|acquisition costs/g]) expect(text.match(once), String(once)).toHaveLength(1);
    }
  }
});

test.describe("the third result: the prepaid passes taken out (AC-94)", () => {
  const URL = "./#q=" + encodeURIComponent(PAYING_WITHOUT_PASSES);
  const ROWS = [/^TV Show945 free32%18%16 to 21$/, /^App Store Search1,901 free30%15%14 to 17$/, /^Friend Invite404 free29%14%11 to 18$/, /^Movie Trailer1,156 free26%12%10 to 14$/, /^Social Ads874 free50%10%8 to 12$/, /^Podcast16 freeToo fewToo few$/];
  const shown = async (page: Page) => {
    await expect(page.locator("#answer h2")).toHaveText("Now TV Show beats Social Ads.");
    await expect(page.locator("#passfree tbody tr")).toHaveText(ROWS);
    await expect(page.locator("#answer")).toContainText("45% of Social Ads players bought a pass.");
    await expect(page.locator(".abt")).toHaveText("And a prepaid pass counts as paying. But it counts even if they've quit. So check how they paid, then pick.");
  };

  test("the whole path at 390px, by keyboard alone, with Back and reload", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(page);
    const press = async (selector: string) => {
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        if (await page.locator(selector).evaluate((e) => e === document.activeElement)) return page.keyboard.press("Enter");
      }
      throw new Error(`Tab never reached ${selector}`);
    };
    await press(".example.lead");
    await press("[data-metric=retention_d90]");
    await expect(page.locator("#next-question")).toBeInViewport({ ratio: 1 });
    await press("#next-question");
    await expect(page.locator("#answer h2")).toHaveText("Same players, opposite winner.");
    await expect(page.locator("#next-question")).toBeInViewport({ ratio: 1 });
    await press("#next-question");
    await expect(results(page)).toBeFocused();
    await shown(page);
    await page.reload();
    await shown(page);
    await page.goBack();
    await expect(page.locator("#answer h2")).toHaveText("Same players, opposite winner.");
    await page.goForward();
    await shown(page);
  });

  for (const width of [320, 345, 390, 1280])
    test(`a shared link opens it at ${width}px, with nothing sideways and no accessibility violations`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("about:blank");
      await page.goto(URL);
      await shown(page);
      await openEvidence(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await expect(page.locator("#part-sql pre")).toContainText("plan IN ('Free')");
      await expect(results(page)).toContainText("So the result was built in.");
      await audit(page);
    });
});

test.describe("why questions keep size, record and cause apart (AC-72)", () => {
  const READS: [string, string, string, string][] = [
    ["Why did sign-ups drop in June?", "665", "The lowest month so far.", "And it's down 35 players from May. But chance alone can move it that much. So don't look for a cause yet."],
    ["Why did sign-ups jump in August?", "886", "Not a new high.", "And chance rarely moves it this much. But the numbers don't show why. So find the cause before acting on it."],
    ["Why did sign-ups drop in December?", "733", "Back near the average before November.", "And chance rarely moves it this much. But the numbers don't show why. So find the cause before acting on it."],
  ];
  for (const [q, value, place, story] of READS)
    test(q, async ({ page }) => {
      await page.goto("./#q=" + encodeURIComponent(q));
      await expect(page.locator(".kind-causal .fact-v").first()).toHaveText(value);
      await expect(page.locator("#place")).toHaveText(place);
      await expect(page.locator(".abt")).toHaveText(story);
      await expect(page.locator("#answer")).toContainText("Cause not established");
      for (const width of [320, 345, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await audit(page);
      }
    });
});

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test.describe("is this month unusual? (AC-101)", () => {
  const LABELS = ["", "Well below", "", "", "", "", "", "Well above", "", "Just below", "Well above", "Well below"];
  for (const width of [320, 345, 390, 1280])
    test(`twelve months, each labelled by the written rule, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      for (const [month, verdict] of [["August", "Yes. Look into it."], ["October", "Maybe. It's only a hint."], ["June", "No. Leave it."], ["January", "No earlier month to compare."]] as const) {
        await page.goto("./#q=" + encodeURIComponent(`Why did sign-ups change in ${month}?`));
        const pic = page.locator("#months");
        await expect(pic.getByRole("heading")).toHaveText(`Is ${month} unusual?`);
        await expect(pic.locator(".verdict")).toHaveText(verdict);
        await expect(pic.locator(".mo-label")).toHaveText(LABELS);
        await expect(pic.locator(".asked-for .mo-name")).toHaveText(month.slice(0, 3));
      }
      // What is drawn agrees with the label: a labelled mark's middle is outside its bar, any other is inside. No label is cut off.
      const drawn = await page.locator(".mo-row").evaluateAll((l) => l.map((r) => {
        const [dot, bar, label] = [".mo-dot", ".mo-range", ".mo-label"].map((q) => r.querySelector<HTMLElement>(q));
        const d = dot!.getBoundingClientRect(), b = bar?.getBoundingClientRect(), x = d.left + d.width / 2;
        return { out: !!b && (x < b.left - 0.5 || x > b.right + 0.5), labelled: !!label!.textContent, fits: label!.scrollWidth <= label!.clientWidth, round: getComputedStyle(dot!).borderRadius !== "0px" };
      }));
      expect(drawn).toHaveLength(12);
      for (const d of drawn) expect([d.out, !d.round, d.fits]).toEqual([d.labelled, d.labelled, true]); // the shape changes too, not only the colour
      await page.locator("#months-table > summary").press("Enter");
      const table = page.getByRole("region", { name: "Every month against its range" });
      await expect(table.locator("tbody tr")).toHaveCount(12);
      await expect(table.locator("tbody tr").last()).toHaveText(/December733.+Well below.*Back near the average before November\./);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await audit(page);
    });
});

test.describe("who stays, and who pays? (AC-102)", () => {
  const HASH = "./#q=" + encodeURIComponent(STILL_PAYING);
  const paying = (page: Page) => page.locator("#every-channel .pays .both-value").allInnerTexts();
  for (const width of [320, 345, 390, 1280])
    test(`every channel, both ways, and the switch by keyboard, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(HASH);
      const pic = page.locator("#every-channel");
      const box = page.getByRole("switch", { name: "Leave out prepaid passes" });
      await expect(pic.locator(".both-who")).toHaveText(["TV Show 1,143 players", "App Store Search 2,317 players", "Friend Invite 498 players", "Movie Trailer 1,379 players", "Social Ads 1,593 players", "Podcast 18 players"]);
      await expect(pic.locator(".both > li").last()).toContainText("Too few players to compare.");
      await expect(pic.locator(".both > li").last()).not.toContainText("%");
      await expect(pic.locator(".verdict")).toHaveText(["Most still playing: TV Show.", "Most still paying: Social Ads."]);
      expect(await paying(page)).toEqual(["32% 29 to 35", "30% 28 to 32", "29% 25 to 33", "26% 24 to 28", "50% 47 to 52"]);
      await pic.locator("#both-table > summary").press("Enter");
      await audit(page);

      await box.focus();
      await page.keyboard.press("Space");
      await expect(box).toBeChecked();
      await expect(box).toBeFocused();
      await expect(status(page)).toHaveText("Free players only. Most still playing: TV Show. Most still paying: too close to call.");
      await expect(pic.locator("#both-table")).toHaveAttribute("open", "");
      await expect(pic.locator("#both-table tbody tr").last()).toHaveText("Podcast16Too fewToo fewToo fewToo few");
      const free = await paying(page);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await audit(page);

      // The same numbers as the result that takes the passes out.
      await page.locator("#next-question").click();
      const third = await page.locator("#passfree tbody tr").evaluateAll((l) => l.map((r) => [...r.querySelectorAll("td:last-child b, td:last-child small")].map((e) => e.textContent).join(" ")).filter(Boolean));
      expect([...free].sort()).toEqual([...third].sort());
    });

  test("the switch survives reload and a shared link, and Back leaves in one press", async ({ page, context }) => {
    await visit(page);
    await page.goto(HASH);
    const box = page.locator("#passes-out");
    await box.check();
    expect(page.url()).toContain("passes=out");
    await page.reload();
    await expect(box).toBeChecked();
    const other = await context.newPage();
    await other.goto(page.url());
    await expect(other.locator("#every-channel .verdict").last()).toHaveText("Most still paying: too close to call.");
    await box.uncheck();
    expect(page.url()).not.toContain("passes");
    await page.goBack();
    await expect(page.locator(".askbox")).toBeVisible();
    // It means nothing on any other question.
    await other.goto("about:blank");
    await other.goto("./#q=" + encodeURIComponent(EXAMPLES[1]!.question) + "&passes=out");
    await expect(other.locator(".askbox")).toBeVisible();
  });
});

test.describe("what would a player have to cost? (AC-103)", () => {
  const HASH = `./#q=${encodeURIComponent(HERO.question)}&meaning=retention_d90`;
  const box = (page: Page, c: string) => page.getByRole("textbox", { name: `Your cost per player for ${c}, in dollars` });
  for (const width of [320, 345, 390, 1280])
    test(`the visitor's own costs, by keyboard, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(HASH);
      const cost = page.locator("#cost");
      const verdict = page.locator("#cost-verdict");
      await expect(cost.getByRole("textbox")).toHaveCount(5); // none for the channel with 18 players
      for (const b of await cost.getByRole("textbox").all()) { await expect(b).toHaveValue(""); expect(await b.getAttribute("placeholder")).toBeNull(); }
      await expect(cost).not.toContainText(/\$\d/);
      await expect(cost).toContainText("This data has no costs.");
      await expect(cost).toContainText("Type yours, per player.");
      await expect(cost).toContainText("Cheapest isn't always worth it.This data can't say what players bring in.");
      await expect(cost.locator("li").last()).toHaveText("Podcast 18 playersToo few players to work it out.");
      await audit(page);

      await box(page, "TV Show").focus();
      await page.keyboard.type("6");
      await expect(verdict).toHaveText("Type one more to compare.");
      for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
      await expect(box(page, "Social Ads")).toBeFocused();
      await page.keyboard.type("4");
      await expect(verdict).toHaveText("Your numbers: TV Show wins.");
      await expect(cost.locator("li").first()).toContainText("$9.95 per player kept");
      // The flip is where the page says it is.
      const ads = cost.locator("li").nth(4);
      const limit = Number((await ads.locator(".cost-wins").innerText()).match(/^Wins under \$([\d.]+) a player\.$/)![1]);
      await box(page, "Social Ads").fill((limit - 0.01).toFixed(2));
      await expect(verdict).toHaveText("Your numbers: Social Ads wins.");
      await box(page, "Social Ads").fill((limit + 0.01).toFixed(2));
      await expect(verdict).toHaveText("Your numbers: too close to call.");
      await box(page, "Social Ads").press("Tab");
      await expect(status(page)).toHaveText("Your numbers: too close to call.");

      await box(page, "Friend Invite").fill("4,50");
      await expect(box(page, "Friend Invite")).toHaveAttribute("aria-invalid", "true");
      await expect(cost).toContainText("Type a number, like 4.50.");
      for (const c of ["TV Show", "App Store Search", "Friend Invite", "Movie Trailer", "Social Ads"]) await box(page, c).fill("1,000,000");
      await page.locator("#cost-table > summary").press("Enter");
      await expect(page.locator("#cost-table tbody tr")).toHaveCount(6);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await audit(page);
    });

  test("costs stay out of the address, the record and storage, and a reload starts empty", async ({ page }) => {
    await page.goto(HASH);
    const url = page.url();
    await box(page, "TV Show").fill("7.77");
    await box(page, "Social Ads").fill("0");
    await expect(page.locator("#cost-verdict")).toHaveText("Your numbers: Social Ads wins.");
    await expect(page.locator("#cost li").first()).toContainText("Can't win at these costs.");
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
    await openEvidence(page);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#dl-json").click()]);
    expect(readFileSync(await dl.path(), "utf8")).not.toContain("7.77");
    await page.reload();
    await expect(box(page, "TV Show")).toHaveValue("");
  });

  test("it's there for who stays and who pays by channel, and nowhere else", async ({ page }) => {
    for (const [hash, n] of [[`q=${encodeURIComponent(HERO.question)}&meaning=paid_retention_d90`, 1], [`q=${encodeURIComponent(HERO.question)}&meaning=retention_d30`, 1], ["q=" + encodeURIComponent(STILL_PAYING), 0], ["q=" + encodeURIComponent(PAYING_WITHOUT_PASSES), 0], ["q=" + encodeURIComponent(EXAMPLES[1]!.question), 0], ["q=" + encodeURIComponent(EXAMPLES[2]!.question), 0]] as const) {
      await page.goto("about:blank");
      await page.goto("./#" + hash);
      await expect(page.locator("#answer")).toBeVisible();
      await expect(page.locator("#cost"), hash).toHaveCount(n);
    }
  });
});

test.describe("the first screen says whose demo it is (AC-95)", () => {
  for (const [width, height] of [[345, 740], [390, 844]] as const)
    test(`the line, the case study and the first button all show at ${width}px, and on a shared link`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      const line = page.locator("#byline");
      await visit(page);
      await expect(line).toHaveText("A demo by Jesse Liebman. It shows how the answer changes with what you mean. How I made it");
      await expect(page.locator(".example.lead")).toBeInViewport({ ratio: 1 });
      for (const hash of ["", "#q=" + encodeURIComponent(STILL_PAYING), "#q=" + encodeURIComponent(EXAMPLES[4]!.question)]) {
        await page.goto("about:blank");
        await page.goto("./" + hash);
        await expect(line).toBeInViewport({ ratio: 1 });
        await expect(line.getByRole("link", { name: "How I made it" })).toHaveAttribute("href", "https://jesseliebman.github.io/jesse-liebman-portfolio/case-studies/queryforge/");
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await audit(page);
      }
    });
});

test("the line about whose demo it is takes two lines on every phone, and its link covers nothing (AC-95)", async ({ page }) => {
  for (const width of [320, 345, 375, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await visit(page);
    const got = await page.evaluate(async () => {
      await document.fonts.ready;
      const line = document.querySelector("#byline")!, link = line.querySelector("a")!.getBoundingClientRect();
      const boxes = (n: Node) => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()]; };
      const words = [...boxes(document.querySelector(".made-up")!), ...boxes(line.firstChild!), ...boxes(document.querySelector(".top-inner > a")!)];
      const tops = new Set([...boxes(line.firstChild!), ...boxes(line.querySelector("a")!)].map((r) => Math.round(r.top)).filter((t) => t >= line.getBoundingClientRect().top - 2));
      return { lines: tops.size, covered: words.some((w) => w.left < link.right && w.right > link.left && w.top + 3 < link.bottom && w.bottom - 3 > link.top) };
    });
    expect(got, `${width}px`).toEqual({ lines: 2, covered: false });
    await audit(page);
  }
});

test("each caution on an answer says what it is, in one sentence (AC-96)", async ({ page }) => {
  const cautioned = [`q=${encodeURIComponent(HERO.question)}&meaning=retention_d90`, ...[...EXAMPLES.filter((e) => e.expect === "warning").map((e) => e.question), PAYING_WITHOUT_PASSES].map((q) => "q=" + encodeURIComponent(q))];
  for (const hash of cautioned) {
    await page.goto("about:blank");
    await page.goto("./#" + hash);
    await expect(page.locator(".pill-status"), hash).toHaveText(/^!Result with caution\. [A-Z0-9][^.]+\.$/);
  }
});

/** Say less: one short sentence to a line, and every line fits a phone. The evidence is folded away, and may run on. */
test("nothing on the main path wraps on a phone, and nothing is heavier than a heading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visit(page);
  const look = (at: string) => page.evaluate((where) => {
    const bad: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>("header p, header a, h1, h2, main p, main button, main button strong, main summary, .plain-def, .eyebrow, .abt span, .line, .fact span, .pp-who, .pp-who small, .versus th, .versus b, .versus small")) {
      if (!e.innerText.trim() || !e.checkVisibility() || e.closest(".more-body")) continue;
      const style = getComputedStyle(e);
      if (Number(style.fontWeight) > (/^H\d$/.test(e.tagName) || e.matches(".fact-v, .versus b, .pp-big") ? 650 : 500)) bad.push(`${where} is heavy: ${e.innerText}`);
      // Boxes that hold other lines are measured line by line instead.
      if (e.matches(".eyebrow, .abt, .setup, .option, .pp-who, .passfree tbody th")) continue;
      // Its wording is agreed across the three apps and doesn't fit one line. It gets two, and no more (AC-95).
      const most = e.matches(".byline") ? 2.6 : 1.6;
      const range = document.createRange();
      range.selectNodeContents(e);
      const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
      if (range.getBoundingClientRect().height > line * most) bad.push(`${where} wraps: ${e.innerText}`);
    }
    return bad;
  }, at);
  const bad = await look("start");
  await page.locator(".example.lead").click();
  bad.push(...await look("meanings"));
  for (const m of ["retention_d30", "paid_retention_d90", "retention_d90"]) {
    await page.locator(`[data-metric=${m}]`).click();
    bad.push(...await look(m));
    if (m !== "retention_d90") await page.goBack();
  }
  for (const at of ["both meanings", "without passes", "why"]) { await page.locator("#next-question").click(); bad.push(...await look(at)); }
  expect(bad).toEqual([]);
});

test.describe("it says it's an earlier version (EV-02)", () => {
  for (const width of [320, 345, 390, 1280])
    test(`the label and the link to the current one are on every screen, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      for (const hash of ["", "#q=" + encodeURIComponent(STILL_PAYING), "#q=" + encodeURIComponent("What's the weather?")]) {
        await page.goto("about:blank");
        await page.goto("./" + hash);
        const label = page.locator("header .earlier");
        await expect(label).toHaveText("An earlier version. See the current one");
        await expect(label).toBeInViewport({ ratio: 1 });
        expect((await label.boundingBox())!.height, "one line").toBeLessThan(40);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
        await audit(page);
      }
      await page.getByRole("link", { name: "See the current one" }).click();
      await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/#step=stay$/);
      await expect(page.locator("h2").first()).toHaveText("TV Show players keep playing. Social Ads players keep paying.");
      await page.goBack();
      await expect(page.locator("header .earlier")).toBeVisible();
    });
});
