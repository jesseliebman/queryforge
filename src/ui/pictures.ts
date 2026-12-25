import type { BothMeasures, MeaningCell } from "../core/compare";
import { monthVerdict, type MonthPoint } from "../core/causal";
import { el, scroller } from "./dom";

/*
 * Two pictures, drawn with plain elements. Every value is also written as text in the row, so neither needs a legend,
 * colour or hovering. The drawn part of each row is hidden from screen readers, which read the words.
 */
const whole = (v: number) => v.toLocaleString("en-US");
const span = (r: [number, number]) => `${whole(r[0])} to ${whole(r[1])}`;
const asTable = (id: string, label: string, head: string[], body: string[][]) =>
  el("details", { class: "mini as-table", id }, el("summary", {}, "See it as a table"),
    el("div", scroller(label), el("table", {}, el("caption", { class: "sr" }, label),
      el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))),
      el("tbody", {}, ...body.map(([first, ...rest]) => el("tr", {}, el("th", { scope: "row" }, first), ...rest.map((c) => el("td", {}, c))))))));

/** What the row says beside a month that fell outside its range. */
const sideText = (p: MonthPoint) => (p.side ? `${p.change!.size === "clear" ? "Well" : "Just"} ${p.side}` : "");

/** Is this month unusual? Twelve months, each against the range chance allows from the month before. */
export function monthsPicture(points: MonthPoint[], event: string): HTMLElement {
  const asked = points.find((p) => p.month === event)!;
  const judged = points.filter((p) => p.change);
  const unusual = judged.filter((p) => p.side);
  const all = points.flatMap((p) => [...(p.value === null ? [] : [p.value]), ...(p.range ?? [])]);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, ...all))) - 1);
  const lo = Math.floor(Math.min(...all) / step) * step;
  const hi = Math.max(lo + 1, Math.ceil(Math.max(...all) / step) * step);
  const at = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  const row = (p: MonthPoint) =>
    el("li", { class: `mo-row${p.side ? " out" : ""}${p === asked ? " asked-for" : ""}` },
      el("span", { class: "mo-name" }, p.name.slice(0, 3)),
      el("span", { class: "mo-track", "aria-hidden": "true" },
        p.range && el("span", { class: "mo-range", style: `left:${at(p.range[0])};right:calc(100% - ${at(p.range[1])})` }),
        p.value !== null && el("span", { class: "mo-dot", style: `left:${at(p.value)}` })),
      el("span", { class: "mo-value" }, p.value === null ? "n/a" : whole(p.value)),
      el("span", { class: "mo-label" }, sideText(p)));
  return el("section", { class: "picture", id: "months", "aria-labelledby": "months-h" },
    el("h3", { id: "months-h" }, `Is ${asked.name} unusual?`),
    el("p", { class: "verdict" }, monthVerdict(asked)),
    judged.length > 0 && el("p", { class: "pic-note" }, `${unusual.length} of ${judged.length} moves were more than chance.`),
    el("ol", { class: "mo" }, ...points.map(row)),
    el("p", { class: "pic-note" }, "Bar: the range if nothing had changed."),
    el("p", { class: "pic-note" }, `Scale: ${span([lo, hi])}.`),
    asTable("months-table", "Every month against its range", ["Month", "Count", "If nothing had changed", "This month", "Against earlier months"],
      points.map((p) => [p.name, p.value === null ? "n/a" : whole(p.value), p.range ? span(p.range) : p.value === null ? "n/a" : "No month before", p.change ? sideText(p) || "Inside the range" : "Can't tell", p.change?.placeText ?? "Can't tell"])));
}

/** Who stays, and who pays? Every channel on both measures. The switch redraws the rows in place, so focus stays on it. */
export function playPayPicture(measure: (freeOnly: boolean) => BothMeasures, startFree: boolean, flipped: (freeOnly: boolean, summary: string) => void): HTMLElement {
  const body = el("div", {});
  const bar = (name: string, kind: string, c: MeaningCell) => {
    const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
    return el("div", { class: `both-line ${kind}` },
      el("span", { class: "both-name" }, name),
      el("span", { class: "both-track", "aria-hidden": "true" },
        el("span", { class: "both-bar", style: `width:${pct(c.value)}` }),
        el("span", { class: "both-range", style: `left:${pct(c.bounds[0])};width:${pct(c.bounds[1] - c.bounds[0])}` })),
      el("span", { class: "both-value" }, `${c.percent} `, el("small", {}, c.range)));
  };
  const draw = (freeOnly: boolean) => {
    const m = measure(freeOnly);
    const who = freeOnly ? "free players" : "players";
    const wasOpen = body.querySelector("details")?.open ?? false;
    const most = [["playing", m.mostPlaying], ["paying", m.mostPaying]].map(([name, leader]) => `Most still ${name}: ${leader ?? "too close to call"}.`);
    const table = asTable("both-table", "Playing and paying, every channel", ["Channel", freeOnly ? "Free players" : "Players", "Still playing", "Likely range", "Still paying", "Likely range"],
      m.rows.map((r) => [r.label, whole(r.n), ...[r.playing, r.paying].flatMap((c) => (c ? [c.percent, c.range] : ["Too few", "Too few"]))]));
    table.open = wasOpen;
    body.replaceChildren(
      ...most.map((t) => el("p", { class: "verdict" }, t)),
      el("ul", { class: "both" }, ...m.rows.map((r) =>
        el("li", {}, el("div", { class: "both-who" }, el("strong", {}, r.label), ` ${whole(r.n)} ${who}`),
          ...(r.playing && r.paying ? [bar("Playing", "plays", r.playing), bar("Paying", "pays", r.paying)] : [el("div", { class: "both-few" }, "Too few players to compare.")])))),
      el("p", { class: "pic-note" }, "Lines and small numbers: likely ranges."),
      el("p", { class: "pic-note" }, "Scale: 0% to 100%."),
      table,
      el("h3", {}, "Which would you choose?"),
      el("ul", { class: "choose" },
        el("li", {}, el("strong", {}, "Playing"), ", if you want people who keep coming back."),
        el("li", {}, el("strong", {}, "Paying"), freeOnly ? ", if you want people who pay as they go." : ", if you want people who buy. A pass counts even if they quit.")));
    return `${freeOnly ? "Free players only" : "Everyone"}. ${most.join(" ")}`;
  };
  const box = el("input", { type: "checkbox", role: "switch", id: "passes-out", checked: startFree, onchange: () => flipped(box.checked, draw(box.checked)) });
  draw(startFree);
  return el("section", { class: "picture every-channel", id: "every-channel", "aria-labelledby": "both-h" },
    el("h2", { id: "both-h" }, "Who stays, and who pays?"),
    el("label", { class: "switch" }, box, "Leave out prepaid passes"),
    body);
}
