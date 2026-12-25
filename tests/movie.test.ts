import initSqlJs from "sql.js";
import { beforeAll, describe, expect, it } from "vitest";
import { build, lint } from "../src/core/build";
import { linkOf, missing } from "../src/core/connect";
import { openDesk } from "../src/core/desk";
import { draftEmail } from "../src/core/email";
import { intake } from "../src/core/intake";
import { strays } from "../src/core/ledger";
import { badColumn, halfFile, lastWeek, lateSource } from "../src/core/trials";
import type { Results } from "../src/core/types";
import { game } from "../src/launches/game";
import { movie } from "../src/launches/movie";

const { launch } = movie, data = movie.data();
const run = build(launch), more = build(launch, ["finish"]);
let csv: string, moreCsv: string, old: string, late: string;
beforeAll(async () => {
  const SQL = await initSqlJs(), desk = openDesk(SQL, launch, data);
  [csv, moreCsv, old] = [run, more, lastWeek(launch, [])].map((r) => desk(r.paste).csv) as [string, string, string];
  late = openDesk(SQL, launch, lateSource(launch, data))(run.paste).csv;
});
const made = (text = csv, r = run) => movie.report(intake(text, r).results);
const failed = (text: string) => intake(text, run).checks.filter((c) => c.status === "fail").map((c) => c.id);

describe("the movie launch, through the same process", () => {
  it("connects by the same rule", () => {
    expect(launch.pairs.map((p) => linkOf(launch, p).kind)).toEqual(["joins", "totals", "totals", "totals"]);
    for (const u of launch.cannot) expect(missing(launch, u), u.ask).toEqual(u.needs);
  });
  it("shares no table or query with the game", () => {
    const names = (l: typeof launch) => [...l.tables.map((t) => t.name), ...l.queries.map((q) => q.id)];
    expect(names(launch).filter((n) => names(game.launch).includes(n))).toEqual([]);
  });
  it("stops a query that skips a cleanup rule", () => {
    expect(lint("SELECT s.tickets FROM ticket_sales s WHERE s.sale_day BETWEEN '1' AND '2'", launch.tables).join()).toMatch(/newest revision/);
    expect(lint("SELECT v.trailer FROM trailer_views v", launch.tables).join()).toMatch(/started by themselves/);
  });
  it("passes a right file and stops each wrong one", () => {
    expect(failed(csv)).toEqual([]);
    expect(failed(old)).toEqual(["stamp"]);
    expect(failed(late)).toEqual(["fresh"]);
    expect(failed(halfFile(csv))).toEqual(["whole"]);
    expect(badColumn(launch, [])).toEqual(['ticket_buyers: ticket_sales has no column called "buyer_id".']);
  });
  it("won't take the game's file", async () => {
    const g = build(game.launch);
    expect(failed(openDesk(await initSqlJs(), game.launch, game.data())(g.paste).csv)).toEqual(["stamp"]);
  });
  it("matches counts made straight from the made-up rows, without SQL", () => {
    const { ledger } = made(moreCsv, more);
    const views = data.trailer_views!.filter((v) => v[5] === 0 && v[3] === "Full trailer");
    const people = new Set(views.map((v) => v[1]));
    expect(ledger.get("viewers.full_trailer").value).toBe(people.size);
    expect(ledger.get("finished.full_trailer").value).toBe(new Set(views.filter((v) => v[4] === 1).map((v) => v[1])).size);
    const went = new Set(views.filter((v) => data.ticket_clicks!.some((c) => c[1] === v[1] && String(c[2]) >= String(v[2]))).map((v) => v[1]));
    expect(ledger.get("people.full_trailer").value).toBe(went.size);
    const newest = new Map<string, readonly [number, number]>();
    for (const [day, seller, region, rev, n] of data.ticket_sales!) if (region === "South" && Number(rev) > (newest.get(`${day}${seller}`)?.[0] ?? 0)) newest.set(`${day}${seller}`, [Number(rev), Number(n)]);
    expect(ledger.get("tickets.south").value).toBe([...newest.values()].reduce((s, x) => s + x[1], 0));
  });
  it("leaves out a rate from too few answers, and says so", () => {
    const { checks, report } = made();
    expect(checks.map((c) => c.status)).toEqual(["pass", "warn"]);
    const row = report.grids.flatMap((g) => g.rows).find((r) => r.label === "Islands")!;
    expect(row.entries).toEqual(["tickets.islands"]);
  });
  it("says when nothing changed, and when something did", () => {
    expect(made().report.grids[0]!.title).toBe("Last week was about the same as the week before");
    const r: Results = structuredClone(intake(csv, run).results);
    for (const x of r.tickets_by_region!) if (x.day! >= "2026-05-18") x.tickets = String(Number(x.tickets) * 2);
    expect(movie.report(r).report.grids[0]!.title).toBe("Last week, clicks held steady and tickets went up");
  });
  it("has its own headline, and one more section when asked", () => {
    expect(made().report.headline).toBe("More people watch the teaser. Full trailer viewers go for tickets more often.");
    expect(made(moreCsv, more).report.grids[0]!.title).toBe("More people finish the teaser");
  });
  it("never says a trailer led to a sale, because the data can't show it", () => {
    const { report } = made(moreCsv, more);
    const words = [movie.words.question, report.headline, report.might, ...report.grids.flatMap((g) => [g.title, g.note]), ...report.leads.flatMap((l) => [l.label, l.what, l.next])].join(" ");
    expect(words).not.toMatch(/sends? (more|most|people)|sold more because|to buy\b/i);
  });
  it("every email draft uses only numbers from the report", () => {
    const { report, ledger } = made(moreCsv, more);
    expect(report.leads).toHaveLength(3);
    for (const l of report.leads) expect(strays(draftEmail(movie, report, l.id).body, ledger, ["100"]), l.id).toEqual([]);
  });
});
