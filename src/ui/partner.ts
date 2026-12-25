import type { Check, Grid, Launch, Output, Report, Run } from "../core/types";
import { short } from "../core/dates";
import type { FileTable } from "../core/files";
import { MISTAKES, open, QUERY, type Texts, verdict } from "../core/inbox";
import type { Ledger } from "../core/ledger";
import { isPrivate, leaks, printed, sourcesOf } from "../core/share";
import { type Child, el, scroller } from "./dom";
import { gridTable, type Num } from "./drill";
import { button, checkList, download, peek, row, sheetTable, title, who } from "./parts";

/** A partner's report in two screens: catch the wrong file, then see what they get. */
export interface Box { /** Which mistake is hidden, or -1 for none. */ n: number; /** The one to hide next. */ next: number; texts: Texts; /** The file a visitor sent back last. */ picked: string; caught: boolean }

export const TASK = "Three files landed. One is wrong.";
/** The files that land, by name. The first screen lists them too. */
export const landedFiles = (files: FileTable[]) => [{ name: QUERY, label: "Our own numbers", file: "results.csv", format: "CSV" }, ...files.map((t) => ({ name: t.name, label: t.label, file: t.file.name, format: t.file.format.toUpperCase() }))];
export function filesScreen(o: { launch: Launch; files: FileTable[]; run: Run; box: Box; problem: string; say: (t: string) => void; /** Lands the files again, right or with a mistake. Nothing comes back if the visitor has moved on. */ land: (n: number) => Promise<Box | null>; changed: () => void }): Child[] {
  const { launch } = o, out = el("div", {});
  const landed = landedFiles(o.files);
  const draw = (state: Box, focus = false) => {
    const right = state.n < 0, wrong = MISTAKES[state.n]?.file, see = (name: string) => verdict(launch, o.files, o.run, name, state.texts[name]!);
    const pick = (name: string) => draw(Object.assign(state, { picked: name, caught: state.caught || name === wrong }), true);
    const card = (f: (typeof landed)[number]) => {
      const inside = open(state.texts[f.name]!, launch.queries[0]!.id), status = right || (state.picked === f.name && f.name !== wrong) ? "ok" : state.caught && f.name === wrong ? "bad" : "";
      const type = f.format === "PDF" ? "application/pdf" : "text/csv";
      return el("li", { class: `landed ${status}` },
        el("div", {}, el("strong", {}, f.label), " ", el("span", { class: "chip" }, f.format), status ? el("span", { class: "in" }, status === "ok" ? "✓ Passed" : "× Wrong") : null),
        el("div", { class: "page" }, el("p", { class: "end-of" }, "The end of the file"), sheetTable(inside.heads, [...inside.rows.slice(-3), ...(inside.total ? [inside.total] : [])].map((r) => r.map((c) => (/^\d{4}-\d\d-\d\d$/.test(c) ? short(c) : c))), `The end of ${f.file}`)),
        // Beside the card that was pressed, because on a phone the top of the page is out of sight.
        !state.caught && state.picked === f.name ? el("p", { class: "tried" }, el("strong", {}, "Not that one. "), "It passes every check.") : null,
        row(state.caught ? null : el("button", { type: "button", class: "btn small", "aria-label": `Send this one back: ${f.label}`, onclick: () => pick(f.name) }, "Send this one back"),
          el("button", { type: "button", class: "btn small secondary", "aria-label": `See all of it: ${f.label}`, onclick: () => peek(f.label, inside.heads, inside.rows, () => { const t = state.texts[f.name]!; download(f.file, t, type); }, Infinity) }, "See all of it")));
    };
    const again = (n: number) => void o.land(n).then((next) => { if (next) draw(next, true); }, (e: unknown) => out.replaceChildren(el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e))));
    const why = (name: string): Check[] => { const c = see(name).checks; return c.some((x) => x.status === "fail") ? c.filter((x) => x.status === "fail") : c.slice(0, 1); };
    out.replaceChildren(
      title(right ? "All three pass." : state.caught ? "Found it." : TASK),
      who(["person", "gets the files"], ["rule", "checks each one"]),
      right ? el("p", { class: "lede" }, "Now they can go in one report.") : state.caught ? checkList(why(wrong!)) : el("p", { class: "lede" }, o.problem),
      right ? (state.next < MISTAKES.length ? row(button("Hide another mistake", () => again(state.next), "btn secondary")) : "") : state.caught ? row(button(wrong === QUERY ? "Run the queries again" : `Get the right one from ${launch.partner}`, () => again(-1))) : "",
      right ? carries(launch) : "",
      el("ul", { class: "landing" }, ...landed.map(card)),
      right || state.caught ? "" : row(button("I can't tell. Check them for me", () => pick(wrong!), "btn secondary")));
    if (focus) { o.changed(); o.say(right ? "All three files pass." : !state.picked ? TASK : state.caught ? `Wrong file found: ${why(wrong!)[0]!.label}` : "Not that one. It passes every check."); (right ? document.getElementById("next") : state.caught ? out.querySelector<HTMLElement>(".actions .btn") : out.querySelector<HTMLElement>(".landed.ok .btn") ?? out.querySelector<HTMLElement>(".landed .btn"))?.focus({ preventScroll: right }); if (right) window.scrollTo(0, 0); out.querySelector(".landed .tried")?.scrollIntoView({ block: "nearest" }); }
  };
  draw(o.box);
  return [out];
}

