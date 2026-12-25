import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import { build, BuildError, inDatabase, lint } from "../src/core/build";
import { link, linkOf, missing, table } from "../src/core/connect";
import { parseCsv, toCsv } from "../src/core/csv";
import { openDesk, ROW_LIMIT, type Sheet } from "../src/core/desk";
import { intake } from "../src/core/intake";
import { Ledger, strays } from "../src/core/ledger";
import { badColumn, halfFile, lastWeek, lateSource } from "../src/core/trials";
import { type FileTable, makeFile, takeFile } from "../src/core/files";
import type { Launch, Results } from "../src/core/types";
import { draftEmail } from "../src/core/email";
import { game as kit, gameReport } from "../src/launches/game";
import { adsDrill } from "../src/launches/game-ads";
import { DAYS, gameData } from "../src/launches/game-data";

const game = kit.launch;
const data = gameData();
const run = build(game), withDevice = build(game, ["device"]);
let desk: (sql: string) => Sheet, csv: string, deviceCsv: string;
beforeAll(async () => {
  desk = openDesk(await initSqlJs(), game, data);
  csv = desk(run.paste).csv;
  deviceCsv = desk(withDevice.paste).csv;
});
const status = (text: string, id: string) => intake(text, run).checks.find((c) => c.id === id)?.status;

describe("what connects", () => {
  it("is worked out from the columns", () => {
    expect(game.pairs.map((p) => linkOf(game, p))).toEqual([
      { kind: "joins", on: ["visitor"] }, { kind: "joins", on: ["click"] }, { kind: "totals", on: ["day", "store"] }, { kind: "totals", on: ["day", "campaign"] }, { kind: "totals", on: ["day", "campaign"] }, { kind: "totals", on: ["day"] },
    ].map((l) => ({ ...l, on: expect.arrayContaining(l.on) })));
    const lone = { ...table(game, "store_preorders"), columns: [{ name: "x", type: "TEXT" as const, about: "" }] };
    expect(link(lone, table(game, "site_events")).kind).toBe("none");
  });
  it("every question we refuse really is missing what it needs", () => {
    for (const u of game.cannot) expect(missing(game, u), u.ask).toEqual(u.needs);
  });
});

describe("queries are checked before they are handed over", () => {
  const t = inDatabase(game);
  it("accepts every query in the launch", () => { for (const q of withDevice.queries) expect(lint(q.sql, t), q.id).toEqual([]); });
  it.each([
    ["SELECT p.buyer_id FROM store_preorders p WHERE p.sale_day BETWEEN '1' AND '2'", /no column called "buyer_id"/],
    ["SELECT x.a FROM made_up x", /no table called "made_up"/],
    ["SELECT l.channel FROM link_clicks l", /crawlers/],
    ["SELECT c.visitor_id FROM conversions c WHERE c.credit = 'credited'", /latest version/],
    ["SELECT s.views FROM social_export s", /no table called "social_export"/],
    ["DROP TABLE site_events", /only read/],
    ["SELECT 1; SELECT 2", /one statement/],
    ["SELECT '{{start}}'", /unfilled/],
  ])("stops %s", (sql, why) => expect(lint(sql, t).join(" ")).toMatch(why));
  it("does not mistake words inside text for code", () => expect(lint("SELECT 'drop; it' AS a", t)).toEqual([]));
  it("writes nothing when one query is wrong", () => {
    const bad: Launch = { ...game, queries: [...game.queries, { id: "bad", purpose: "", columns: ["a", "b"], sql: "SELECT z.a FROM nope z" }] };
    expect(() => build(bad)).toThrow(BuildError);
  });
  it("gives a changed run a new stamp and the same run the same one", () => {
    expect(build(game).id).toBe(run.id);
    expect(withDevice.id).not.toBe(run.id);
  });
});

