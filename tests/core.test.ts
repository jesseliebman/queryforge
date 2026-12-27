import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import { build, BuildError, inDatabase, lint } from "../src/core/build";
import { link, linkOf, missing, table } from "../src/core/connect";
import { parseCsv, toCsv } from "../src/core/csv";
import { openDesk, ROW_LIMIT, type Sheet } from "../src/core/desk";
import { intake } from "../src/core/intake";
import { Ledger, strays, tokens } from "../src/core/ledger";
import { badColumn, halfFile, lastWeek, lateSource, oddDay } from "../src/core/trials";
import { type FileTable, makeFile, takeFile } from "../src/core/files";
import type { Launch, Results } from "../src/core/types";
import { causes, draftEmail } from "../src/core/email";
import { game as kit, gameReport } from "../src/launches/game";
import { adsDrill } from "../src/launches/game-ads";
import { DAYS, gameData } from "../src/launches/game-data";
import { KITS } from "../src/launches";
import { buildBrief } from "../src/core/brief";
import { usualRange } from "../src/core/usual";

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
    // The wrong way round: this drops the uncredited rows before looking for the newest version.
    ["WITH ranked AS (SELECT c.click_id, ROW_NUMBER() OVER (PARTITION BY c.conversion_id ORDER BY c.version DESC) AS newest FROM conversions c WHERE c.credit = 'credited') SELECT r.click_id FROM ranked r WHERE r.newest = 1", /filter on credit second.*assist shares its version/],
    ["WITH ranked AS (SELECT c.click_id, c.credit, ROW_NUMBER() OVER (PARTITION BY c.conversion_id ORDER BY c.version DESC, CASE WHEN c.credit = 'credited' THEN 0 ELSE 1 END) AS newest FROM conversions c WHERE c.credit = 'credited') SELECT r.click_id FROM ranked r WHERE r.newest = 1 AND r.credit = 'credited'", /filter on credit second/],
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
    // The credited source, by hand: the newest version of each action first, whatever it says, and only then its credited row.
    const version = new Map<string, number>();
    for (const c of data.conversions!) version.set(String(c[0]), Math.max(Number(c[1]), version.get(String(c[0])) ?? 0));
    const newest = data.conversions!.filter((c) => Number(c[1]) === version.get(String(c[0])) && c[4] === "credited");
    const channel = new Map(data.link_clicks!.map((l) => [l[0], l[2]]));
    const social = new Set(newest.filter((c) => channel.get(c[3]!) === "Social ads").map((c) => c[2]));
    expect(ledger.get("people.social_ads").value).toBe(social.size);
  });
  it("counts agree both ways and nothing is too small", () => expect(made().checks.map((c) => c.status)).toEqual(["pass", "pass", "pass", "pass"]));
  it("the headline follows the data", () => {
    expect(made().report.headline).toBe("Cometcart gets the most clicks. Lanternshop gets the most pre-orders.");
    const r = structuredClone(intake(csv, run).results);
    for (const row of r.preorders_by_store!) if (row.store === "Cometcart") row.units = "25";
    expect(gameReport(r).report.headline).toBe("Cometcart gets the most clicks and the most pre-orders.");
    // Then there aren't two winners, so nothing says there are.
    expect(made().report.short).toBe("Two stores, two winners.");
    expect(gameReport(r).report.short).toBeUndefined();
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

describe("a correction that takes the credit away", () => {
  const ads = build(game, ["ads"]);
  const people = (r: Results) => Number(r.people_by_source!.find((x) => x.source === "Social ads")!.people);
  const byAd = (r: Results) => r.people_by_ad!.filter((x) => x.channel === "Social ads").reduce((s, x) => s + Number(x.people), 0);
  const channel = new Map(data.link_clicks!.map((l) => [l[0], l[2]]));
  const newest = (id: unknown) => Math.max(...data.conversions!.filter((c) => c[0] === id).map((c) => Number(c[1])));
  /** An action whose credit went to a social ad. */
  const one = data.conversions!.find((c) => c[4] === "credited" && Number(c[1]) === newest(c[0]) && channel.get(c[3]!) === "Social ads")!;
  const withRows = async (...more: (string | number | null)[][]) => intake(openDesk(await initSqlJs(), game, { ...data, conversions: [...data.conversions!, ...more] })(ads.paste).csv, ads).results;
  const row = (version: number, credit: string | null, click = one[3]!) => [one[0]!, version, one[2]!, click, credit, one[5]!];
  it.each([["removed"], ["assist"], [null]])("counts one person fewer in both queries when the newest version says %s", async (credit) => {
    const before = await withRows(), after = await withRows(row(newest(one[0]) + 1, credit));
    expect([people(after), byAd(after)]).toEqual([people(before) - 1, byAd(before) - 1]);
  });
  it("an assist in the newest version doesn't take the credit from the credited row beside it, whichever comes first", async () => {
    const before = await withRows(), v = newest(one[0]) + 1;
    for (const rows of [[row(v, "assist", "k1"), row(v, "credited")], [row(v, "credited"), row(v, "assist", "k1")]]) {
      const after = await withRows(...rows);
      expect([people(after), byAd(after)]).toEqual([people(before), byAd(before)]);
    }
  });
});

describe("a store's odd day", () => {
  const made = (r: Results) => gameReport(r);
  /** The report after one store's day comes to `total`. */
  const withDay = (store: string, day: string, total: number) => { const r = structuredClone(intake(csv, run).results); Object.assign(r.preorders_by_store!.find((x) => x.store === store && x.day === day)!, { units: String(total), cancelled: "0" }); return made(r); };
  const odd = (x: ReturnType<typeof made>) => x.checks.find((c) => c.id === "odd")!;
  it("the normal data doesn't trip it, opening day included", () => {
    expect(odd(made(intake(csv, run).results))).toMatchObject({ status: "pass", detail: expect.stringContaining("Burrowbuy 3 to 21") });
  });
  it("nor does nearly any other made-up launch", () => {
    let tripped = 0; const n = 60;
    for (let seed = 1; seed <= n; seed++) { const rows = gameData(seed).store_preorders!; for (const store of ["Cometcart", "Lanternshop", "Burrowbuy"]) {
      const days = DAYS.map((d) => rows.filter((r) => r[0] === d && r[1] === store).reduce((s, r) => s + Number(r[3]) + Number(r[4]), 0)), u = usualRange(days);
      if (days.some((d) => d < u.low || d > u.high)) tripped++;
    } }
    expect(tripped / (n * 3)).toBeLessThan(0.02);
  }, 60_000);
  it("9 turned into 900 is named, and warns instead of stopping", async () => {
    const r = intake(openDesk(await initSqlJs(), game, oddDay(game, data))(run.paste).csv, run), x = made(r.results);
    expect(r.ok).toBe(true);
    expect(data.store_preorders!.filter((d) => d[0] === "2026-03-29" && d[1] === "Burrowbuy").reduce((s, d) => s + Number(d[3]) + Number(d[4]), 0)).toBe(9);
    expect(x.report).toMatchObject({ headline: "Cometcart gets the most clicks. We can't say yet who gets the most pre-orders.", might: "Burrowbuy is ahead, but only because of one odd day.", decide: "Don't move money on this. First ask Burrowbuy if its numbers are right." });
    expect(odd(x)).toEqual({ id: "odd", status: "warn", label: "Burrowbuy has an odd day", detail: "Burrowbuy had 900 pre-orders on Mar 29. Its usual range is 3 to 21 a day. It could be true, so ask the store. Without that day, Lanternshop gets the most pre-orders, not Burrowbuy." });
    // The email asks first too, with a number the report has.
    const { body } = draftEmail(kit, x.report, "stores");
    expect(body).toContain("First ask Burrowbuy if its day of 900 pre-orders is right.");
    expect(strays(body, x.ledger, ["100"])).toEqual([]);
  });
  it("sits right on its line, catches a day near nothing, and says when the winner stays", () => {
    expect([21, 22, 3, 2].map((n) => odd(withDay("Burrowbuy", "2026-03-10", n)).status)).toEqual(["pass", "warn", "pass", "warn"]);
    expect(odd(withDay("Lanternshop", "2026-03-10", 0)).detail).toMatch(/had 0 pre-orders on Mar 10.*Lanternshop gets the most pre-orders with or without that day\.$/);
  });
  it("two odd days can't hide each other", () => {
    const r = structuredClone(intake(csv, run).results);
    for (const x of r.preorders_by_store!) if (x.store === "Burrowbuy" && x.day! > "2026-03-27") x.units = "900";
    expect(odd(made(r)).label).toBe("2 days look odd");
  });
});

describe("a store's whole total", () => {
  const scaled = (store: string, by: number) => { const r = structuredClone(intake(csv, run).results); for (const x of r.preorders_by_store!) if (x.store === store) Object.assign(x, { units: String(Math.round(Number(x.units) * by)), cancelled: String(Math.round(Number(x.cancelled) * by)) }); return gameReport(r); };
  const of = (x: ReturnType<typeof gameReport>, id: string) => x.checks.find((c) => c.id === id)!;
  it("wrong by the same amount every day has no odd day, so the other stores catch it", () => {
    const x = scaled("Burrowbuy", 4);
    expect(of(x, "odd").status).toBe("pass");
    expect(of(x, "level")).toMatchObject({ status: "warn", label: "Burrowbuy doesn't look like the other stores", detail: "Burrowbuy had 235 pre-orders for every 100 clicks we sent it. The other stores together had 62. It could be true, so ask the store for its total." });
    expect(x.report.headline).toBe("Cometcart gets the most clicks. We can't say yet who gets the most pre-orders.");
    const { body } = draftEmail(kit, x.report, "stores");
    expect(body).toContain("First ask Burrowbuy if its total is right.");
    expect(strays(body, x.ledger, ["100"])).toEqual([]);
  });
  it("rarely trips on any other made-up launch", async () => {
    const SQL = await initSqlJs(); let tripped = 0; const n = 30;
    for (let seed = 1; seed <= n; seed++) if (of(gameReport(intake(openDesk(SQL, game, gameData(seed))(run.paste).csv, run).results), "level").status !== "pass") tripped++;
    expect(tripped / n).toBeLessThan(0.05);
  }, 60_000);
  it("a smaller mistake gets through, and the check says so", () => expect(of(scaled("Burrowbuy", 2), "level")).toMatchObject({ status: "pass", detail: expect.stringContaining("would still get through") }));
  it("a steady mistake can change the winner with every check passed, so the limit is said beside the pass and in the report", () => {
    const x = scaled("Cometcart", 1.6);
    expect(x.checks.filter((c) => c.status !== "pass")).toEqual([]);
    expect(x.report.headline).toBe("Cometcart gets the most clicks and the most pre-orders.");
    expect(kit.words.limit).toBe("A store that counts wrong every day can still pass, and change the winner.");
    expect(x.report.notCovered).toContain("If a store's numbers are too high or too low every day. That can change the winner.");
  });
  it("a low total is named, and the winner it doesn't touch is still named", () => {
    const x = scaled("Burrowbuy", 0.2);
    expect(of(x, "level").status).toBe("warn");
    expect(x.report.headline).toContain("Lanternshop gets the most pre-orders.");
  });
  it("a store name nobody knows is said out loud", () => {
    const r = structuredClone(intake(csv, run).results); r.preorders_by_store![0]!.store = "Otherstore";
    expect(of(gameReport(r), "level")).toMatchObject({ status: "warn", label: "A store we don't know: Otherstore" });
  });
});

describe("a number that isn't one", () => {
  const swap = (to: string) => intake(csv.replace(/(preorders_by_store,7,[^,]+,[^,]+,)9,/, `$1${to},`), run);
  it.each([["abc", 'preorders_by_store, row 7: units says "abc". Run the paste again.'], ["", "preorders_by_store, row 7: units is empty. Run the paste again."], ["1e3", 'preorders_by_store, row 7: units says "1e3". Run the paste again.']])("%j stops the file and names the row", (to, detail) => {
    const r = swap(to);
    expect(r.ok).toBe(false);
    expect(r.checks.find((c) => c.id === "numbers")).toEqual({ id: "numbers", label: "Something that should be a number isn't", status: "fail", detail });
  });
  it("any count changed after the download stops the file, whichever store and however small", () => {
    const times = (store: string, by: number) => intake(csv.replace(new RegExp(`^(run-\\w+,preorders_by_store,\\d+,[\\d-]+,${store},)(\\d+),`, "gm"), (_, a: string, n: string) => `${a}${Math.round(Number(n) * by)},`), run);
    for (const store of ["Cometcart", "Lanternshop", "Burrowbuy"]) for (const by of [4, 2, 1.2]) {
      const r = times(store, by);
      expect(r.ok, `${store} ${by}`).toBe(false);
      expect(r.checks.find((c) => c.id === "totals")).toMatchObject({ status: "fail", label: "A number changed after the download", detail: expect.stringContaining("but the database counted 1,140. Run the paste again.") });
    }
    expect(times("Cometcart", 1).ok).toBe(true);
    // Not only pre-orders.
    expect(intake(csv.replace(/^(run-\w+,link_clicks_by_channel,1,[^,]+,)(\d+)/m, "$1$20"), run).ok).toBe(false);
  });
  it("every column in both launches is known as words or numbers", async () => {
    expect(swap("9").ok).toBe(true);
    const SQL = await initSqlJs();
    for (const k of KITS) { const all = build(k.launch, k.launch.followUps.map((f) => f.id)); expect(intake(openDesk(SQL, k.launch, k.data())(all.paste).csv, all).checks.filter((c) => c.status === "fail"), k.launch.id).toEqual([]); }
  });
});

describe("what would change a decision", () => {
  it("says not to move money, and names the store whose answer matters", () => {
    const r = intake(csv, run).results;
    expect(gameReport(r).report.decide).toMatch(/^Don't move money on this alone\. If Lanternshop said many of its pre-orders came through our links, that would be a reason to send more people there\.$/);
    for (const row of r.preorders_by_store!) if (row.store === "Cometcart") row.units = "25";
    expect(gameReport(r).report.decide).toContain("If Cometcart said many");
  });
});

describe("the email check", () => {
  it("reads amounts spelled out, the way the report would print them", () => {
    expect(tokens("two thousand three hundred and sixty-nine dollars")).toEqual(["2,369"]);
    expect(tokens("Fifty-two percent, twenty-four hundred, a hundred")).toEqual(["52%", "2,400", "100"]);
    expect(tokens("nine dollars")).toEqual(["9"]);
    expect(tokens("one day, two stores, someone often")).toEqual([]);
    expect(tokens("between ten and twenty")).toEqual(["10", "20"]);
  });
  it("shows an amount the report doesn't have as it was written", () => {
    const { ledger } = gameReport(intake(csv, run).results);
    expect(strays("We sold nine thousand.", ledger)).toEqual(["nine thousand"]);
    expect(strays("Cometcart got fifty-two percent.", ledger)).toEqual([]);
  });
  it("catches plain cause words, and none of our own drafts use one", () => {
    expect(causes("The level caused 98 people to buy.")).toEqual(["caused"]);
    expect(causes("It led to sales because of the ad, and made people buy.")).toEqual(["led to", "because", "made people buy"]);
    expect(causes("The report was made on Monday for the people who go.")).toEqual([]);
    const { report } = gameReport(intake(deviceCsv, withDevice).results);
    for (const l of report.leads) expect(causes(draftEmail(kit, report, l.id).body), l.id).toEqual([]);
  });
});

it("the build brief says who it's for, what it decides, and what nobody has decided yet", () => {
  const { ledger } = gameReport(intake(csv, run).results), text = buildBrief(kit, run, [], ledger), under = (h: string) => text.split(`## ${h}\n\n`)[1]!.split("\n\n## ")[0]!;
  expect(under("Who it's for")).toBe("Everyone working on the launch.");
  expect(under("The decision it supports")).toMatch(/^Whether to send more people/);
  for (const h of ["How often it refreshes", "Who owns it", "What it costs to keep running", "How we'd know it worked"]) expect(under(h), h).toMatch(/^To be decided\. The .* should decide\. /);
  expect(buildBrief(kit, run, ["ads"], ledger)).toContain("Everyone working on the launch.\n\n- The ads team asked: Can we see it by campaign and ad?\n\n## The decision");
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
    expect(gameReport(r).checks.map((c) => c.status)).toEqual(["pass", "pass", "pass", "pass", "pass", "pass"]);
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
