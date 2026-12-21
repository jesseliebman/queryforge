// @vitest-environment jsdom
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { EXAMPLES } from "../src/ui/examples";

/**
 * Automated accessibility audit of the rendered UI with axe-core (WCAG 2.0/2.1/2.2 A and AA plus best practices).
 * jsdom has no layout engine, so colour contrast cannot be computed here; contrast is measured separately
 * and recorded in docs/VERIFICATION.md.
 */
const wait = () => new Promise((r) => setTimeout(r, 0));

async function audit(label: string) {
  const res = await axe.run(document, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    rules: { "color-contrast": { enabled: false }, region: { enabled: true } },
  });
  const summary = res.violations.map((v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
  expect(summary, `axe violations in state "${label}"`).toEqual([]);
}

const click = (el: Element | null | undefined) => {
  if (!el) throw new Error("element not found");
  (el as HTMLElement).click();
};
const exampleButtons = () => [...document.querySelectorAll<HTMLButtonElement>("button.example")];

beforeAll(async () => {
  const html = readFileSync("index.html", "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
  document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>/i, "").replace(/<\/html>[\s\S]*$/i, "");
  document.documentElement.lang = "en";
  await import("../src/ui/main");
});

describe("axe audit of every UI state", () => {
  it("initial state", async () => {
    await audit("initial");
  });

  it("manual builder and registry panels open", async () => {
    document.querySelectorAll("details").forEach((d) => (d.open = true));
    await audit("panels open");
    document.querySelectorAll("details").forEach((d) => (d.open = false));
  });

  for (let i = 0; i < EXAMPLES.length; i++) {
    it(`example ${i + 1}: ${EXAMPLES[i]!.question}`, async () => {
      click(exampleButtons()[i]);
      await wait();
      await audit(EXAMPLES[i]!.question);
    });
  }

  it("draft override result", async () => {
    click(exampleButtons()[5]);
    click([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Run anyway")));
    await wait();
    await audit("draft override");
  });

  it("manual query result", async () => {
    document.querySelectorAll<HTMLInputElement>("input[name=metric]").forEach((c) => (c.checked = c.value === "aov"));
    const dim1 = document.getElementById("dim1") as HTMLSelectElement;
    dim1.value = "channel";
    click([...document.querySelectorAll("button")].find((b) => b.textContent === "Run query"));
    await wait();
    await audit("manual");
  });
});

describe("structural expectations", () => {
  it("has a skip link, a single h1, and a main landmark", () => {
    expect(document.querySelector('a.skip[href="#main"]')).not.toBeNull();
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelectorAll("main")).toHaveLength(1);
  });
  it("announces results through a polite live region", () => {
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();
  });
  it("every form control has an accessible name", () => {
    for (const c of document.querySelectorAll("input, select, textarea")) {
      const named = c.getAttribute("aria-label") || c.id && document.querySelector(`label[for="${c.id}"]`) || c.closest("label");
      expect(named, c.outerHTML).toBeTruthy();
    }
  });
});

describe("screen-reader announcements and focus", () => {
  const status = () => document.querySelector<HTMLElement>('[role="status"].sr')!;
  it("announces a concise summary instead of re-reading the whole result", () => {
    click(exampleButtons()[0]);
    expect(status().textContent).toMatch(/Trusted result: all \d+ checks passed\. 4 rows returned\./);
    expect(document.querySelector('section[aria-label="Results"] [aria-live]')).toBeNull();
  });
  it("announces refusals and blocks", () => {
    click(exampleButtons()[6]);
    expect(status().textContent).toMatch(/^Not answered:/);
    click(exampleButtons()[4]);
    expect(status().textContent).toMatch(/^Blocked:/);
  });
  it("moves focus to the results region after the draft override re-renders the card", () => {
    click(exampleButtons()[5]);
    click([...document.querySelectorAll("button")].find((b) => b.textContent?.includes("Run anyway")));
    expect(document.activeElement).toBe(document.querySelector('section[aria-label="Results"]'));
  });
  it("table has a caption and column headers", () => {
    click(exampleButtons()[0]);
    expect(document.querySelector("table caption")?.textContent).toBeTruthy();
    expect(document.querySelectorAll("table th[scope=col]").length).toBeGreaterThan(0);
  });
});
