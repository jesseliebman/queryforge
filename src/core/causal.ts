import type { Frame } from "./frame";
import { runQuery } from "./execute";
import { fmt } from "./format";
import { MIN_SAMPLE } from "./validate";
import type { Filter, QueryResult, QuerySpec, Registry, Row } from "./types";

/** An examination in a few words: the question, the answer, the numbers, and what the numbers are. */
export interface Clue { ask: string; answer: string; from?: string; to: string; of: string }

/** One thing the governed engine examined for a causal question, with the exact query behind it. */
export interface Examination {
  title: string;
  detail: string;
  clue: Clue;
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

/**
 * Two separate readings of one month's change. Neither says what caused it.
 * size: is the move from the month before more than chance usually makes? "slight" is only just over the line.
 * place: where the month sits against the ones before it. "unsure" means too few of them to say.
 */
export interface ChangeReading {
  size: "clear" | "slight" | "ordinary";
  place: "high" | "low" | "back" | "inside" | "unsure";
  placeText: string;
}

export interface CausalResponse {
  summary: CausalSummary;
  /** Missing when there is no month before to compare with. */
  change?: ChangeReading;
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
/** Two shares closer than this, and no further apart than chance, are "about the same". Wider than this, chance is named instead. */
const SAME_MIX = 0.1;
const SAME_STAY = 0.05;
const SAME_GROWTH = 0.1;
/**
 * How far apart two monthly counts are, in units of the wobble chance gives them (Poisson counts). Every metric a "why"
 * question can follow is a count. It treats sign-ups as independent, so it is the least wobble to expect.
 */
const wobbles = (a: number, b: number) => (a === b ? 0 : Math.abs(a - b) / Math.sqrt(a + b));
/** Past this, chance alone does it less than one time in twenty. */
const BEYOND_CHANCE = 1.96;
/** Past this, it is said without a hedge. Between the two it is only just over the line, and worded that way. */
const WELL_BEYOND = 3;
/** Fewer earlier months than this can't show what a normal month, a record or an average looks like. */
const ENOUGH_MONTHS = 3;
/** "Back near the average" means within this share of it. */
const NEAR = 0.1;
/** The counts that are no more than chance away from `before`, by the same rule as `wobbles`: solve |x - before| = 1.96 * sqrt(x + before) for x. */
export function chanceRange(before: number): [number, number] {
  const z2 = BEYOND_CHANCE ** 2;
  const reach = Math.sqrt(z2 * z2 + 8 * z2 * before);
  return [Math.max(0, Math.ceil(before + (z2 - reach) / 2)), Math.floor(before + (z2 + reach) / 2)];
}
const sizeOf = (w: number): ChangeReading["size"] => (w > WELL_BEYOND ? "clear" : w > BEYOND_CHANCE ? "slight" : "ordinary");
/** The same rule for two shares: how far apart they are in units of the wobble chance gives them, or "few" when either has too few players. */
function shareGap(a: number, aN: number, b: number, bN: number): ChangeReading["size"] | "few" {
  if (Math.min(aN, bN) < MIN_SAMPLE) return "few";
  const p = (a * aN + b * bN) / (aN + bN);
  return a === b ? "ordinary" : sizeOf(Math.abs(b - a) / Math.sqrt(p * (1 - p) * (1 / aN + 1 / bN)));
}
/** The same rule for two changes: is one pair of counts growing faster than the other by more than chance? Every count must be above zero. */
const growthGap = ([a, b]: [number, number], [x, y]: [number, number]) => sizeOf(Math.abs(Math.log(b / a) - Math.log(y / x)) / Math.sqrt(1 / a + 1 / b + 1 / x + 1 / y));
const gapText = {
  few: `At least one of them has fewer than ${MIN_SAMPLE} players measured, too few to compare.`,
  ordinary: "Chance alone can move two months this size by that much.",
  slight: "That is only a little beyond what chance usually does, so it is a hint and not a finding.",
};
const mean = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
const signed = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(Math.round(x * 100))}%`;

function series(spec: QuerySpec, rows: Row[], reg: Registry): { result?: QueryResult; byMonth: Map<string, { v: number | null; n: number }> } {
  const out = runQuery(spec, rows, reg);
  const byMonth = new Map<string, { v: number | null; n: number }>();
  for (const r of out.result?.rows ?? []) byMonth.set(r.dims.signup_month as string, { v: r.values[spec.metrics[0] as string] ?? null, n: r.n });
  return { result: out.result, byMonth };
}

const monthOnly = (ym: string) => monthName(ym).split(" ")[0]!;

/** Size and place for one month. The written answer and the monthly picture both read from here, so they can't disagree. */
function readMonth(byMonth: Map<string, { v: number | null; n: number }>, event: string) {
  const prev = prevMonth(event);
  const valuesBefore = (end: string) => [...byMonth.entries()].filter(([k]) => k < end).map(([, x]) => x.v).filter((v): v is number => v !== null);
  const earlier = valuesBefore(event);
  // The usual level leaves the month before out, or a spike would drag up the very average it is judged against.
  const usual = prev === null ? [] : valuesBefore(prev);
  const now = byMonth.get(event)?.v ?? null;
  // A month with no row had nobody in it.
  const before = (prev ? byMonth.get(prev)?.v : undefined) ?? 0;
  let change: ChangeReading | undefined;
  if (now !== null && prev && earlier.length) {
    const size = sizeOf(wobbles(now, before));
    const place =
      earlier.length < ENOUGH_MONTHS ? "unsure"
        : now > Math.max(...earlier) ? "high"
          : now < Math.min(...earlier) ? "low"
            : size !== "ordinary" && usual.length >= ENOUGH_MONTHS && Math.abs(now - mean(usual)) <= NEAR * mean(usual) ? "back"
              : "inside";
    const placeText = {
      unsure: "Too few earlier months to know what's normal.",
      high: "The highest month so far.",
      low: "The lowest month so far.",
      back: `Back near the average before ${monthOnly(prev)}.`,
      inside: now === before ? "The same as the month before." : `Not a new ${now > before ? "high" : "low"}.`,
    }[place];
    change = { size, place, placeText };
  }
  return { now, before, earlier, usual, change };
}

/** One month in the picture. */
export interface MonthPoint {
  month: string;
  name: string;
  /** Missing when nobody is on record. */
  value: number | null;
  /** Where chance alone would put it, going by the month before. Missing when there is no month before. */
  range?: [number, number];
  change?: ChangeReading;
  /** Which side of the range it fell. Missing when it is inside, or there is no range. */
  side?: "above" | "below";
}

/** The picture's answer to "Is this month unusual?", from the same reading as the story. */
export const monthVerdict = (p: MonthPoint): string =>
  p.value === null ? "Nobody is on record."
    : !p.change ? "No earlier month to compare."
      : { clear: "Yes. Look into it.", slight: "Maybe. It's only a hint.", ordinary: "No. Leave it." }[p.change.size];

/** Every month of the year, each read by the rule the written answer uses. It's the query behind "Was it more than chance?". */
export function monthlyPicture(input: { metricId: string; filters: Filter[] }, rows: Row[], reg: Registry): MonthPoint[] {
  const { byMonth } = series({ metrics: [input.metricId], dimensions: ["signup_month"], filters: input.filters }, rows, reg);
  return reg.dimensions.signup_month!.values.map((month): MonthPoint => {
    const { now, before, change } = readMonth(byMonth, month);
    return { month, name: monthOnly(month), value: now, ...(change && { range: chanceRange(before), change, ...(change.size !== "ordinary" && { side: now! > before ? "above" as const : "below" as const }) }) };
  });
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
  const { now, before, earlier, usual, change } = readMonth(t.byMonth, event);
  const pv = prev ? t.byMonth.get(prev) : undefined;
  const word = now !== null && now > before ? "rise" : "dip";
  if (ev && ev.v !== null) {
    if (pv && pv.v !== null) {
      const ch = pctChange(pv.v, ev.v);
      know.push(`${m.label} (${scope}) was ${fmt(ev.v, m.format)} in ${eventLabel}, against ${fmt(pv.v, m.format)} in ${monthName(prev!)}${ch === null ? "" : ` (${signed(ch)})`}.`);
    } else know.push(`${m.label} (${scope}) was ${fmt(ev.v, m.format)} in ${eventLabel}.`);
    if (change?.place === "unsure") know.push(`Only ${earlier.length} earlier ${earlier.length === 1 ? "month is" : "months are"} on record, too few to say what a normal month looks like.`);
    else if (change) {
      const all = [...t.byMonth.values()].map((x) => x.v).filter((v): v is number => v !== null);
      const rank = all.filter((v) => v > ev.v!).length + 1;
      know.push(`The average for the ${change.place === "back" ? `months before ${monthName(prev!)}` : "earlier months of 2025"} was ${fmt(mean(change.place === "back" ? usual : earlier), m.format)}. ${eventLabel} ranks ${rank} of ${all.length} months.`);
    }
  } else know.push(`There is no ${m.label.toLowerCase()} value for ${scope} in ${eventLabel}.`);
  const sizeText = {
    clear: "That is well beyond what chance usually does to two months this size. Size alone does not say why it happened.",
    slight: "That is only a little beyond what chance usually does to two months this size, so it is a hint and not a finding.",
    ordinary: "Chance alone can move two months this size by that much, so there may be nothing to explain.",
  };
  examine.push({
    title: "Timing and baseline",
    detail: change ? `${eventLabel} was ${fmt(now, m.format)}, against ${fmt(before, m.format)} the month before. ${sizeText[change.size]} ${change.placeText}` : now === null ? `Nobody is on record for ${eventLabel}, so there is nothing to compare.` : "There is no earlier month to compare it with.",
    clue: {
      ask: "Was it more than chance?",
      answer: !change ? (now === null ? "Nobody to compare." : "No earlier month to compare.") : { clear: "Yes. Chance rarely moves it this much.", slight: "Probably, but only just.", ordinary: now === before ? "No. Nothing moved." : `No. A ${word} this small is ordinary.` }[change.size],
      from: change && fmt(before, m.format),
      to: change ? fmt(now, m.format) : "n/a",
      of: `${m.additive && metricId === "players_signed_up" ? "Sign-ups" : m.label}, against the month before`,
    },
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
      const ours = pctChange(before, now ?? 0);
      const names = chFilter.values.join(" or ");
      const few = Math.min(before, now ?? 0, a, b) < MIN_SAMPLE;
      const theirs = sizeOf(wobbles(a, b));
      const own = sizeOf(wobbles(before, now ?? 0));
      const gap = few ? "ordinary" : growthGap([before, now!], [a, b]);
      const [answer, verdict] = ((): [string, string] => {
        if (few || ch === null || ours === null) return ["Too few players to tell.", `One of these months has fewer than ${MIN_SAMPLE} players, too few to compare.`];
        if (theirs === "ordinary") {
          if (own === "ordinary") return ["No more than chance.", `Chance alone can move them by that much, and ${names} too.`];
          if (gap === "ordinary") return ["Not clearly.", `Chance alone can move them by that much. But ${names} did not clearly move by more.`];
          return [gap === "slight" ? `Probably just ${names}.` : `No. Just ${names}.`, `The change is ${gap === "slight" ? "probably " : ""}concentrated in ${names}: it fits an event aimed at that channel, and it also fits any other change that month.`];
        }
        if (theirs === "slight") return ["Probably, but only just.", "That is only a little beyond what chance usually does, so it is a hint and not a finding."];
        if (gap === "ordinary")
          return Math.abs(ours - ch) <= SAME_GROWTH
            ? ["Yes, about as much.", `${names} and the other channels moved by a similar amount, which would fit a general or seasonal shift.`]
            : ["Yes, they moved too.", `The gap between them and ${names} could be chance.`];
        const probably = gap === "slight" ? "probably " : "";
        if (Math.abs(ch) > Math.abs(ours)) return [probably ? "Yes, probably by more." : "Yes, and by more.", `The larger move was ${probably}in the other channels, not in ${names}.`];
        if (Math.sign(ch) === Math.sign(ours)) return [`Yes, but ${probably}by less.`, `All channels moved the same way, ${names} ${probably}more so.`];
        return ["Yes, but the other way.", `${names} moved one way and the other channels moved the other.`];
      })();
      examine.push({ title: "Other channels over the same months", detail: `All other channels together went from ${fmt(a, m.format)} to ${fmt(b, m.format)}${ch === null ? "" : ` (${signed(ch)})`}. ${verdict}`, clue: { ask: "Did other channels move too?", answer, from: fmt(a, m.format), to: fmt(b, m.format), of: "Sign-ups everywhere else" }, spec, sql: o.result?.sql ?? "" });
    }
  }

  // Did the mix of who joined change? Only available when the metric can be cut by plan.
  if (m.dimensions.includes("plan") && prev) {
    const spec: QuerySpec = { metrics: [metricId], dimensions: ["signup_month", "plan"], filters: [...filters, { dimension: "signup_month", values: [prev, event] }] };
    const out = runQuery(spec, rows, reg);
    const get = (mo: string, plan: string) => out.result?.rows.find((r) => r.dims.signup_month === mo && r.dims.plan === plan)?.values[metricId] ?? 0;
    const share = (mo: string) => {
      const a = get(mo, "Season Pass") as number;
      const mth = get(mo, "Free") as number;
      return a + mth === 0 ? null : { v: a / (a + mth), n: a + mth };
    };
    const from = share(prev);
    const to = share(event);
    if (from && to) {
      const [s1, s2] = [from.v, to.v];
      const gap = shareGap(s1, from.n, s2, to.n);
      const same = Math.abs(s2 - s1) < SAME_MIX;
      const more = s2 > s1 ? "More" : "Fewer";
      const answer = { few: "Too few players to tell.", ordinary: same ? "No. About the same mix." : "The gap could be chance.", slight: `Probably. ${more} paid up front.`, clear: `Yes. ${more} of them paid up front.` }[gap];
      examine.push({ title: "Who joined: pass mix", detail: `Season Passes were ${Math.round(s1 * 100)}% of ${scope} sign-ups in ${monthName(prev)} and ${Math.round(s2 * 100)}% in ${eventLabel}. ${gap === "clear" ? "A shift this large means the people who joined were not simply more of the same." : gap === "ordinary" && same ? "The pass mix barely moved." : gapText[gap]}`, clue: { ask: "Did different people join?", answer, from: `${Math.round(s1 * 100)}%`, to: `${Math.round(s2 * 100)}%`, of: "Bought a Season Pass" }, spec, sql: out.result?.sql ?? "" });
    }
  }

  // Did the added players behave the same way afterwards? Day-30 retention is the earliest governed read.
  if (reg.byId.has("retention_d30") && prev) {
    const spec: QuerySpec = { metrics: ["retention_d30"], dimensions: ["signup_month"], filters: [...filters, { dimension: "signup_month", values: [prev, event] }] };
    const out = runQuery(spec, rows, reg);
    const a = out.result?.rows.find((r) => r.dims.signup_month === prev);
    const b = out.result?.rows.find((r) => r.dims.signup_month === event);
    const va = a?.values.retention_d30;
    const vb = b?.values.retention_d30;
    // Day 90 is measurable for the event month only once its last sign-up is 90 days old.
    const lastDay = Date.UTC(Number(event.slice(0, 4)), Number(event.slice(5, 7)), 0);
    const day90Ready = lastDay + 90 * 86400000 <= Date.parse(reg.dataset.asOf + "T00:00:00Z");
    if (a && b && va != null && vb != null) {
      const gap = shareGap(va, a.n, vb, b.n);
      const more = vb > va ? "more" : "less";
      const answer = { few: "Too few players to tell.", ordinary: Math.abs(vb - va) < SAME_STAY ? "About the same as before." : "The gap could be chance.", slight: `Probably ${more}, but only just.`, clear: `${vb > va ? "More" : "Less"} than the month before.` }[gap];
      examine.push({
        title: "What happened next: day-30 retention",
        detail: `Day-30 retention was ${fmt(va, "percent")} for the ${monthName(prev)} cohort (n=${a.n}) and ${fmt(vb, "percent")} for the ${eventLabel} cohort (n=${b.n}). ${gap === "clear" ? "" : `${gapText[gap]} `}${day90Ready ? `${eventLabel} players are also old enough to measure at day 90.` : `Day 90 cannot be measured for all ${eventLabel} players until they are old enough.`}`,
        clue: { ask: "Did they stick around?", answer, from: `${Math.round(va * 100)}%`, to: `${Math.round(vb * 100)}%`, of: "Still playing after 30 days" },
        spec,
        sql: out.result?.sql ?? "",
      });
    }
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
    "Whether the extra players are worth what they cost. Cost and revenue per player are not in this data.",
  ];
  const frame: Frame = {
    ...(now === null
      ? { and: `nobody is on record for ${eventLabel}`, but: "an empty month can't be compared", so: "pick a month with more players" }
      : !change
      ? { and: `${eventLabel} is on record`, but: "there is no earlier month to compare it with, so no change can be shown", so: "pick a later month, or bring in the year before" }
      : change.size === "ordinary"
        ? { and: now === before ? `it's the same as ${monthOnly(prev!)}` : `it's ${word === "rise" ? "up" : "down"} ${fmt(Math.abs(now - before), m.format)} ${Math.abs(now - before) === 1 ? "player" : unit} from ${monthOnly(prev!)}`, but: "chance alone can move it that much", so: "don't look for a cause yet" }
        : change.size === "slight"
          ? { and: "it's a little more than chance usually makes", but: "the numbers don't show why", so: "treat it as a hint, not a finding" }
          : { and: "chance rarely moves it this much", but: "the numbers don't show why", so: "find the cause before acting on it" }),
    left: { title: "What we know", lead: know[0] ?? "The change is visible in the data.", note: know.length > 1 ? `${know.length - 1} more in the evidence below.` : undefined },
    right: { title: "What we do not know", lead: dontKnow[0]!, note: `${dontKnow.length - 1} more in the evidence below.` },
    steps: [
      { title: "Record who saw the offer", detail: "Capture exposure for each player, so a comparison is possible next time." },
      { title: "Compare like with like", detail: "Other channels, pass mix and day-30 retention for the same months are in the evidence below." },
      { title: "Hold a group out", detail: "Withhold the next offer from a random share of the audience and compare." },
    ],
  };

  return {
    summary,
    change,
    frame,
    metricId,
    event,
    eventLabel,
    scope,
    know,
    dontKnow,
    wouldEstablish: [
      "A randomized holdout: withhold the offer from a random share of the audience and compare sign-ups, pass mix and day-30 retention against those who received it.",
      "A staged rollout with start dates chosen in advance, so some groups act as a comparison for others.",
      "A measure and a window agreed before the offer starts, so the result is not chosen after the fact.",
    ],
    canExamine: examine,
  };
}
