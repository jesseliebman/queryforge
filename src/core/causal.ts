import type { Frame } from "./frame";
import { runQuery } from "./execute";
import { fmt } from "./format";
import type { Filter, QueryResult, QuerySpec, Registry, Row } from "./types";

/** One thing the governed engine examined for a causal question, with the exact query behind it. */
export interface Examination {
  title: string;
  detail: string;
  spec: QuerySpec;
  sql: string;
}

export interface CausalSummary {
  metricLabel: string;
  scope: string;
  event: { label: string; value: string };
  previous?: { label: string; value: string };
  change?: string;
}

export interface CausalResponse {
  summary: CausalSummary;
  /** The shared frame: And / But / So, two takeaways, three steps. */
  frame: Frame;
  metricId: string;
  event: string;
  eventLabel: string;
  scope: string;
  know: string[];
  dontKnow: string[];
  wouldEstablish: string[];
  canExamine: Examination[];
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthName = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const prevMonth = (ym: string) => {
  const m = Number(ym.slice(5, 7));
  return m === 1 ? null : `${ym.slice(0, 4)}-${String(m - 1).padStart(2, "0")}`;
};
const pctChange = (from: number, to: number) => (from === 0 ? null : (to - from) / from);
const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;

function series(spec: QuerySpec, rows: Row[], reg: Registry): { result?: QueryResult; byMonth: Map<string, { v: number | null; n: number }> } {
  const out = runQuery(spec, rows, reg);
  const byMonth = new Map<string, { v: number | null; n: number }>();
  for (const r of out.result?.rows ?? []) byMonth.set(r.dims.signup_month as string, { v: r.values[spec.metrics[0] as string] ?? null, n: r.n });
  return { result: out.result, byMonth };
}

/**
 * Builds the four-part response to a causal question. Every number comes from the governed engine, and nothing
 * here concludes that the change was caused by anything.
 */
export function analyzeCausal(input: { metricId: string; event: string; filters: Filter[] }, rows: Row[], reg: Registry): CausalResponse {
  const { metricId, event, filters } = input;
  const m = reg.byId.get(metricId)!;
  const unit = reg.dataset.rowLabel;
  const scope = filters.length ? filters.map((f) => f.values.join(" or ")).join(", ") : `all ${unit}`;
  const prev = prevMonth(event);
  const eventLabel = monthName(event);
  const know: string[] = [];
  const examine: Examination[] = [];

  const target: QuerySpec = { metrics: [metricId], dimensions: ["signup_month"], filters };
  const t = series(target, rows, reg);
  const ev = t.byMonth.get(event);
  const earlier = [...t.byMonth.entries()].filter(([k]) => k < event).map(([, x]) => x.v).filter((v): v is number => v !== null);
  const baseline = earlier.length ? earlier.reduce((s, v) => s + v, 0) / earlier.length : null;
  const pv = prev ? t.byMonth.get(prev) : undefined;
  if (ev && ev.v !== null) {
    if (pv && pv.v !== null) {
      const ch = pctChange(pv.v, ev.v);
      know.push(`${m.label} (${scope}) was ${fmt(ev.v, m.format)} in ${eventLabel}, against ${fmt(pv.v, m.format)} in ${monthName(prev!)}${ch === null ? "" : ` (${signed(ch)})`}.`);
    } else know.push(`${m.label} (${scope}) was ${fmt(ev.v, m.format)} in ${eventLabel}.`);
    if (baseline !== null) {
      const all = [...t.byMonth.values()].map((x) => x.v).filter((v): v is number => v !== null);
      const rank = all.filter((v) => v > ev.v!).length + 1;
      know.push(`The average for the earlier months of 2025 was ${fmt(baseline, m.format)}. ${eventLabel} ranks ${rank} of ${all.length} months.`);
    }
  } else know.push(`There is no ${m.label.toLowerCase()} value for ${scope} in ${eventLabel}.`);
  examine.push({
    title: "Timing and baseline",
    detail: ev && baseline !== null && ev.v !== null ? `${eventLabel} is ${signed(pctChange(baseline, ev.v) ?? 0)} against the average of the earlier months. A change this size is visible in the data, but timing alone does not say why it happened.` : "Not enough earlier months to set a baseline.",
    spec: target,
    sql: runQuery(target, rows, reg).result?.sql ?? "",
  });

  // Did the rest of the business move too? If everything rose, a general seasonal lift is more likely.
  const chFilter = filters.find((f) => f.dimension === "channel");
  if (chFilter && prev) {
    const others = reg.dimensions.channel!.values.filter((v) => !chFilter.values.includes(v));
    const spec: QuerySpec = { metrics: [metricId], dimensions: ["signup_month"], filters: [...filters.filter((f) => f !== chFilter), { dimension: "channel", values: others }] };
    const o = series(spec, rows, reg);
    const a = o.byMonth.get(prev)?.v;
    const b = o.byMonth.get(event)?.v;
    if (a != null && b != null) {
      const ch = pctChange(a, b);
      const ours = ev && pv && ev.v !== null && pv.v !== null ? pctChange(pv.v, ev.v) : null;
      const verdict = ch !== null && ours !== null && Math.abs(ours) > Math.abs(ch) * 2 ? `The change is concentrated in ${chFilter.values.join(" or ")}: it fits an event aimed at that channel, and it also fits any other change that month.` : "The other channels moved by a similar amount, which would fit a general or seasonal lift.";
      examine.push({ title: "Other channels over the same months", detail: `All other channels together went from ${fmt(a, m.format)} to ${fmt(b, m.format)}${ch === null ? "" : ` (${signed(ch)})`}. ${verdict}`, spec, sql: o.result?.sql ?? "" });
    }
  }

  // Did the mix of who joined change? Only available when the metric can be cut by plan.
  if (m.dimensions.includes("plan") && prev) {
    const spec: QuerySpec = { metrics: [metricId], dimensions: ["signup_month", "plan"], filters: [...filters, { dimension: "signup_month", values: [prev, event] }] };
    const out = runQuery(spec, rows, reg);
    const get = (mo: string, plan: string) => out.result?.rows.find((r) => r.dims.signup_month === mo && r.dims.plan === plan)?.values[metricId] ?? 0;
    const share = (mo: string) => {
      const a = get(mo, "Annual") as number;
      const mth = get(mo, "Monthly") as number;
      return a + mth === 0 ? null : a / (a + mth);
    };
    const s1 = share(prev);
    const s2 = share(event);
    if (s1 !== null && s2 !== null)
      examine.push({ title: "Who joined: plan mix", detail: `Annual plans were ${Math.round(s1 * 100)}% of ${scope} sign-ups in ${monthName(prev)} and ${Math.round(s2 * 100)}% in ${eventLabel}. A shift this large means the people who joined were not simply more of the same.`, spec, sql: out.result?.sql ?? "" });
  }

  // Did the added members behave the same way afterwards? Day-30 retention is the earliest governed read.
  if (reg.byId.has("retention_d30") && prev) {
    const spec: QuerySpec = { metrics: ["retention_d30"], dimensions: ["signup_month"], filters: [...filters, { dimension: "signup_month", values: [prev, event] }] };
    const out = runQuery(spec, rows, reg);
    const a = out.result?.rows.find((r) => r.dims.signup_month === prev);
    const b = out.result?.rows.find((r) => r.dims.signup_month === event);
    const va = a?.values.retention_d30;
    const vb = b?.values.retention_d30;
    if (a && b && va != null && vb != null)
      examine.push({
        title: "What happened next: day-30 retention",
        detail: `Day-30 retention was ${fmt(va, "percent")} for the ${monthName(prev)} cohort (n=${a.n}) and ${fmt(vb, "percent")} for the ${eventLabel} cohort (n=${b.n}). Day 90 cannot be measured for ${eventLabel} members until they are old enough.`,
        spec,
        sql: out.result?.sql ?? "",
      });
  }

  const summary: CausalSummary = {
    metricLabel: m.label,
    scope,
    event: { label: eventLabel, value: ev && ev.v !== null ? fmt(ev.v, m.format) : "n/a" },
    previous: prev && pv && pv.v !== null ? { label: monthName(prev), value: fmt(pv.v, m.format) } : undefined,
    change: ev && pv && ev.v !== null && pv.v !== null && pctChange(pv.v, ev.v) !== null ? signed(pctChange(pv.v, ev.v) as number) : undefined,
  };

  const dontKnow = [
    `Whether anything in particular, such as an offer or campaign, produced the change in ${eventLabel}. Nothing in this data records who saw or received an offer, or what else changed that month.`,
    "What the change would have been without it. There is no comparison group that was held back.",
    "Whether the extra members are worth what they cost. Cost and revenue per member are not in this data.",
  ];
  const frame: Frame = {
    and: "the change is real in this data",
    but: "nothing here shows what produced it",
    so: "settle the cause before repeating the offer",
    left: { title: "What we know", lead: know[0] ?? "The change is visible in the data.", note: know.length > 1 ? `${know.length - 1} more under Dig in.` : undefined },
    right: { title: "What we do not know", lead: dontKnow[0]!, note: `${dontKnow.length - 1} more under Dig in.` },
    steps: [
      { title: "Record who saw the offer", detail: "Capture exposure for each member, so a comparison is possible next time." },
      { title: "Compare like with like", detail: "Other channels, plan mix and day-30 retention for the same months are under Dig in." },
      { title: "Hold a group out", detail: "Withhold the next offer from a random share of the audience and compare." },
    ],
  };

  return {
    summary,
    frame,
    metricId,
    event,
    eventLabel,
    scope,
    know,
    dontKnow,
    wouldEstablish: [
      "A randomized holdout: withhold the offer from a random share of the audience and compare sign-ups, plan mix and day-30 retention against those who received it.",
      "A staged rollout with start dates chosen in advance, so some groups act as a comparison for others.",
      "A measure and a window agreed before the offer starts, so the result is not chosen after the fact.",
    ],
    canExamine: examine,
  };
}
