import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import { buildBrief } from "../src/core/brief";
import { build, lint } from "../src/core/build";
import { linkOf, missing } from "../src/core/connect";
import { openDesk } from "../src/core/desk";
import { causes, draftEmail } from "../src/core/email";
import { type FileTable, filesFor, makeFile, recognize, takeFile } from "../src/core/files";
import { land, MISTAKES, open, type Texts, verdict } from "../src/core/inbox";
import { perDollarAhead, shareAhead } from "../src/core/chance";
import { intake } from "../src/core/intake";
import { strays } from "../src/core/ledger";
import { readPdf, writePdf } from "../src/core/pdf";
import { isPrivate, leaks, privateIn, privateTalk, printed } from "../src/core/share";
import { badColumn, badFile, halfFile, lastWeek, lateSource } from "../src/core/trials";
import type { Results } from "../src/core/types";
import { game } from "../src/launches/game";
import { pilot } from "../src/launches/pilot";
import { DAYS } from "../src/launches/pilot-data";

const { launch } = pilot, data = pilot.data(), run = build(launch);
const files = filesFor(launch, []), text = (t: FileTable) => makeFile(t, data[t.name]!, launch.window);
const skyhoof = files.find((t) => t.name === "partner_report")!, drill = pilot.outputs[1]!.drill!;
let csv: string, old: string, late: string, all: Results;
beforeAll(async () => {
  const SQL = await initSqlJs(), desk = openDesk(SQL, launch, data);
  [csv, old] = [desk(run.paste).csv, desk(lastWeek(launch, []).paste).csv];
  late = openDesk(SQL, launch, lateSource(launch, data))(run.paste).csv;
  all = { ...intake(csv, run).results, ...Object.fromEntries(files.map((t) => [t.name, takeFile(t, text(t), launch.window).rows])) };
});
const failed = (t: string) => intake(t, run).checks.filter((c) => c.status === "fail").map((c) => c.id);
/** People, counted from the made-up rows without SQL. */
function byHand(from: string, to: string) {
  const real = data.level_events!.filter((e) => e[4] === 0), first = new Map<string, string>();
  for (const e of real) if (e[3] === "start" && String(e[2]) < (first.get(String(e[1])) ?? "9")) first.set(String(e[1]), String(e[2]));
  const started = new Set([...first].filter(([, d]) => d >= from && d <= to).map(([p]) => p));
  const did = (name: string) => new Set(real.filter((e) => e[3] === name && started.has(String(e[1])) && String(e[2]) >= first.get(String(e[1]))!).map((e) => e[1])).size;
  return { started: started.size, finished: did("finish"), went: did("store_click") };
}