describe("the file that comes back", () => {
  it("passes every check when it is right", () => {
    const r = intake(csv, run);
    expect(r.checks.map((c) => [c.id, c.status])).toEqual([["stamp", "pass"], ["limit", "pass"], ["whole", "pass"], ["fresh", "pass"]]);
    expect(Object.keys(r.results)).toEqual(run.queries.map((q) => q.id));
  });
  it("refuses a file from another run, a stranger's file and an empty one", () => {
    expect(intake(deviceCsv, run).checks[0]!.label).toMatch(/different run/);
    expect(intake("a,b\n1,2", run).checks[0]!.label).toMatch(/isn't one of ours/);
    expect(intake("", run).ok).toBe(false);
  });
  it("notices a missing row and a cut-off file", () => {
    const lines = csv.trimEnd().split("\r\n");
    expect(status(lines.filter((_, i) => i !== 5).join("\n"), "whole")).toBe("fail");
    expect(status(lines.slice(0, -40).join("\n"), "whole")).toBe("fail");
  });
  it("notices data that stops a day early", async () => {
    const last = game.window.end;
    const early = openDesk(await initSqlJs(), game, { ...data, store_preorders: data.store_preorders!.filter((r) => r[0] !== last) });
    expect(intake(early(run.paste).csv, run).checks.find((c) => c.id === "fresh")).toMatchObject({ status: "fail", detail: expect.stringContaining("preorders_by_store stops at 2026-03-28") });
  });
  it("notices a result that reached the row limit", () => {
    const row = csv.split("\r\n")[2]!;
    expect(status([csv.trimEnd(), ...Array<string>(ROW_LIMIT).fill(row)].join("\r\n"), "limit")).toBe("fail");
  });
  it("undoes the apostrophe in front of negative numbers", () => {
    expect(csv).toContain("'-");
    const sum = intake(csv, run).results.preorders_by_store!.reduce((s, r) => s + Number(r.cancelled), 0);
    expect(sum).toBe(data.store_preorders!.reduce((s, r) => s + Number(r[4]), 0));
    expect(sum).toBeLessThan(0);
  });
  it("reads back quotes, commas and line breaks", () => {
    const rows = [["a", "b"], ['x "y", z', "1\n2"]];
    expect(parseCsv(toCsv(rows[0]!, [rows[1]!]))).toEqual(rows);
  });
});

describe("each way to break it is caught by the check meant for it", () => {
  const failed = (text: string, r = run) => intake(text, r).checks.filter((c) => c.status === "fail").map((c) => c.id);
  it("last week's file", () => {
    const old = lastWeek(game, []);
    expect(old.window).toEqual({ start: "2026-02-23", end: "2026-03-22" });
    expect(failed(desk(old.paste).csv)).toEqual(["stamp"]);
  });
  it("data that stops a day early", async () => expect(failed(openDesk(await initSqlJs(), game, lateSource(game, data))(run.paste).csv)).toEqual(["fresh"]));
  it("a download that stopped partway, with and without the device query", () => {
    expect(failed(halfFile(csv))).toEqual(["whole"]);
    expect(failed(halfFile(deviceCsv), withDevice)).toEqual(["whole"]);
  });
  it("a download that stopped in the middle of a stamp", () => {
    const cut = csv.lastIndexOf(run.id, csv.length / 2);
    for (const n of [0, 1, 7, run.id.length]) expect(failed(csv.slice(0, cut + n)), String(n)).toEqual(["whole"]);
  });
  it("a column that isn't there", () => expect(badColumn(game, [])).toEqual(['buyers: store_preorders has no column called "buyer_id".']));
});

describe("the report", () => {
  const made = (text = csv, r = run) => gameReport(intake(text, r).results);
  it("matches a count made straight from the made-up rows, without SQL", () => {
    const { ledger } = made(deviceCsv, withDevice);
    const events = data.site_events!.filter((r) => r[3] === "store_click");
    expect(ledger.get("clicks").value).toBe(events.length);
    expect(ledger.get("clicks.cometcart").value).toBe(events.filter((r) => r[4] === "Cometcart").length);
    expect(ledger.get("orders.lanternshop").value).toBe(data.store_preorders!.filter((r) => r[1] === "Lanternshop").reduce((s, r) => s + Number(r[3]) + Number(r[4]), 0));
    expect(ledger.get("device.phone").value).toBe(new Set(events.filter((r) => r[5] === "Phone").map((r) => r[1])).size);
    // The credited source: newest version, credited only, by hand.
    const newest = new Map<string, (typeof data.conversions & object)[number]>();
    for (const c of data.conversions!) if (c[4] === "credited" && Number(c[1]) >= Number(newest.get(String(c[0]))?.[1] ?? 0)) newest.set(String(c[0]), c);
    const channel = new Map(data.link_clicks!.map((l) => [l[0], l[2]]));
    const social = new Set([...newest.values()].filter((c) => channel.get(c[3]!) === "Social ads").map((c) => c[2]));
    expect(ledger.get("people.social_ads").value).toBe(social.size);
  });
  it("counts agree both ways and nothing is too small", () => expect(made().checks.map((c) => c.status)).toEqual(["pass", "pass"]));
  it("the headline follows the data", () => {
    expect(made().report.headline).toBe("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
    const r = structuredClone(intake(csv, run).results);
    for (const row of r.preorders_by_store!) if (row.store === "Cometcart") row.units = "500";
    expect(gameReport(r).report.headline).toBe("Cometcart gets the most clicks and the most pre-orders.");
  });
  it("adds the device section only when it was asked for", () => {
    expect(made().report.grids.map((g) => g.title)).toEqual(["The email system counts more clicks than link tracking does"]);
    expect(made(deviceCsv, withDevice).report.grids[0]!.title).toBe("Most people visit on a phone. A bigger share click through on a computer.");
    // A share, not a count: more of the people who clicked through were on a phone.
    const went = (d: string) => made(deviceCsv, withDevice).ledger.get(`device.${d}`).value;
    expect(went("phone")).toBeGreaterThan(went("computer"));
  });
  it("every email draft uses only numbers from the report, and says what we can't tell", () => {
    const { report, ledger } = made(deviceCsv, withDevice);
    expect(report.leads).toHaveLength(3);
    for (const l of report.leads) {
      const { body } = draftEmail(kit, report, l.id);
      expect(strays(body, ledger, ["100"]), l.id).toEqual([]);
      expect(body).toMatch(/What we can't tell/);
    }
    expect(strays("We sold 9,999, up 93%.", ledger)).toEqual(["9,999", "93%"]);
  });
  it("a number that isn't in the ledger is an error", () => expect(() => new Ledger().get("x")).toThrow());
});

describe("other teams ask for more", () => {
  const ads = build(game, ["ads"]), social = game.tables.find((t) => t.name === "social_export") as FileTable;
  let r: Results;
  beforeAll(() => { r = intake(desk(ads.paste).csv, ads).results; });
  const everything = adsDrill.start;
  it("a file on its own needs no new run", () => expect(build(game, ["social"]).id).toBe(run.id));
  it("the social export adds its section, from the file as it was sent", () => {
    const file = takeFile(social, makeFile(social, data.social_export!, game.window), game.window);
    expect(file.ok).toBe(true);
    const { report, ledger } = gameReport({ ...intake(csv, run).results, social_export: file.rows });
    expect(report.grids[0]!.title).toMatch(/^Our own posts brought/);
    expect(ledger.get("views.clipbog").value).toBe(data.social_export!.filter((x) => x[1] === "Clipbog").reduce((s, x) => s + Number(x[3]), 0));
  });
  it("the ads team's people agree with the main report, and a difference stops it", () => {
    expect(gameReport(r).checks.map((c) => c.status)).toEqual(["pass", "pass", "pass", "pass"]);
    const off = structuredClone(r);
    off.people_by_ad!.find((x) => x.channel === "Search ads")!.people = "999";
    expect(gameReport(off).checks.filter((c) => c.status === "fail").map((c) => c.id)).toEqual(["ads.search_ads"]);
  });
  it("clicks and spend match the made-up rows, and every cut adds up to the same people", () => {
    const all = adsDrill.make(r, everything).ledger;
    expect(all.get("all.clicks").value).toBe(data.link_clicks!.filter((l) => l[5] === 0 && ["Social ads", "Search ads"].includes(String(l[2]))).length);
    expect(all.get("all.spend").value).toBe(data.ad_spend!.reduce((s, x) => s + Number(x[3]), 0));
    for (const by of adsDrill.by) {
      const page = adsDrill.make(r, { ...everything, by });
      expect(page.grids[0]!.rows.reduce((s, x) => s + page.ledger.get(x.entries[1]!).value, 0), by).toBe(all.get("all.people").value);
    }
  });
  it("shows no rate for an ad with too few people, and says who may have come anyway", () => {
    const page = adsDrill.make(r, { ...everything, by: "Ad" }), few = page.grids[0]!.rows.filter((x) => x.few);
    expect(few.length).toBeGreaterThan(0);
    for (const x of few) expect([x.entries[0], x.entries[4]]).toEqual(["", ""]);
    expect(page.headline).toBe("The game's name costs least per person who goes to a store.");
    expect(page.might).toMatch(/without the ad/);
  });
  it("works for every single day and channel", () => {
    for (const day of DAYS) for (const only of adsDrill.only) for (const by of adsDrill.by) expect(() => adsDrill.make(r, { from: day, to: day, only, by })).not.toThrow();
  });
  it("fits under the row limit with everything added", () => {
    const all = build(game, ["device", "social", "ads"]);
    expect(intake(desk(all.paste).csv, all).ok).toBe(true);
  });
});
