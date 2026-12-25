import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "../src/core/build";
import { countAhead, countRange, leaders, perDollarAhead, shareAhead, shareRange } from "../src/core/chance";
import { openDesk } from "../src/core/desk";
import { draftEmail } from "../src/core/email";
import { intake } from "../src/core/intake";
import { strays } from "../src/core/ledger";
import { mulberry32 } from "../src/core/random";
import type { Results } from "../src/core/types";
import { game } from "../src/launches/game";
import { adsDrill } from "../src/launches/game-ads";
import { filesFor, makeFile, takeFile } from "../src/core/files";
import { pilot } from "../src/launches/pilot";

describe("how far luck could move a number", () => {
  it("matches published values for Wilson's range", () => {
    // 10 of 100 and 0 of 10: standard worked examples, to three places.
    expect(shareRange(10, 100).low).toBeCloseTo(0.055, 3); expect(shareRange(10, 100).high).toBeCloseTo(0.174, 3);
    expect(shareRange(0, 10).low).toBe(0); expect(shareRange(0, 10).high).toBeCloseTo(0.278, 3);
    expect(countRange(100)).toEqual({ low: 80.4, high: 119.6 });
  });
  it("refuses a share that can't be one", () => { for (const [a, b] of [[1, 0], [5, 4], [-1, 4]] as const) expect(() => shareRange(a, b)).toThrow(); });
  it("calls a lead between two equal groups about 1 time in 20", () => {
    const rnd = mulberry32(7), draw = (n: number) => { let k = 0; for (let i = 0; i < n; i++) if (rnd() < 0.36) k++; return k; };
    let called = 0; const runs = 3000;
    for (let i = 0; i < runs; i++) { const a = { part: draw(600), all: 600 }, b = { part: draw(1200), all: 1200 }; if (shareAhead(a, b) || shareAhead(b, a)) called++; }
    expect(called / runs).toBeGreaterThan(0.035); expect(called / runs).toBeLessThan(0.065);
  });
  it("sits right on its line", () => {
    expect(shareAhead({ part: 248, all: 621 }, { part: 439, all: 1242 })).toBe(false); // 40 against 35
    expect(shareAhead({ part: 252, all: 621 }, { part: 439, all: 1242 })).toBe(true);
    expect(shareAhead({ part: 5, all: 10 }, { part: 5, all: 10 })).toBe(false);
    expect([countAhead(439, 412), countAhead(470, 412)]).toEqual([false, false]); expect(countAhead(472, 412)).toBe(true);
    expect(leaders([10, 9, 4], (a, b) => a - b > 2)).toEqual([10, 9]);
  });
});

const run = build(game.launch, ["device", "ads"]), data = game.data();
let results: Results, pilotResults: Results;
beforeAll(async () => {
  const SQL = await initSqlJs(), m = build(pilot.launch), rows = pilot.data();
  results = intake(openDesk(SQL, game.launch, data)(run.paste).csv, run).results;
  pilotResults = { ...intake(openDesk(SQL, pilot.launch, rows)(m.paste).csv, m).results, ...Object.fromEntries(filesFor(pilot.launch, []).map((t) => [t.name, takeFile(t, makeFile(t, rows[t.name]!, pilot.launch.window), pilot.launch.window).rows])) };
});
/** The report after somebody's numbers are changed. */
const withRows = (change: (r: Results) => void, from = results, kit = game) => { const r = structuredClone(from); change(r); return kit.report(r); };
const set = (r: Results, source: string, people: number, clicks?: number) => {
  r.people_by_source!.find((x) => x.source === source)!.people = String(people);
  if (clicks) r.link_clicks_by_channel!.find((x) => x.channel === source)!.clicks = String(clicks);
};