/** What this launch shares with the first one, and what is different. The pilot skips the steps it shares, so this is where a visitor sees them. */
export function carries(launch: Launch): HTMLElement {
  const same = ["Work out what connects", "AI writes the queries", "A person runs them", "A bad file stops the report"];
  const changed = [["Goes in", "Website clicks and store totals", "A PDF, a CSV and query results"], ["Reads it", "Our own teams", `${launch.partner}, and us`]];
  return el("section", { class: "carries", "aria-labelledby": "carries-h" }, el("h3", { id: "carries-h" }, "Same process, different launch"),
    el("ul", { class: "same" }, ...same.map((s) => el("li", {}, el("span", { class: "tick", "aria-hidden": "true" }, "="), s))),
    el("p", { class: "hint" }, "The first three were done for you here."),
    sheetTable(["What changed", "The game launch", "The partner pilot"], changed, "What changed"));
}

/** Columns by day. Only the highest, every day that ties for it, and the newest are labeled; the rest are in the drilldown. */
export function trend(t: NonNullable<Report["trend"]>, ledger: Ledger, num: Num): HTMLElement {
  const points = t.points.map((p) => ({ ...p, v: ledger.get(p.entry).value })), high = Math.max(...points.map((p) => p.v)), tops = points.filter((p) => p.v === high), last = points.at(-1)!;
  return el("section", { class: "trend" }, el("h3", {}, t.title),
    el("div", { class: "days", "aria-hidden": "true" }, ...points.map((p) => { const b = el("span", { class: tops.includes(p) || p === last ? "day marked" : "day" }); b.style.height = `${(p.v / high) * 100}%`; return b; })),
    el("p", { class: "ends", "aria-hidden": "true" }, el("span", {}, short(points[0]!.day)), el("span", {}, short(last.day))),
    el("p", { class: "marks" }, "Highest: ", num(ledger, tops[0]!.entry), ` on ${tops.map((p) => short(p.day)).join(" and ").replace(/ and (?=.* and )/g, ", ")}.`, ...(tops.includes(last) ? [] : [" Newest: ", num(ledger, last.entry), ` on ${short(last.day)}.`])));
}