describe("files somebody sends", () => {
  it("the PDF is a real one and reads back the same", () => {
    const rows = [["A (b) \\ c"], ["about"], ["Day", "N"], ["x", "1"]], pdf = writePdf(rows);
    expect(readPdf(pdf)).toEqual(rows);
    const at = Number(pdf.match(/startxref\n(\d+)/)![1]);
    expect(pdf.slice(at, at + 4)).toBe("xref");
    for (const [i, m] of [...pdf.matchAll(/^(\d{10}) 00000 n /gm)].entries()) expect(pdf.slice(Number(m[1])).startsWith(`${i + 1} 0 obj`)).toBe(true);
  });
  it("each is known by what's inside it, and gives back the rows it was made from", () => {
    for (const t of files) {
      expect(recognize(files, text(t))).toBe(t);
      const f = takeFile(t, text(t), launch.window);
      expect(f.checks.map((c) => c.status)).toEqual(["pass"]);
      expect(f.rows.map((r) => Object.values(r))).toEqual(data[t.name]!.map((r) => r.map(String)));
    }
    expect(recognize(files, csv)).toBeUndefined();
    expect(recognize(files, "%PDF-1.7 something else")).toBeUndefined();
    expect(recognize(files, "")).toBeUndefined();
  });
  it.each([["late", /days are missing/, /^May 24 is missing\. The report needs every day through May 24\.$/], ["total", /total doesn't match/, /Sessions/], ["layout", /layout changed/, /Missing: Sessions\. New: Engagements/]] as const)("stops one that is wrong: %s", (kind, label, detail) => {
    const bad = badFile(launch, data, kind);
    expect(recognize(files, bad)).toBe(skyhoof);
    const f = takeFile(skyhoof, bad, launch.window);
    expect(f).toMatchObject({ ok: false, rows: [], checks: [{ status: "fail", label: expect.stringMatching(label), detail: expect.stringMatching(detail) }] });
  });
  it("says which days are missing in words, one or several", () => {
    const without = (...gone: string[]) => takeFile(skyhoof, makeFile(skyhoof, data.partner_report!.filter((r) => !gone.includes(String(r[0]))), launch.window), launch.window).checks[0]!.detail;
    expect(without(DAYS[0]!, DAYS[2]!)).toBe("May 4 and May 6 are missing. The report needs every day through May 24.");
    expect(without(DAYS[0]!, DAYS[2]!, DAYS[5]!)).toMatch(/^May 4, May 6 and May 9 are missing\./);
    expect(without(...DAYS.slice(0, 5))).toMatch(/^5 days are missing\./);
  });
  it("a query can't read a file that isn't in the database", () => {
    expect(() => build({ ...launch, queries: [{ id: "x", purpose: "", columns: ["a", "b"], sql: "SELECT p.day FROM partner_report p" }] })).toThrow(/no table called "partner_report"/);
  });
});

describe("the pilot, through the same process", () => {
  it("connects by the same rule, and really can't answer what it refuses", () => {
    expect(launch.pairs.map((p) => linkOf(launch, p).kind)).toEqual(["joins", "totals", "totals", "totals", "totals"]);
    for (const u of launch.cannot) expect(missing(launch, u), u.ask).toEqual(u.needs);
  });
  it("shares no table or query with the game", () => {
    const names = (l: typeof launch) => [...l.tables.map((t) => t.name), ...[...l.queries, ...l.followUps.flatMap((f) => f.queries)].map((q) => q.id)];
    expect(names(launch).filter((n) => names(game.launch).includes(n))).toEqual([]);
  });
  it("stops a query that leaves our testers in", () => expect(lint("SELECT e.visitor_id FROM level_events e", launch.tables).join()).toMatch(/testers/));
  it("passes a right file and stops each wrong one", async () => {
    expect(failed(csv)).toEqual([]);
    expect(failed(old)).toEqual(["stamp"]);
    expect(failed(late)).toEqual(["fresh"]);
    expect(failed(halfFile(csv))).toEqual(["whole"]);
    expect(failed(openDesk(await initSqlJs(), game.launch, game.data())(build(game.launch).paste).csv)).toEqual(["stamp"]);
    expect(badColumn(launch, [])).toEqual(['names: level_events has no column called "player_name".']);
  });
  it("matches counts made straight from the made-up rows, without SQL", () => {
    const { ledger } = pilot.report(all);
    for (const [id, from, to] of [["week3", DAYS[14]!, DAYS[20]!], ["all", DAYS[0]!, DAYS[20]!]] as const) {
      const hand = byHand(from, to);
      expect([ledger.get(`${id}.started`).value, ledger.get(`${id}.finished`).value, ledger.get(`${id}.went`).value], id).toEqual([hand.started, hand.finished, hand.went]);
    }
    expect(ledger.get("week3.cost").value).toBe(data.partner_report!.slice(14).reduce((s, r) => s + Number(r[3]), 0));
  });
  it("has its headline and checks, and says so when something moves", () => {
    const { report, checks, ledger } = pilot.report(all);
    expect(report.headline).toBe("Over three weeks, people going on to a store fell from 16 to 13 to 10 per 100 who started.");
    // Every number in it is in the weekly table, to press.
    expect(report.grids[0]!.rows.map((r) => ledger.get(r.entries[2]!).text)).toEqual(["16", "13", "10"]);
    expect(report.grids[1]!.title).toMatch(/^Over all three weeks/);
    expect(checks.map((c) => c.status)).toEqual(["pass", "pass", "warn"]);
    expect(report.grids[1]!.rows.find((r) => r.label === "Fan forum")).toMatchObject({ few: true, entries: [expect.any(String), ""] });
    expect(report.grids[0]!.title).toBe("About as many people started last week as the week before");
    const r = structuredClone(all);
    for (const k of ["level_by_channel", "starts_by_day"]) for (const x of r[k]!) if (x.day! > DAYS[13]!) for (const c of ["started", "people"]) if (x[c]) x[c] = String(Number(x[c]) * 2);
    expect(pilot.report(r).report.grids[0]!.title).toBe("More people started last week");
  });
  it("stops when the two ways of counting disagree", () => {
    const r = structuredClone(all);
    r.starts_by_day![0]!.people = "1";
    expect(pilot.report(r).checks[0]).toMatchObject({ id: "tie", status: "fail" });
  });
});

describe("the files that land", () => {
  it("lands three right files, or exactly one wrong one that an ordinary check stops", () => {
    const good = land(launch, files, data, csv, old), ok = (texts: Texts) => Object.keys(texts).filter((k) => !verdict(launch, files, run, k, texts[k]!).ok);
    expect(ok(good)).toEqual([]);
    for (const m of MISTAKES) expect(ok(land(launch, files, data, csv, old, m)), m.kind).toEqual([m.file]);
  });
  it("shows the rows that are really in the file, so the first two mistakes can be seen", () => {
    const last = (t: string) => open(t, "starts_by_day").rows.at(-1)![0];
    const texts = land(launch, files, data, csv, old);
    for (const t of Object.values(texts)) expect(last(t)).toBe(DAYS[20]);
    expect(open(csv, "starts_by_day")).toMatchObject({ heads: ["Day", "People"], rows: expect.objectContaining({ length: 21 }) });
    for (const m of MISTAKES.slice(0, 2)) expect(last(land(launch, files, data, csv, old, m)[m.file]!), m.kind).not.toBe(DAYS[20]);
  });
});

describe("words the data has to hold up", () => {
  it("ad spend is never given to one channel, because its source has no channel", () => {
    expect(launch.tables.find((t) => t.name === "level_spend")!.columns.map((c) => c.means)).not.toContain("channel");
    for (const g of drill.make(all, { ...drill.start, by: "Week" }).grids) expect(g.columns).not.toContain("Ad spend");
  });
  it("people do go to a store without finishing, as the page says", () => {
    const did = (name: string) => new Set(data.level_events!.filter((e) => e[4] === 0 && e[3] === name).map((e) => e[1])), started = did("start"), finished = did("finish");
    expect([...did("store_click")].filter((p) => started.has(p) && !finished.has(p)).length).toBeGreaterThan(0);
  });
  it("says last week's count isn't final, because people do go to a store on a later day", () => {
    const real = data.level_events!.filter((e) => e[4] === 0), first = new Map<unknown, string>();
    for (const e of real) if (e[3] === "start" && !first.has(e[1])) first.set(e[1], String(e[2]));
    expect(real.some((e) => e[3] === "store_click" && first.has(e[1]) && String(e[2]) > first.get(e[1])!)).toBe(true);
    const { report } = pilot.report(all);
    expect(report.panelNote).toMatch(/newest players may still go/);
    expect(report.leads.find((l) => l.id === "funnel")!.what).toMatch(/so far/);
  });
  it("the channel that brought the most people isn't said to have brought most of them", () => {
    const { report, ledger } = pilot.report(all), rows = report.grids[1]!.rows.map((r) => ledger.get(r.entries[0]!).value);
    expect(rows[0]! / rows.reduce((a, b) => a + b, 0)).toBeLessThan(0.5);
    expect(report.grids[1]!.title).not.toMatch(/most (people )?come/i);
  });
});

describe("the three-week fall", () => {
  const part = (i: number) => { const h = byHand(DAYS[i * 7]!, DAYS[i * 7 + 6]!); return { part: h.went, all: h.started }; };
  /** The report after each week's store visits are set, all on the week's first row. */
  const weekly = (...went: number[]) => { const r = structuredClone(all); went.forEach((n, w) => { const rows = r.level_by_channel!.filter((x) => DAYS.indexOf(x.day!) >= w * 7 && DAYS.indexOf(x.day!) < w * 7 + 7); let left = n; for (const x of rows) { const take = Math.min(left, Number(x.started)); x.went = String(take); left -= take; } }); return pilot.report(r).report; };
  it("is bigger than luck by the app's own rule, and neither step is", () => {
    expect([shareAhead(part(0), part(2)), shareAhead(part(0), part(1)), shareAhead(part(1), part(2))]).toEqual([true, false, false]);
    expect(pilot.report(all).report.might).toMatch(/^That's more than luck would make, and neither weekly step is on its own\. We can't see why\./);
  });
  it("says how much the newest players could matter, checked by hand", () => {
    const real = data.level_events!.filter((e) => e[4] === 0), first = new Map<unknown, string>(), went = new Map<unknown, number>();
    for (const e of real) if (e[3] === "start" && !first.has(e[1])) first.set(e[1], String(e[2]));
    for (const e of real) if (e[3] === "store_click" && first.has(e[1])) went.set(e[1], Math.min(went.get(e[1]) ?? 99, DAYS.indexOf(String(e[2])) - DAYS.indexOf(first.get(e[1])!)));
    expect(new Set(went.values())).toEqual(new Set([0, 1]));
    expect(all.days_to_store!.reduce((s, r) => s + Number(r.people), 0)).toBe(went.size);
    const old = [...went].filter(([p]) => first.get(p) !== DAYS[20]), same = old.filter(([, d]) => d === 0).length / old.length, today = went.size - old.length;
    const more = Math.round(today / same - today), w = part(2);
    // Even twice as many as expected would leave the fall bigger than luck.
    expect(shareAhead(part(0), { ...w, part: w.part + more * 2 })).toBe(true);
    expect(more).toBeGreaterThanOrEqual(1);
    expect(pilot.report(all).report.panelNote).toContain(`the same day or the next, so that only means people who started on May 24: about ${more} more at the usual pace. That wouldn't be enough for luck to explain the fall.`);
  });
  it("says so when the fall only just passes, and one more visit would undo it", () => {
    const thin = weekly(89, 103, 98);
    expect(thin.headline).toContain("fell from 16 to 13 to 12 per 100");
    expect(thin.might).toMatch(/^That's more than luck would make, but only just, and neither weekly step is on its own\./);
    expect(thin.panelNote).toMatch(/1 more would be enough for luck to explain the fall\.$/);
    expect(thin.ours![4]).toMatch(/Luck could explain a rise that size/);
  });
  it("the words change when the data does", () => {
    expect(weekly(120, 110, 60)).toMatchObject({ headline: "Over three weeks, people going on to a store fell from 21 to 14 to 7 per 100 who started.", might: expect.stringMatching(/^That's more than luck would make\. We can't see why/), panelNote: expect.stringContaining("wouldn't be enough for luck to explain the fall") });
    expect(weekly(40, 100, 160)).toMatchObject({ headline: "Over three weeks, people going on to a store rose from 7 to 13 to 20 per 100 who started." });
    expect(weekly(40, 100, 160).leads[0]!.label).toBe("More people go on to a store");
    // A middle week outside the other two isn't squeezed into a straight line.
    expect(weekly(120, 200, 60).headline).toContain("fell from 21 to 7 per 100");
    const flat = weekly(80, 105, 112);
    expect(flat.headline).toBe("Last week, 14 out of 100 people who started the free level went on to a store.");
    expect(flat.might).toMatch(/no clear change/);
    expect(flat.leads.map((l) => l.id)).toEqual(["funnel", "play"]);
  });
  it("our copy says what a store visitor cost, a rise bigger than luck. The partner's copy can't", () => {
    const { report, ledger } = pilot.report(all), say = report.ours!.map((x) => (typeof x === "string" ? x : ledger.get(x.entry).text)).join("");
    expect(say).toBe("Over the same three weeks, the cost per store visitor rose from $42.92 to $65.51. That's our ad spend, $2,369 last week, plus Skyhoof's cost.");
    const spent = (i: number) => ledger.get(`week${i + 1}.total`).value;
    expect(perDollarAhead({ part: part(0).part, all: spent(0) }, { part: part(2).part, all: spent(2) })).toBe(true);
    expect(privateIn(launch, JSON.stringify({ ...report, ours: 0, inside: 0 }), ledger)).toEqual([]);
    const cheap = structuredClone(all);
    for (const x of cheap.level_spend_by_day!) if (x.day! > DAYS[13]!) x.spend = "10";
    for (const x of cheap.partner_report!) if (x.day! > DAYS[13]!) x.cost = "10";
    const less = pilot.report(cheap).report.ours!;
    expect(less[0]).toMatch(/fell from $/); expect(less[4]).not.toMatch(/Luck/);
  });
  it("ad spend spelled out in the partner's email is caught", () => {
    const { ledger } = pilot.report(all);
    expect(privateIn(launch, "We spent two thousand three hundred and sixty-nine dollars.", ledger).map((e) => e.id)).toEqual(["week3.spend"]);
  });
  it("talk of ad spend without a number is caught in the partner's email", () => {
    const said = (text: string) => privateTalk(launch, text).map((x) => x.said);
    expect(said("Our ad budget went up.")).toEqual(["ad budget"]);
    for (const text of ["We raised the budget.", "Our marketing budgets doubled.", "Ad spend is up.", "Advertising costs rose.", "We spent more last week.", "We're spending less now.", "We’ve spent more.", "We put more money into ads.", "The team paid a lot more for our ads.", "OUR BUDGET GREW."]) expect(said(text), text).not.toEqual([]);
  });
  it("and what the partner may read is left alone", () => {
    for (const text of ["Players spent about 9 minutes per session.", "We spent some time on the level.", "We spent two days on this.", "Social ads brought the most people.", "Your cost was $900.", "Does this fit your budget?", "Do you want to run this for longer?"]) expect(privateTalk(launch, text), text).toEqual([]);
    const { report } = pilot.report(all);
    for (const l of report.leads) expect(privateTalk(launch, draftEmail(pilot, report, l.id).body), l.id).toEqual([]);
  });
});

describe("two versions of the same numbers", () => {
  it("our own copy adds only columns that stay inside, worked out by hand, and can't be sent", () => {
    const { report, ledger } = pilot.report(all), ours = report.inside!, theirs = report.grids[0]!;
    ours.rows.forEach((r, i) => {
      expect(r.entries.slice(0, 6)).toEqual(theirs.rows[i]!.entries);
      expect(r.entries.map((e) => isPrivate(launch, ledger.get(e)))).toEqual([false, false, false, false, false, false, true, true]);
      const week = DAYS.slice(i * 7, i * 7 + 7), spend = data.level_spend!.filter((x) => week.includes(String(x[0]))).reduce((s, x) => s + Number(x[2]), 0), cost = data.partner_report!.filter((x) => week.includes(String(x[0]))).reduce((s, x) => s + Number(x[3]), 0);
      expect(ledger.get(r.entries[6]!).value).toBe(spend);
      expect(ledger.get(r.entries[7]!).value).toBeCloseTo((spend + cost) / byHand(week[0]!, week[6]!).went, 10);
    });
    expect(leaks(launch, { ...report, grids: [ours] }, ledger)).toHaveLength(6);
  });
  it("the partner's copy has no inside number, and adding one is caught", () => {
    const { report, ledger } = pilot.report(all);
    expect(leaks(launch, report, ledger)).toEqual([]);
    expect(printed(report).length).toBeGreaterThan(20);
    const spend = ledger.get("all.spend");
    expect(isPrivate(launch, spend)).toBe(true);
    const row = { title: "", columns: ["", ""], rows: [{ label: "", entries: ["all.spend"] }], note: "" };
    expect(leaks(launch, { ...report, grids: [row] }, ledger)).toEqual([spend]);
    expect(leaks(launch, { ...report, might: `We spent ${spend.text}.` }, ledger)).toEqual([spend]);
  });
  it("a cost built from a private number is private too", () => {
    const { ledger } = pilot.report(all);
    expect(isPrivate(launch, { ...ledger.get("week3.cost"), from: ["partner_report", "level_spend_by_day"] })).toBe(true);
    expect(isPrivate(launch, ledger.get("week3.cost"))).toBe(false);
  });
  it("every email draft uses only numbers the partner may see", () => {
    const { report, ledger } = pilot.report(all);
    for (const l of report.leads) {
      const { body } = draftEmail(pilot, report, l.id);
      // "Per 100" is a way of counting, not a result.
      expect(strays(body, ledger, ["100"]), l.id).toEqual([]);
      expect(causes(body), l.id).toEqual([]);
      expect(privateIn(launch, body, ledger), l.id).toEqual([]);
    }
  });
  it("the drilldown matches counts made by hand for any range", () => {
    for (const [from, to] of [[DAYS[0]!, DAYS[20]!], [DAYS[3]!, DAYS[11]!], [DAYS[20]!, DAYS[20]!]]) {
      const { ledger } = drill.make(all, { ...drill.start, from: from!, to: to! }), hand = byHand(from!, to!);
      expect([ledger.get("now.started").value, ledger.get("now.finished").value, ledger.get("now.went").value]).toEqual([hand.started, hand.finished, hand.went]);
    }
  });
  it("every choice works, and nothing that can't be split by channel is shown for one", () => {
    expect([...drill.only].sort()).toEqual(["All", ...new Set(all.level_by_channel!.map((r) => r.channel!))].sort());
    for (const day of DAYS) for (const only of drill.only) for (const by of drill.by) {
      const page = drill.make(all, { from: day, to: day, only, by });
      if (only !== "All") expect(page.cards.filter((c) => /Visits|Skyhoof|Minutes|Ad spend/.test(c.label)).map((c) => c.entry)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    }
  });
  it("the build brief carries the queries, the files, the rules and what stays inside", () => {
    const text = buildBrief(pilot, run, [], pilot.report(all).ledger);
    for (const q of run.queries) expect(text).toContain(q.sql);
    for (const t of launch.tables) { expect(text).toContain(t.name); for (const r of t.rules) expect(text).toContain(r.why); }
    expect(text).toContain("skyhoof-daily-report.pdf");
    expect(text).toMatch(/Keep inside: Our ad budget/);
  });
});