describe("which source is best, counted three ways", () => {
  it("draws numbers counted straight from the made-up rows, without SQL", () => {
    const { ledger, report } = game.report(results), clicks = new Map<string, number>();
    for (const l of data.link_clicks!) if (l[5] === 0) clicks.set(String(l[2]), (clicks.get(String(l[2])) ?? 0) + 1);
    const [links, people, rate] = report.compare!.ways;
    expect(links!.bars.map((b) => [b.label, ledger.get(b.entry).value])).toEqual([...clicks].sort((a, b) => b[1] - a[1]));
    for (const b of rate!.bars) expect(ledger.get(b.entry).value).toBeCloseTo((ledger.get(people!.bars.find((p) => p.label === b.label)!.entry).value / clicks.get(b.label)!) * 100, 10);
    for (const w of report.compare!.ways) for (const b of w.bars) {
      const e = ledger.get(b.entry);
      expect(e.range!.low).toBeLessThan(e.value); expect(e.range!.high).toBeGreaterThan(e.value);
    }
  });
  it("goes from an obvious winner to last place, and won't pick between two that are close", () => {
    const c = game.report(results).report.compare!;
    expect(c.follow).toBe("Social ads");
    expect(c.ways.map((w) => w.verdict)).toEqual(["Social ads got the most.", "Creator videos and Social ads are too close to call.", "Email did best. Social ads came last."]);
    expect(c.ways.map((w) => w.bars.findIndex((b) => b.label === c.follow))).toEqual([0, 1, 4]);
  });
  it("stops naming a winner once luck could explain the gap", () => {
    expect(game.report(results).report.leads.find((l) => l.id === "sources")!.what).not.toMatch(/too close/);
    const { report } = withRows((r) => set(r, "Email", 185));
    expect(report.compare!.ways[2]!.verdict).toBe("Email and Creator videos are too close to call. Social ads came last.");
    expect(report.leads.find((l) => l.id === "sources")!.what).toMatch(/too close/);
  });
  it("drops the twist when the busiest source isn't last", () => {
    const { report } = withRows((r) => set(r, "Social ads", 1500));
    expect(report.compare!.ways.map((w) => w.verdict).join(" ")).not.toMatch(/came last/);
    expect(report.leads.find((l) => l.id === "sources")!.label).toBe("Social ads does best per click");
  });
  it("every draft made from changed numbers still uses only numbers in the report", () => {
    for (const change of [() => {}, (r: Results) => set(r, "Email", 185), (r: Results) => set(r, "Social ads", 1500), (r: Results) => set(r, "Social ads", 950)]) {
      const { report, ledger } = withRows(change);
      for (const l of report.leads) expect(strays(draftEmail(game, report, l.id).body, ledger, ["100"]), l.what).toEqual([]);
    }
  });
});

describe("no claim from a gap luck could make", () => {
  it("devices", () => {
    const { report } = withRows((r) => { const by = (d: string) => r.people_by_device!.find((x) => x.device === d)!; Object.assign(by("Computer"), { visitors: "200", people: "40" }); Object.assign(by("Tablet"), { visitors: "200", people: "38" }); });
    expect(report.grids[0]!.title).toBe("Most people visit on a phone. No device clearly does better.");
    expect(report.leads.map((l) => l.id)).not.toContain("device");
  });
  it("the biggest device isn't said to click through most when luck could explain it", () => {
    const by = (r: Results, d: string) => r.people_by_device!.find((x) => x.device === d)!;
    const { report } = withRows((r) => { Object.assign(by(r, "Phone"), { people: "1800" }); Object.assign(by(r, "Computer"), { people: "700" }); Object.assign(by(r, "Tablet"), { people: "100" }); });
    expect(report.grids[0]!.title).toBe("Most people visit on a phone. No device clearly does better.");
  });
  it("a device isn't named when it beats the biggest one but not the next one", () => {
    const { report } = withRows((r) => Object.assign(r.people_by_device!.find((x) => x.device === "Tablet")!, { people: "178" }));
    expect(report.grids[0]!.title).toBe("Most people visit on a phone. No device clearly does better.");
    expect(report.leads.map((l) => l.id)).not.toContain("device");
  });
  it("the pilot's channels", () => {
    expect(pilot.report(pilotResults).report.grids[1]!.title).toBe("The biggest group comes from Social ads. Email does better per person.");
    // The same people from email, with fewer going on to a store: ahead of the next one, but not by enough.
    const { report } = withRows((r) => { let cut = 14; for (const x of r.level_by_channel!) if (x.channel === "Email") while (cut && Number(x.went)) { x.went = String(Number(x.went) - 1); cut--; } }, pilotResults, pilot);
    expect(report.grids[1]!.title).toMatch(/^The biggest group comes from Social ads\. .*Email.* are too close to call per person\.$/);
  });
  it("what an ad costs", () => {
    expect(perDollarAhead({ part: 40, all: 400 }, { part: 35, all: 400 })).toBe(false);
    expect(perDollarAhead({ part: 400, all: 4000 }, { part: 300, all: 4000 })).toBe(true);
    expect(adsDrill.make(results, adsDrill.start).headline).toMatch(/costs least/);
    const social = adsDrill.make(results, { ...adsDrill.start, only: "Social ads", from: "2026-03-16" });
    expect(social.headline).not.toMatch(/costs least/);
    expect(social.might).toMatch(/too close to call/);
  });
});

