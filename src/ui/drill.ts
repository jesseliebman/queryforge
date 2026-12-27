import { days, short } from "../core/dates";
import type { Entry, Ledger } from "../core/ledger";
import type { Choice, Drill, Grid, Results } from "../core/types";
import { type Child, el, scroller } from "./dom";

export type Num = (ledger: Ledger, id: string, when?: string) => HTMLElement;

/** A table of ledger numbers. The first number column gets a bar, so the eye finds the big rows. */
export function gridTable(g: Grid, ledger: Ledger, num: Num, when?: string, bars = -1): HTMLElement {
  const at = (r: Grid["rows"][number]): Entry | null => (bars >= 0 && r.entries[bars] ? ledger.get(r.entries[bars]!) : null);
  const max = Math.max(1, ...g.rows.map((r) => at(r)?.value ?? 0));
  return el("div", scroller(g.title), el("table", { class: "grid" },
    el("thead", {}, el("tr", {}, ...g.columns.map((c, i) => el("th", { scope: "col", class: i ? "n" : "" }, c)))),
    el("tbody", {}, ...g.rows.map((r) => el("tr", { class: r.few ? "few" : "" },
      el("th", { scope: "row" }, r.label, r.few ? el("span", { class: "chip" }, "Too few to read") : null),
      ...g.columns.slice(1).map((_, i) => {
        const cell = el("td", { class: "n" }, r.entries[i] ? num(ledger, r.entries[i]!, when) : "");
        if (i === bars && at(r)) { const b = el("span", { class: "mini", "aria-hidden": "true" }); b.style.width = `${(at(r)!.value / max) * 100}%`; cell.append(b); }
        return cell;
      }))))));
}

/** The version people can filter. Only what's under the controls is drawn again, so the keyboard keeps its place. */
export function drillView(drill: Drill, window: { start: string; end: string }, results: Results, choice: Choice, num: Num, title: (t: string) => HTMLElement, say: (t: string) => void, /** Whether a number stays inside, so it can be marked. */ secret: (e: Entry) => boolean = () => false, /** A page of its own opens on the headline and its table. The filters and totals are a line each. */ folded = false): Child[] {
  const all = days(window), out = el("div", { class: "drill-out" }), top = el("div", {});
  const presses: (() => void)[] = [];
  const pick = (label: string, options: [string, () => boolean, () => void][]) => el("div", { class: "pick", role: "group", "aria-label": label }, el("span", { class: "pick-name", "aria-hidden": "true" }, label), ...options.map(([text, on, set]) => {
    const b = el("button", { type: "button", class: "pill", onclick: () => { set(); draw(true); } }, text);
    presses.push(() => b.setAttribute("aria-pressed", String(on())));
    return b;
  }));
  const range = (from: string, to: string) => [() => choice.from === from && choice.to === to, () => { choice.from = from; choice.to = to; }] as const;
  const select = (key: "from" | "to", label: string) => {
    const s = el("select", { "aria-label": label }, ...all.map((d) => el("option", { value: d }, short(d))));
    s.addEventListener("change", () => { choice[key] = s.value; if (choice.from > choice.to) choice.from = choice.to = s.value; draw(true); });
    presses.push(() => { s.value = choice[key]; });
    return s;
  };
  const last = window.end, week = all.at(-7)!;
  const controls = el("div", { class: "controls" },
    pick("Show", [["Newest day", ...range(last, last)], ["Last 7 days", ...range(week, last)], ["All days", ...range(window.start, last)]]),
    el("div", { class: "pick" }, el("span", { class: "pick-name", "aria-hidden": "true" }, "Dates"), select("from", "From"), el("span", {}, "to"), select("to", "To")),
    pick(drill.filter, drill.only.map((o) => [o, () => choice.only === o, () => { choice.only = o; }])),
    pick("Rows", drill.by.map((b) => [b, () => choice.by === b, () => { choice.by = b; }])));
  function draw(changed: boolean): void {
    presses.forEach((f) => f());
    const page = drill.make(results, choice), when = `${choice.from} to ${choice.to}`;
    top.replaceChildren(title(page.short?.title ?? page.headline), ...(page.short ? [el("p", { class: "says" }, page.short.rest)] : []), el("p", { class: "voice" }, page.might));
    const open = !!out.querySelector("details[open]"), totals = [
      el("ul", { class: "cards" }, ...page.cards.map((c) => el("li", { class: c.entry && secret(page.ledger.get(c.entry)) ? "card secret" : "card" }, el("span", { class: "card-name" }, c.label), el("span", { class: `chip ${c.kind === "A hint" ? "hint-kind" : c.kind === "Counted" ? "counted" : ""}` }, c.kind), c.entry ? num(page.ledger, c.entry, when) : el("span", { class: "blank" }, "Not shown"), el("span", { class: "card-note" }, c.note)))),
      el("p", { class: "note" }, drill.note)], tables =
      page.grids.map((g) => el("section", { class: "drill-grid" }, el("h3", {}, g.title), gridTable(g, page.ledger, num, when, Math.max(0, g.columns.findIndex((c) => /^(Start|Go to a store)$/.test(c)) - 1)), el("p", { class: "hint" }, g.note)));
    out.replaceChildren(...(folded ? [...tables, el("details", { class: "trials", open }, el("summary", {}, el("h3", {}, "The totals")), ...totals)] : [totals[0]!, ...tables, totals[1]!]));
    if (changed) say(page.headline);
  }
  draw(false);
  return [top, folded ? el("details", { class: "trials no-print" }, el("summary", {}, el("h3", {}, "Filter it")), controls) : controls, out];
}
