import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import { build } from "../src/core/build";
import { countAhead, countRange, leaders, shareAhead, shareRange } from "../src/core/chance";
import { openDesk } from "../src/core/desk";
import { draftEmail } from "../src/core/email";
import { intake } from "../src/core/intake";
import { strays } from "../src/core/ledger";
import { mulberry32 } from "../src/core/random";
import type { Results } from "../src/core/types";
import { game } from "../src/launches/game";
import { movie } from "../src/launches/movie";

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

const run = build(game.launch, ["device"]), data = game.data();
let results: Results, movieResults: Results;
beforeAll(async () => {
  const SQL = await initSqlJs(), m = build(movie.launch, ["finish"]);
  results = intake(openDesk(SQL, game.launch, data)(run.paste).csv, run).results;
  movieResults = intake(openDesk(SQL, movie.launch, movie.data())(m.paste).csv, m).results;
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
    for (const l of data.link_clicks!) if (l[4] === 0) clicks.set(String(l[2]), (clicks.get(String(l[2])) ?? 0) + 1);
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
    expect(c.ways.map((w) => w.verdict)).toEqual(["Social ads got the most.", "Creator videos and Social ads are too close to call.", "Email and Creator videos are too close to call. Social ads came last."]);
    expect(c.ways.map((w) => w.bars.findIndex((b) => b.label === c.follow))).toEqual([0, 1, 3]);
  });
  it("names one winner once the gap is bigger than luck", () => {
    const { report } = withRows((r) => set(r, "Email", 320));
    expect(report.compare!.ways[2]!.verdict).toBe("Email did best. Social ads came last.");
    expect(report.leads.find((l) => l.id === "sources")!.what).not.toMatch(/too close/);
  });
  it("drops the twist when the busiest source isn't last", () => {
    const { report } = withRows((r) => set(r, "Social ads", 1500));
    expect(report.compare!.ways.map((w) => w.verdict).join(" ")).not.toMatch(/came last/);
    expect(report.leads.find((l) => l.id === "sources")!.label).toBe("Social ads does best per click");
  });
  it("every draft made from changed numbers still uses only numbers in the report", () => {
    for (const change of [() => {}, (r: Results) => set(r, "Email", 320), (r: Results) => set(r, "Social ads", 1500), (r: Results) => set(r, "Social ads", 950)]) {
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
  it("trailers, in the headline and the email", () => {
    const { report } = withRows((r) => { r.people_by_trailer!.find((x) => x.trailer === "Full trailer")!.people = "260"; }, movieResults, movie);
    expect(report.headline).toMatch(/Neither one clearly/);
    expect([report.headline, report.might, ...report.leads.flatMap((l) => [l.label, l.what]), ...report.grids.map((g) => g.note)].join(" ")).not.toMatch(/more often/);
  });
  it("regions", () => {
    const { report } = withRows((r) => { r.survey_by_region!.find((x) => x.region === "South")!.heard = "255"; }, movieResults, movie);
    expect(report.grids.map((g) => g.title)).toContain("South buys the most tickets. No region has clearly heard of it most.");
  });
});
