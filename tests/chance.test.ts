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
    // Only the ads have a cost, so nothing here says where to put money.
    expect([c.title, ...c.ways.map((w) => w.then)].join(" ")).not.toMatch(/put more|put in more/i);
    expect(c.ways[2]!.then).toBe("Look closer at Social ads first. This leaves out cost, which we only have for the ads. Each source reaches different people, so this is a gap, not a cause.");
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
    // The biggest group can also be ahead by luck alone.
    const near = withRows((r) => { const by = (d: string) => r.people_by_device!.find((x) => x.device === d)!; Object.assign(by("Phone"), { visitors: "300", people: "63" }); Object.assign(by("Computer"), { visitors: "200", people: "40" }); Object.assign(by("Tablet"), { visitors: "200", people: "38" }); }).report;
    expect(near.grids[0]!.title).toBe("Most people visit on a phone. No device clearly does better.");
  });
  it("the pilot's weeks", () => {
    const starts = (n: number) => withRows((r) => { let left = n; for (const x of r.level_by_channel!) if (x.day! > "2026-05-17") { x.started = "0"; if (left) { x.started = String(left); left = 0; } } let day = n; for (const x of r.starts_by_day!) if (x.day! > "2026-05-17") { x.people = String(day); day = 0; } }, pilotResults, pilot).report.grids[0]!.title;
    // 767 the week before: luck reaches from 693 to 845.
    expect([starts(845), starts(846), starts(693), starts(692)]).toEqual(["About as many people started last week as the week before", "More people started last week", "About as many people started last week as the week before", "Fewer people started last week"]);
  });
  it("the biggest device isn't said to click through most when luck could explain it", () => {
    const by = (r: Results, d: string) => r.people_by_device!.find((x) => x.device === d)!;
    const { report } = withRows((r) => { Object.assign(by(r, "Phone"), { people: "1800" }); Object.assign(by(r, "Computer"), { people: "700" }); Object.assign(by(r, "Tablet"), { people: "100" }); });
    expect(report.grids[0]!.title).toBe("Most people visit on a phone. No device clearly does better.");
  });
  it("the pilot's channels", () => {
    expect(pilot.report(pilotResults).report.grids[1]!.title).toBe("Over all three weeks, Social ads brought the most people. People from Email went to a store more often.");
    // The same people from email, with fewer going on to a store: ahead of the next one, but not by enough.
    const { report } = withRows((r) => { let cut = 14; for (const x of r.level_by_channel!) if (x.channel === "Email") while (cut && Number(x.went)) { x.went = String(Number(x.went) - 1); cut--; } }, pilotResults, pilot);
    expect(report.grids[1]!.title).toMatch(/^Over all three weeks, Social ads brought the most people\. .*Email.* are too close to call per person\.$/);
  });
  it("what an ad costs", () => {
    expect(perDollarAhead({ part: 40, all: 400 }, { part: 35, all: 400 })).toBe(false);
    expect(perDollarAhead({ part: 400, all: 4000 }, { part: 300, all: 4000 })).toBe(true);
    expect(adsDrill.make(results, adsDrill.start).headline).toMatch(/costs least/);
    const social = adsDrill.make(results, { ...adsDrill.start, only: "Social ads", from: "2026-03-16" });
    expect(social.headline).not.toMatch(/costs least/);
    expect(social.might).toMatch(/too close to call/);
  });
  it("an ad is called cheapest only if it beats every other ad with a cost, small ones and links with no campaign included", () => {
    const all = game.launch.window, days = [...new Set(results.spend_by_ad!.map((r) => r.day!))].sort();
    expect([days[0], days.at(-1)]).toEqual([all.start, all.end]);
    let called = 0;
    for (const [i, from] of days.entries()) for (const to of days.slice(i)) for (const only of adsDrill.only) for (const by of ["Campaign", "Ad"]) {
      const { headline } = adsDrill.make(results, { from, to, only, by }), best = headline.match(/^(.*) costs least/)?.[1];
      if (!best) continue;
      called++;
      const key = by === "Ad" ? "ad" : "campaign", inside = (r: Record<string, string>) => r.day! >= from && r.day! <= to;
      const rows = results.people_by_ad!.filter((r) => inside(r) && (only === "All" || r.channel === only)), add = (rs: typeof rows, col: string) => rs.reduce((s, r) => s + Number(r[col]), 0);
      const of = (name: string) => ({ part: add(rows.filter((r) => r[key] === name), "people"), all: add(results.spend_by_ad!.filter((r) => inside(r) && r[key] === name), "spend") });
      for (const name of new Set(rows.map((r) => r[key]!))) {
        const it = of(name); if (name === best || !it.all) continue;
        const channel = rows.find((r) => r[key] === name)!.channel;
        it.part += add(rows.filter((r) => r.channel === channel && r.campaign === "No campaign on the link"), "people");
        expect(perDollarAhead(of(best), it), `${from} to ${to}, ${only}, ${by}: ${best} against ${name}`).toBe(true);
      }
    }
    expect(called).toBeGreaterThan(100);
    // 30 people came on links with no campaign. Give them to Space fans and the gap is gone.
    expect(adsDrill.make(results, { ...adsDrill.start, only: "Social ads" }).headline).not.toMatch(/costs least/);
  });
});

it("the picture never calls a source's rate a cause, whoever leads", () => {
  for (const change of [() => {}, (r: Results) => set(r, "Social ads", 1500), (r: Results) => set(r, "Email", 185)]) expect(withRows(change).report.compare!.ways[2]!.then).toMatch(/a gap, not a cause\.$/);
});
