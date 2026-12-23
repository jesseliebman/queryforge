import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { EXAMPLES } from "../src/ui/examples";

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

/** Every test here runs without the tour, which has tests of its own. */
async function visit(page: Page) { await page.goto("/"); }

test.beforeEach(async ({ page }) => {
  await visit(page);
  // The long tail of examples lives under "More questions"; keep it open so every example is reachable.
  await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.more").forEach((d) => (d.open = true)));
});

async function openEvidence(page: Page) {
  if ((await page.locator("#dig").getAttribute("open")) === null) await page.locator("#dig > summary").click();
  if ((await page.locator("#evidence").getAttribute("open")) === null) await page.locator("#evidence > summary").click();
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
    await expect(clarify).toContainText(/Still playing 90 days/);
    await expect(clarify).toContainText(/Still a paying player 90 days after joining/);

    // 3. Choose "active at day 90".
    await clarify.getByRole("button", { name: /^Still playing 90 days after joining/ }).click();
    await expect(results(page)).toBeFocused();
    await expect(status(page)).toHaveText(/^Result with caution:/);
    await expect(results(page)).toContainText(/you chose this definition/i);

    // 4. Level 1: the answer. Finding, numbers, caution and next decision are visible without opening anything.
    const answer = page.locator("#answer");
    await expect(page.locator("#dig")).not.toHaveAttribute("open", "");
    await expect(page.locator("#context")).toBeHidden(); // nothing but the answer until asked
    await expect(answer.getByRole("heading", { level: 2 })).toHaveText("TV Show players are far more likely to stick around than Social Ads players.");
    // The comparison is people out of ten, with the exact rate beside it.
    await expect(answer.locator(".pp-row.lead svg.on")).toHaveCount(6);
    await expect(answer.locator(".pp-row.lag svg.on")).toHaveCount(3);
    await expect(answer.locator(".pp-row.lead")).toContainText("60%");
    await expect(answer.locator(".pp-row.lag")).toContainText("34%");
    await expect(answer).toContainText("Result with caution");
    // The story: and / but / so.
    await expect(answer.locator(".abt")).toHaveText("And Free and Season Pass players both show it. But we do not know what it cost to bring each player in. So find out the cost before moving any money.");
    await expect(answer).not.toContainText(/high confidence/i);
    // Two takeaways and three proportionate steps, visible without opening anything.
    const bands = page.locator(".bands");
    await expect(bands.getByRole("region", { name: "What holds up" })).toContainText(/63% vs 35%/);
    await expect(bands.getByRole("region", { name: "What holds up" })).toContainText(/60% vs 34%/);
    await expect(bands.getByRole("region", { name: "What is still open" })).toContainText(/worth more money, or did it just reach people/);
    const steps = page.locator(".steps3 .stepc");
    await expect(steps).toHaveCount(3);
    await expect(steps.nth(0)).toContainText("Find out what each player cost");
    await expect(steps.nth(1)).toContainText(/2,609 recent sign-ups \(27%\)/);
    await expect(steps.nth(2)).toContainText(/before proposing a controlled budget test/);
    await expect(page.locator(".steps3")).not.toContainText(/small shift/i);
    // The depth is one step away: the next decision, the three separate indicators and the evidence.
    await page.locator("#dig > summary").click();
    await expect(page.locator("#dig")).toContainText(/Next decision\. Investigate whether the leading group's advantage holds/);
    for (const t of ["Measurement", "Comparability", "Decision readiness"]) await expect(page.locator("#dig .ind-t", { hasText: t })).toBeVisible();
    await expect(page.locator("#dig .ind-v", { hasText: "Not yet" })).toBeVisible();

    // 5. Level 2: every caution is visible as a line; the reason is behind an expander.
    const context = page.locator("#context");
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
    await expect(page.locator("#evidence")).not.toHaveAttribute("open", "");
    await page.locator("#evidence > summary").click();
    await expect(page.locator("#evidence")).toHaveAttribute("open", "");
    const table = page.locator("#evidence table").first();
    await expect(table).toBeVisible();
    await expect(page.locator("#evidence")).toContainText(/Recent players not counted/);
    await expect(page.locator("#evidence")).toContainText(/Wilson score/);
    await expect(page.locator("#evidence")).toContainText(/Cohort composition/);

    // 6b. The previous layout is still there for comparison, with the four-part brief and the same numbers.
    await page.getByRole("button", { name: /Full detail/ }).click();
    const brief = page.locator("#brief");
    for (const h of ["What the data establishes", "What it does not establish", "Decision it can inform", "Evidence that would improve the decision"]) await expect(brief.getByRole("heading", { name: h })).toBeVisible();
    await expect(brief).toContainText(/does not justify reallocating acquisition budget/);
    await expect(brief).toContainText(/Podcast \(n=\d+\)/);
    await page.getByRole("button", { name: "Executive" }).click();
    await openEvidence(page);

    // 6. Export the audit record and check it against what is on screen.
    await expect(page.locator("#evidence")).toHaveAttribute("open", "");
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download audit record \(JSON\)/ }).click()]);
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
    const [dl2] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download readable version/ }).click()]);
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

    // From the question box: Ask button, the three question chips, then the first definition.
    for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
    await page.keyboard.press("Tab"); // the second one, day 90 active
    await expect(page.getByRole("button", { name: /^Still playing 90 days after joining/ })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(results(page)).toBeFocused();
    await expect(page.locator("#answer")).toBeVisible();

    // Level 3 opens with the keyboard, then the audit download is reachable by Tab alone.
    await page.locator("#dig > summary").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#dig")).toHaveAttribute("open", "");
    const summary = page.locator("#evidence > summary");
    let onSummary = false;
    for (let i = 0; i < 60 && !onSummary; i++) {
      await page.keyboard.press("Tab");
      onSummary = await summary.evaluate((el) => el === document.activeElement);
    }
    expect(onSummary, "the evidence disclosure should be reachable by Tab").toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.locator("#evidence")).toHaveAttribute("open", "");
    const target = page.getByRole("button", { name: /Download audit record \(JSON\)/ });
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
    await expect(results(page)).toContainText(/Day-30 retention/);
  });

  test("the draft-metric override is reachable by keyboard and moves focus to Results", async ({ page }) => {
    await example(page, EXAMPLES[6]!.question).click();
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

test.describe("what a visitor sees for each kind of question (AC-44)", () => {
  for (const ex of EXAMPLES) {
    test(`${ex.expect}: ${ex.question}`, async ({ page }) => {
      await example(page, ex.question).click();
      const s = status(page);
      if (ex.expect === "refused") {
        await expect(s).toHaveText(/^Not answered:/);
        await expect(results(page).locator("table")).toHaveCount(0);
        await expect(results(page)).toContainText(/Day-90 retention/); // suggestions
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
        for (const h of ["What we know", "What we don't know", "What would establish causality"]) await expect(page.locator("#causal").getByRole("heading", { name: h })).toBeVisible();
        await expect(page.locator("#examine").getByRole("heading", { name: "What we can examine now" })).toBeVisible();
        await expect(results(page).locator("#answer .finding")).toHaveText("The data shows what changed, not why.");
        await expect(results(page)).toContainText(/Cause not established/);
        await expect(results(page).locator("li", { hasText: "Timing and baseline" })).toBeVisible();
        await expect(page.getByRole("button", { name: /Download audit record \(JSON\)/ })).toBeVisible();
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
        await expect(page.getByRole("button", { name: /Download readable version/ })).toBeVisible();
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
    await visit(page);
    await page.getByRole("textbox").first().fill("Day 90 retention by country");
    await page.keyboard.press("Enter");
    const results = page.getByRole("region", { name: "Results" });
    await expect(results).toContainText("“country” is not in this data");
    await expect(results).not.toContainText("%");
    await expect(results).not.toContainText("Trusted result");
  });
  test("a blocked cut explains the governed reason", async ({ page }) => {
    await example(page, EXAMPLES[5]!.question).click();
    await expect(results(page)).toContainText(/pay up front/);
  });

  test("a causal question never claims a cause and the examinations use real numbers", async ({ page }) => {
    await example(page, EXAMPLES[4]!.question).click();
    await page.locator("#dig > summary").click();
    const text = await results(page).innerText();
    expect(text).not.toMatch(/(was|were|is) caused by|proves/i);
    expect(text).toMatch(/Social Ads\) was [\d,]+ in November 2025, against [\d,]+ in October 2025/);
    expect(text).toMatch(/Season Passes were \d+% of Social Ads sign-ups in October 2025 and \d+% in November 2025/);
    await results(page).getByText("Query behind this").first().click();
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

  test("the evidence keeps its state when the reading view is toggled, and opens when coming back from full detail", async ({ page }) => {
    await example(page, EXAMPLES[1]!.question).click();
    // Open the evidence panel and the evidence inside it, go to the full-detail layout and back: still open.
    await page.locator("#dig > summary").click();
    await page.locator("#evidence > summary").click();
    await page.getByRole("button", { name: /Full detail/ }).click();
    await page.getByRole("button", { name: "Executive" }).click();
    await expect(page.locator("#dig")).toHaveAttribute("open", "");
    await expect(page.locator("#evidence")).toHaveAttribute("open", "");
    // Full detail shows everything, so coming back from it must not hide that detail: open the panel only, then round-trip.
    await page.locator("#evidence > summary").click();
    await expect(page.locator("#evidence")).not.toHaveAttribute("open", "");
    await page.getByRole("button", { name: /Full detail/ }).click();
    await page.getByRole("button", { name: "Executive" }).click();
    await expect(page.locator("#dig")).toHaveAttribute("open", "");
    await expect(page.locator("#evidence")).toHaveAttribute("open", "");
    // A new question starts closed again.
    await example(page, EXAMPLES[3]!.question).click();
    await expect(page.locator("#dig")).not.toHaveAttribute("open", "");
  });

  test("every kind of question has the same frame: finding, story, two takeaways, three steps, the evidence (AC-69)", async ({ page }) => {
    for (const ex of EXAMPLES) {
      await example(page, ex.question).click();
      if (ex.expect === "clarify") {
        await page.getByRole("button", { name: /^Still playing 90 days after joining/ }).click();
      }
      const where = `${ex.expect}: ${ex.question}`;
      const answer = page.locator("#answer");
      await expect(answer.getByRole("heading", { level: 2 }), where).not.toBeEmpty();
      await expect(answer.locator(".abt"), where).toContainText(/^And .+But .+So .+/);
      await expect(page.locator(".bands > section"), where).toHaveCount(2);
      await expect(page.locator(".steps3 .stepc"), where).toHaveCount(3);
      await expect(page.locator("#dig > summary"), where).toHaveText(/^See the evidence behind this answer/);
      // Same order on the page: answer, takeaways, steps, the evidence.
      const order = await page.evaluate(() => ["#answer", ".bands", ".steps-wrap", "#dig"].map((q) => document.querySelector(q)!.getBoundingClientRect().top));
      expect(order, where).toEqual([...order].sort((a, b) => a - b));
      for (const el of await page.locator(".stepc").allInnerTexts()) expect(el, where).not.toMatch(/\{|\(\)|undefined/);
    }
  });

  test("the manual builder produces a checked result", async ({ page }) => {
    await page.getByText(/Build a query manually/i).first().click();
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
        await page.getByRole("button", { name: /^Still playing 90 days after joining/ }).click();
        await audit(page); // radio checked, button enabled
        await audit(page);
        await openEvidence(page);
        await page.locator("#context summary").evaluateAll((l) => l.forEach((x) => x.parentElement?.setAttribute("open", "")));
        await audit(page); // evidence and every explanation open
        await page.getByRole("button", { name: /Full detail/ }).click();
        await audit(page); // previous layout
        await page.getByRole("button", { name: "Executive" }).click();
      }
    }
    await example(page, EXAMPLES[6]!.question).click();
    await page.getByRole("button", { name: "Run anyway with draft metric" }).click();
    await audit(page);
  });
});

test.describe("reflow (AC-49)", () => {
  for (const width of [320, 375]) {
    test(`with the evidence open at ${width}px, every table can be reached and scrolled by keyboard`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await visit(page);
      await page.locator(".example.lead").click();
      await page.getByRole("button", { name: /^Still playing 90 days after joining/ }).click();
      await openEvidence(page);
      const table = page.getByRole("region", { name: "Query result" });
      await table.focus();
      await page.keyboard.press("ArrowRight");
      await expect.poll(() => table.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
      await audit(page);
    });
    test(`no horizontal page scroll at ${width}px, including the widest result`, async ({ page }) => {
      await page.setViewportSize({ width, height: 700 });
      await visit(page);
      await page.evaluate(() => document.querySelectorAll<HTMLDetailsElement>("details.more").forEach((d) => (d.open = true)));
      const check = async (label: string) => {
        const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        const wide = sw <= cw ? [] : await page.evaluate((limit) => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > limit + 0.5).slice(0, 6).map((e) => `${e.tagName.toLowerCase()}.${e.className} right=${Math.round(e.getBoundingClientRect().right)}`), cw);
        expect(sw, `${label} at ${width}px; wider than the screen: ${wide.join(" | ")}`).toBeLessThanOrEqual(cw);
      };
      await check("initial");
      for (const ex of EXAMPLES) {
        await example(page, ex.question).click();
        await check(ex.question);
        if (ex.expect === "clarify") {
          await page.getByRole("button", { name: /^Still playing 90 days after joining/ }).click();
          await check("chosen result");
          await openEvidence(page);
          await check("chosen result with the evidence open");
          await page.getByRole("button", { name: /Full detail/ }).click();
          await check("previous layout");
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
    await expect(page.locator("header")).toContainText("Moosetail Media and its numbers are made up.");
    await expect(page.locator("footer")).toContainText(/rule-based, not an LLM/);
    await expect(page.locator("footer")).toContainText(/synthetic/i);
  });
});

test.describe("a first-time visitor always knows what to press (AC-78, AC-79)", () => {
  for (const [width, height] of [[1280, 720], [390, 760]] as const)
    test(`the three questions run on yellow buttons alone, and every press shows its result, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await visit(page);
      const lead = page.locator(".example.lead");
      await expect(lead).toBeInViewport({ ratio: 1 });
      await lead.click();
      await expect(page.locator("#clarify h2")).toBeInViewport({ ratio: 1 });
      await expect(page.locator("#clarify button").first()).toBeInViewport({ ratio: 1 });
      await page.getByRole("button", { name: /^Still playing 90 days after joining/ }).click();
      await expect(page.locator("#answer h2")).toBeInViewport({ ratio: 1 });
      for (let i = 0; i < 2; i++) { await page.locator("#next-question").click(); await expect(page.locator("#answer h2")).toBeInViewport({ ratio: 1 }); }
      await expect(page.getByRole("link", { name: "Read how I built this" })).toHaveAttribute("href", /case-studies\/queryforge\/$/);
      await page.getByRole("button", { name: "Try another scenario" }).press("Enter");
      await expect(page.locator(".more-body button").first()).toBeFocused();
      await expect(page.locator(".more-body button").first()).toBeInViewport({ ratio: 1 });
    });

  test("a cause question it cannot take explains itself and offers a next step (AC-83)", async ({ page }) => {
    await page.getByLabel("Ask a question about the data").fill("Why did retention drop in October?");
    await page.keyboard.press("Enter");
    await expect(page.locator("#answer")).toContainText("not retention");
    await expect(page.locator(".steps3 .stepc")).toHaveCount(3);
    await expect(page.locator("#next-question")).toBeVisible();
    await audit(page);
  });

  for (const width of [320, 375])
    test(`no sideways scroll at ${width}px on any kind of answer`, async ({ page }) => {
      await page.setViewportSize({ width, height: 667 });
      for (const ex of EXAMPLES) {
        await page.getByLabel("Ask a question about the data").fill(ex.question);
        await page.keyboard.press("Enter");
        if (ex.choose) await page.locator(`#clarify [data-metric=${ex.choose}]`).click();
        await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), ex.question).toBeLessThanOrEqual(0);
      }
    });

  test("Ask works with an empty box, and opening More brings it into view", async ({ page }) => {
    await visit(page);
    await page.getByRole("button", { name: "Get an answer", exact: true }).click();
    await expect(page.locator("#clarify")).toBeVisible();
    await page.locator("details.more > summary").click();
    await expect(page.locator(".more-body button").first()).toBeInViewport({ ratio: 1 });
  });
});
