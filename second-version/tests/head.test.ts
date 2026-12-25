import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync("second-version/index.html", "utf8");
const meta = (name: string) => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1];
const SITE = "https://jesseliebman.github.io/queryforge/second-version/";

describe("AC-92 a shared link says what this is", () => {
  it("has a title, a description, a canonical link, an icon and share tags", () => {
    const title = html.match(/<title>(.*)<\/title>/)![1]!;
    expect(title).toContain("earlier version");
    expect(meta("og:title")).toBe(title);
    expect(meta("og:description")).toBe(meta("description"));
    expect(meta("og:type")).toBe("website");
    expect(meta("og:url")).toBe(SITE);
    expect(meta("og:image")).toBe(`${SITE}share.png`);
    expect(meta("og:image:alt")).toBeTruthy();
    expect(meta("twitter:card")).toBe("summary_large_image");
    expect(html).toContain(`<link rel="canonical" href="${SITE}" />`);
    expect(html).toMatch(/<link rel="icon" [^>]*href="\/icon\.svg"/);
    expect(title + meta("description")).not.toMatch(/\bAI\b|assist|governed/i);
  });
  it("has a share picture of the right size and an icon in the family colours", () => {
    const png = readFileSync("second-version/public/share.png");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(statSync("second-version/public/share.png").size).toBeLessThan(300 * 1024);
    const icon = readFileSync("second-version/public/icon.svg", "utf8");
    expect(icon).toContain("#ffcf1a");
    expect(icon).toContain("#141311");
  });
});