/** The two copies are one page. Ours has the yellow parts, and only the other one can be sent. */
export function sendScreen(o: { launch: Launch; report: Report; ledger: Ledger; num: Num; inside: boolean; outputs: Output[]; href: (id: string) => string; flip: (id: string) => void; email: () => HTMLElement; drill: () => Child[]; ending: () => HTMLElement; say: (t: string) => void }): Child[] {
  const { launch, ledger, num } = o, partner = launch.partner!;
  const report: Report = o.inside ? { ...o.report, grids: [o.report.inside!, ...o.report.grids.slice(1)] } : o.report;
  const here = o.outputs[o.inside ? 1 : 0]!, [weeks, ...others] = report.grids, funnel = report.panels[0]!, top = ledger.get(funnel.bars[0]!.entry).value;
  const bar = (v: number) => { const b = el("span", { class: "bar" }); b.style.width = `${(v / top) * 100}%`; return b; };
  const sent = el("div", { "aria-live": "polite" });
  const send = () => {
    const bad = leaks(launch, report, ledger);
    sent.replaceChildren(checkList([bad.length
      ? { id: "share", label: `Stopped: this can't go to ${partner}`, status: "fail", detail: `It has ${bad.length} numbers made from our ad spend. ${sourcesOf(launch, bad[0]!).find((t) => t.internal)!.internal}` }
      : { id: "share", label: `Safe to send to ${partner}`, status: "pass", detail: `None of its ${printed(report).length} numbers come from a source we keep inside.` }]),
      bad.length ? row(button(`Switch to what ${partner} sees`, () => o.flip(o.outputs[0]!.id), "btn secondary")) : o.email());
    sent.scrollIntoView({ block: "nearest" });
  };
  return [
    el("nav", { class: "versions flip", "aria-label": "Versions" }, el("ul", {}, ...o.outputs.map((v) => el("li", {}, el("a", { href: o.href(v.id), ...(v === here ? { "aria-current": "page" } : {}), onclick: (e) => { e.preventDefault(); if (v !== here) o.flip(v.id); } }, v.label)))), el("p", { class: "hint" }, here.who)),
    who(["rule", "worked out every number"]),
    el("div", { class: `sheet copy ${o.inside ? "ours" : ""}` },
      title(report.headline),
      el("p", { class: "voice" }, report.might),
      o.inside ? el("p", { class: "only-us" }, ...report.ours!.map((x) => (typeof x === "string" ? x : num(ledger, x.entry)))) : null,
      el("section", { class: "panel" }, el("h3", {}, funnel.title), el("ul", {}, ...funnel.bars.map((b) => el("li", {}, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar(ledger.get(b.entry).value)), num(ledger, b.entry)))), el("p", { class: "hint" }, report.panelNote)),
      weekTable(weeks!, launch, ledger, num),
      report.trend ? trend(report.trend, ledger, num) : null,
      el("section", { class: "findings" }, ...others.map((g) => el("details", { class: "finding-row" }, el("summary", {}, el("h3", {}, g.title)), gridTable(g, ledger, num), el("p", { class: "hint" }, g.note))),
        o.inside ? el("details", { class: "finding-row" }, el("summary", {}, el("h3", {}, "Dig in by day and channel")), ...o.drill()) : null),
    ),
    el("section", { class: "send" }, who(["person", "decides what to send"], ["rule", "stops anything that stays inside"]), row(button(`Send this to ${partner}`, send)), sent),
    o.ending(),
  ];
}

/** Columns that hold inside numbers are yellow, so what's extra on our copy shows at a glance. */
function weekTable(g: Grid, launch: Launch, ledger: Ledger, num: Num): HTMLElement {
  const ours = g.columns.map((_, i) => i > 0 && g.rows.some((r) => r.entries[i - 1] && isPrivate(launch, ledger.get(r.entries[i - 1]!))));
  // A phone turns the table on its side, weeks across the top, so no column is cut off. The roles are spelled out because changing how a table is laid out can drop them.
  const table = el("table", { class: "grid", role: "table" },
    el("thead", { role: "rowgroup" }, el("tr", { role: "row" }, ...g.columns.map((c, i) => el("th", { scope: "col", role: "columnheader", class: `${i ? "n" : ""} ${ours[i] ? "secret" : ""}` }, c)))),
    el("tbody", { role: "rowgroup" }, ...g.rows.map((r) => el("tr", { role: "row" }, el("th", { scope: "row", role: "rowheader" }, r.label), ...r.entries.map((e, i) => el("td", { role: "cell", class: `n ${ours[i + 1] ? "secret" : ""}` }, e ? num(ledger, e) : ""))))));
  table.style.setProperty("--measures", String(g.columns.length)); table.style.setProperty("--weeks", String(g.rows.length));
  return el("section", { class: "week-table" }, el("h3", {}, g.title), el("div", scroller(g.title), table),  el("p", { class: "hint" }, g.note));
}