describe("what the words say is what was counted", () => {
  const people = (rows: { [k: string]: unknown[][] }, device: string, name: string) => new Set(rows.site_events!.filter((e) => e[5] === device && (name === "any" || e[3] === name)).map((e) => e[1])).size;
  it("more people go to a store from a phone, so the computer's lead is said as how often", () => {
    const { report } = game.report(results), rows = data as unknown as { [k: string]: unknown[][] };
    expect(people(rows, "Phone", "store_click")).toBeGreaterThan(people(rows, "Computer", "store_click"));
    expect(people(rows, "Phone", "any")).toBeGreaterThan(people(rows, "Computer", "any") + people(rows, "Tablet", "any"));
    expect(report.grids[0]!.title).toBe("Most people visit on a phone. People on a computer click through more often.");
  });
  it("a group under half is the biggest group, never most", () => {
    const { ledger, report } = pilot.report(pilotResults);
    expect(ledger.get("from.social_ads.started").value / ledger.get("all.started").value).toBeLessThan(0.5);
    expect(report.grids[1]!.title).not.toMatch(/\bmost (come|people)/i);
  });
  it("the pilot's headline names its week, because three weeks give another number", () => {
    const { ledger, report } = pilot.report(pilotResults);
    expect(ledger.get("week3.rate").text).not.toBe(ledger.get("all.rate").text);
    expect(report.headline).toBe(`Last week, ${ledger.get("week3.rate").text} out of 100 people who started the free level went on to a store.`);
  });
  it("the email about sources gives the same advice as the picture, and neither calls the gap a cause", () => {
    for (const change of [() => {}, (r: Results) => set(r, "Social ads", 1500), (r: Results) => set(r, "Email", 185)]) {
      const { report } = withRows(change), rate = report.compare!.ways[2]!, lead = report.leads.find((l) => l.id === "sources")!;
      for (const text of [rate.then, lead.what]) expect(text).toContain("a gap, not a cause");
      const last = /came last/.test(rate.verdict);
      expect(lead.next).toMatch(last ? /^Find out why before anyone puts more into Social ads\.$/ : /^Look at Social ads first\.$/);
      expect(rate.then).toMatch(last ? /look hard at Social ads/ : /look at Social ads first/);
    }
  });
  it("the email counts are compared the way the numbers fall", () => {
    const title = (clicked: string) => withRows((r) => { r.email_by_campaign!.forEach((x, i) => { x.clicked = i ? "0" : clicked; }); }).report.grids.at(-1)!.title;
    expect(title("900")).toBe("The email system counts more clicks than our link tracking does");
    expect(title("100")).toBe("The email system and our link tracking count clicks differently");
    expect(game.report(results).report.grids.at(-1)!.note).toMatch(/can include security scanners/);
  });
  it("a cost names what is in it", () => {
    const { ledger, report } = pilot.report(pilotResults);
    expect(report.inside!.columns.at(-1)).toBe("Ads and Skyhoof, per store visitor");
    expect(ledger.get("week3.each").label).toMatch(/our ad spend and Skyhoof's cost/);
  });
});
