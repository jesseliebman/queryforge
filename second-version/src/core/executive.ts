import type { DecisionBrief } from "./brief";
import { fmt, fmtRange, say } from "./format";
import { metricFor } from "./registry";
import { MIN_SAMPLE } from "./validate";
import { runQuery } from "./execute";
import { AS_OF } from "./data";
import type { Frame, Step } from "./frame";
export type { Frame, Step } from "./frame";
import type { QueryResult, QuerySpec, RawMetric, Registry, ResultRow, Row } from "./types";

export type Level = "good" | "caution" | "open";

/** One of the three separate questions a reader should not blur into a single confidence score. */
export interface Indicator {
  id: "measurement" | "comparability" | "readiness";
  title: string;
  value: string;
  level: Level;
  detail: string;
}

export interface ContextItem {
  id: "maturity" | "comparability" | "sample" | "causality" | "readiness";
  title: string;
  /** Always visible. */
  statement: string;
  /** Behind an expander: why it matters, in plain words. */
  why: string;
  level: Level;
}

export interface RankRow {
  label: string;
  value: number | null;
  text: string;
  range?: [number, number];
  n: number;
  /** Fewer than the minimum measured: shown, never ranked. */
  thin: boolean;
}

/** The shape of the answer decides how it is presented. One design philosophy, different presentations. */
export type ResultKind = "compare" | "single" | "count" | "time" | "early" | "sparse";

export interface PersonRow {
  label: string;
  sub: string;
  /** Out of ten, rounded, for the people icons. */
  outOfTen: number;
  percent: string;
  range: string;
  lead: boolean;
}

export interface Fact {
  label: string;
  value: string;
  note: string;
}

/** What each of the three readers needs, derived from one result. Level 1 = answer, Level 2 = context. */
export interface ExecutiveSummary {
  definition: string;
  headline: string;
  facts: Fact[];
  ranking: RankRow[];
  /** The row to highlight, when one is clearly ahead. */
  leader?: string;
  /** Upper end of the chart scale (a rate between 0 and 1, or a count). */
  scaleMax: number;
  isPercent: boolean;
  statusLabel: string;
  statusLevel: "pass" | "warn";
  /** What the caution is, in one short sentence. Empty when every check passed. */
  statusReason: string;
  indicators: Indicator[];
  keyCaveat: string;
  kind: ResultKind;
  /** One short line for the answer card. The full sentence stays in keyCaveat. */
  shortCaveat: string;
  /** Comparison of two groups as people out of ten. */
  people: PersonRow[];
  /** How many groups the two-group picture leaves out. They are all in the evidence. */
  others: number;
  /** One line under the headline saying what the pictures count. */
  perTen: string;
  /** And / But / So: the setup, the twist, the outcome. */
  story?: { and: string; but: string; so: string };
  /** What holds up, and what is still open. */
  keep?: { lead: string; proofs: { value: string; label: string }[]; note: string };
  open?: { lead: string; note: string };
  /** Next steps in proportion to the evidence. */
  steps: Step[];
  /** The frame every result shares: And / But / So, two takeaways, three steps. */
  frame: Frame;
  /** True when the note under the open question only says what the visible cautions say again. The page then leaves it out. */
  openNoteRepeats: boolean;
  /** When nothing can be measured yet: when it can. */
  early?: { first: string; all: string; days: number; asOf: string; n: number };
  nextDecision: string;
  context: ContextItem[];
  strengthen: string[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (m: RawMetric) => m.shortLabel ?? m.label.toLowerCase();
/** Everyday names for the label over an answer. The registry name stays in the evidence and the audit record. */
const PLAIN_NAME: Record<string, string> = {
  players_signed_up: "Players who signed up",
  retention_d30: "Still playing after 30 days",
  retention_d90: "Still playing after 90 days",
  paid_retention_d90: "Still paying after 90 days",
  activity_rate_d90_all: "Playing at day 90, counting players too new to tell (draft)",
};
export const plainName = (m: Pick<RawMetric, "id" | "label">) => PLAIN_NAME[m.id] ?? m.label;
const label = (r: ResultRow, dims: string[]) => dims.map((d) => say(r.dims[d])).join(" · ") || "Total";
const COVARIATE_WORDS: Record<string, string> = { plan: "pass mix", signup_quarter: "sign-up timing" };

/** Turns the V202 message into plain sentences, one per group that stands out. */
function comparabilityStatement(message: string): string {
  const body = message.replace(/\. A gap between groups.*$/, "");
  return body
    .split("; ")
    .map((seg) => {
      const m = seg.match(/^(.+?): (\d+)% (.+?) against (\d+)% overall \((.+)\)$/);
      if (!m) return seg;
      const [, g, a, v, b, cov] = m;
      return cov === "player type" ? `${g} has a different pass mix: ${a}% on ${v} against ${b}% overall.` : `${g} joined at a different time: ${a}% in ${v} against ${b}% overall.`;
    })
    .join(" ");
}

/** The caution that matters most, in one sentence a first-time visitor can read. The rest are in the evidence. */
function cautionReason(result: QueryResult, m: RawMetric, dims: string[]): string {
  const warned = (code: string) => result.checks.find((c) => c.code === code && c.status === "warn");
  if (warned("V103")) return "No players matched.";
  if (warned("V008")) return "Nobody has checked this number yet.";
  if (warned("V201")) return warned("V201")!.title === "No one old enough to measure" ? "Nobody joined long enough ago." : "Most of these players joined too recently to count.";
  const mix = warned("V202")?.message.replace(/\. A gap between groups.*$/, "").split("; ") ?? [];
  if (mix.length > 1) return "The groups are made up of different kinds of players.";
  const [, group, share, value, overall, what] = mix[0]?.match(/^(.+?): (\d+)% (.+?) against (\d+)% overall \((.+)\)$/) ?? [];
  if (group) return what !== "player type" ? `${say(group)} players joined at a different time of year.` : `A ${Number(share) > Number(overall) === (value !== "Free") ? "bigger" : "smaller"} share of ${say(group)} players paid up front.`;
  if (warned("V102")) {
    const small = result.rows.filter((r) => r.n < MIN_SAMPLE);
    if (!dims.length) return "Too few players to rely on.";
    return small.length > 1 ? `${small.length} groups have too few players to trust.` : `${label(small[0]!, dims)} has ${m.additive ? `fewer than ${MIN_SAMPLE} players` : "too few players to rank"}.`;
  }
  return "";
}

export function buildExecutive(spec: QuerySpec, result: QueryResult, brief: DecisionBrief, reg: Registry, rows?: Row[]): ExecutiveSummary {
  const m = metricFor(reg, spec.metrics[0]!, spec.filters);
  const unit = reg.dataset.rowLabel;
  const dims = spec.dimensions;
  const isTime = dims.some((d) => d === "signup_month" || d === "signup_quarter");
  const isPercent = m.format === "percent";
  const checks = result.checks;
  const v202 = checks.find((c) => c.code === "V202" && c.status === "warn");
  const v201 = checks.find((c) => c.code === "V201");
  const noOneOld = checks.find((c) => c.code === "V201" && c.title === "No one old enough to measure");

  const measured = (r: ResultRow) => r.values[m.id] !== null && r.values[m.id] !== undefined && (m.additive || r.n >= MIN_SAMPLE);
  const ranked = result.rows.filter(measured);
  const thin = result.rows.filter((r) => !measured(r));
  const sorted = [...ranked].sort((a, b) => (b.values[m.id] as number) - (a.values[m.id] as number));
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  /** The question can ask for the low end. The answer then leads with the lowest group, never the highest. */
  const low = spec.rank === "lowest";
  const lead = low ? bottom : top;
  const other = low ? top : bottom;
  const val = (r: ResultRow) => fmt(r.values[m.id] ?? null, m.format);
  const rangeText = (r: ResultRow) => (r.ranges[m.id] ? `95% range ${fmtRange(r.ranges[m.id]!)}` : "");

  // ---- chart rows: measured rows (ranked, or chronological for time) then thin rows, which are never ranked ----
  const toRow = (r: ResultRow, isThin: boolean): RankRow => ({ label: label(r, dims), value: r.values[m.id] ?? null, text: val(r), range: r.ranges[m.id], n: r.n, thin: isThin });
  const ordered = isTime ? result.rows.map((r) => toRow(r, !measured(r))) : [...(low ? [...sorted].reverse() : sorted).map((r) => toRow(r, false)), ...thin.map((r) => toRow(r, true))];
  const ranking = dims.length ? ordered : [];
  const peak = Math.max(0, ...ordered.map((r) => r.range?.[1] ?? r.value ?? 0));
  const scaleMax = isPercent ? Math.min(1, Math.ceil(peak * 10) / 10 || 1) : peak || 1;

  /** True only when the two 95% ranges do not overlap. */
  const clearLead = (a: ResultRow, b: ResultRow) => !!a.ranges[m.id] && !!b.ranges[m.id] && a.ranges[m.id]![0] > b.ranges[m.id]![1];

  // ---- headline and the facts under it ----
  let headline: string;
  const facts: Fact[] = [];
  if (noOneOld && ranked.length === 0) {
    headline = "Too early to tell.";
    facts.push({ label: m.label, value: "n/a", note: "No one matched is old enough yet. This is not 0%." });
  } else if (!dims.length) {
    const r = result.rows[0]!;
    headline = isPercent && r.n < MIN_SAMPLE ? `Only ${r.n} ${unit} measured: too few to rely on.` : m.additive || !isPercent ? `${val(r)} ${short(m)}.` : `${cap(short(m))} is ${val(r)}.`;
    facts.push({ label: m.label, value: val(r), note: `${r.n.toLocaleString("en-US")} ${unit} measured${rangeText(r) ? " · " + rangeText(r) : ""}` });
  } else if (top && bottom && top !== bottom) {
    const timeDim = dims.find((d) => d === "signup_month" || d === "signup_quarter")!;
    const timeWord = timeDim ? reg.dimensions[timeDim]!.label.toLowerCase() : "";
    const [first, second] = low ? [bottom, top] : [top, bottom];
    const name = label(first, dims);
    headline = isTime ? (m.additive ? `${name} brought the ${low ? "fewest" : "most"} ${short(m)}.` : clearLead(top, bottom) ? `${cap(short(m))} is ${low ? "lowest" : "highest"} for ${name}.` : `${cap(short(m))} does not clearly differ by ${timeWord}.`) : m.additive ? `${name} brings the ${low ? "fewest" : "most"} ${short(m)}.` : `${name} ${low ? "is lowest" : "leads"} on ${short(m)}.`;
    for (const r of [first, second]) facts.push({ label: label(r, dims), value: val(r), note: `${r.n.toLocaleString("en-US")} ${unit}${rangeText(r) ? " · " + rangeText(r) : ""}` });
  } else if (top) {
    headline = `Only ${label(top, dims)} has enough ${unit} to report.`;
    facts.push({ label: label(top, dims), value: val(top), note: `${top.n.toLocaleString("en-US")} ${unit} measured` });
  } else {
    headline = `Too few ${unit} to compare.`;
    facts.push({ label: m.label, value: "n/a", note: `No group has ${MIN_SAMPLE} ${unit} measured.` });
  }

  // ---- what kind of answer is this? The kind decides how it is shown. ----
  const separate = !!(top && bottom && clearLead(top, bottom));
  let kind: ResultKind;
  if (noOneOld && ranked.length === 0) kind = "early";
  else if (!dims.length) kind = "single";
  else if (isTime) kind = "time";
  else if (top && bottom && top !== bottom) kind = isPercent && !m.additive ? "compare" : "count";
  else kind = "sparse";
  const pct0 = (v: number) => `${Math.round(v * 100)}%`;
  const person = (r: ResultRow, lead: boolean): PersonRow => ({
    label: label(r, dims),
    sub: `${r.n.toLocaleString("en-US")} ${unit} measured`,
    outOfTen: Math.max(0, Math.min(10, Math.round((r.values[m.id] as number) * 10))),
    percent: pct0(r.values[m.id] as number),
    range: r.ranges[m.id] ? `${Math.round(r.ranges[m.id]![0] * 100)} to ${Math.round(r.ranges[m.id]![1] * 100)}` : "",
    lead,
  });
  let people: PersonRow[] = [];
  if (kind === "compare") people = [person(lead!, true), person(other!, false)];
  else if (kind === "single" && isPercent && result.rows[0]?.values[m.id] != null && result.rows[0].n >= MIN_SAMPLE) people = [person(result.rows[0]!, true)];
  if (kind === "compare" && m.story?.headline) {
    const ratio = (top!.values[m.id] as number) / ((bottom!.values[m.id] as number) || 1);
    const more = `${separate && ratio >= 1.5 ? "far " : ""}${low ? "fewer" : "more"}`;
    headline = separate ? m.story!.headline!.replace("{top}", label(lead!, dims)).replace("{more}", more) : `${label(top!, dims)} and ${label(bottom!, dims)} are too close to call.`;
  }
  const perTen = m.story?.perTen ?? "";

  // ---- does the gap survive when the same kind of player is compared? (symphony: channel x plan) ----
  let keep: ExecutiveSummary["keep"];
  let andLine = "";
  if (kind === "compare" && m.story && rows) {
    const fixedDims = new Set([...spec.dimensions, ...spec.filters.map((f) => f.dimension)]);
    const covDim = reg.comparability.covariates
      .map((col) => Object.entries(reg.dimensions).find(([, d]) => d.column === col))
      .find((e): e is [string, (typeof reg.dimensions)[string]] => !!e && e[0] !== "signup_quarter" && e[0] !== "signup_month" && !fixedDims.has(e[0]) && spec.dimensions.length === 1);
    if (covDim) {
      const [covId, cov] = covDim;
      const within = runQuery({ ...spec, dimensions: [spec.dimensions[0]!, covId] }, rows, reg).result;
      const proofs: { value: string; label: string }[] = [];
      let holds = !!within;
      let thinCell = false;
      for (const v of cov.values) {
        const a = within?.rows.find((r) => r.dims[spec.dimensions[0]!] === top!.dims[spec.dimensions[0]!] && r.dims[covId] === v);
        const b = within?.rows.find((r) => r.dims[spec.dimensions[0]!] === bottom!.dims[spec.dimensions[0]!] && r.dims[covId] === v);
        if (!a || !b || a.n < MIN_SAMPLE || b.n < MIN_SAMPLE || a.values[m.id] == null || b.values[m.id] == null) { holds = false; thinCell = true; continue; }
        proofs.push({ value: `${pct0(a.values[m.id] as number)} vs ${pct0(b.values[m.id] as number)}`, label: `${v} players` });
        if (!clearLead(a, b)) holds = false;
      }
      if (proofs.length) {
        const covWord = cov.label.toLowerCase();
        const names = `${label(top!, dims)} and ${label(bottom!, dims)}`;
        // Say only what was tested. An overlap inside one plan is not evidence that plan explains the gap.
        keep = !separate
          ? { lead: "The gap is small enough to be luck.", proofs, note: `Holding ${covWord} fixed does not change that: treat ${names} as level.` }
          : holds
          ? { lead: "The gap is not just about who bought a pass.", proofs, note: `${label(top!, dims)} first. Free or Season Pass, the gap is about the same, so passes do not explain it.` }
          : { lead: "The gap looks bigger than luck, though this is not a formal test.", proofs, note: thinCell ? `Too few ${unit} to test it inside every ${covWord}, so ${covWord} mix could still explain part of it.` : `It is not clear inside every ${covWord}, so ${covWord} mix could explain part of it.` };
        andLine = !separate ? "the gap is small enough to be luck" : holds ? `${cov.values.join(" and ")} both show it` : thinCell ? `the gap looks bigger than luck, though there are too few ${unit} to check it inside every ${covWord}` : `the gap looks bigger than luck, though not inside every ${covWord}`;
      }
    }
    // Paying can't be compared across player types, but it can be checked with the prepaid ones taken out.
    const only = covDim && m.allowedFilters?.[covDim[0]]?.[0];
    if (!keep && separate && covDim && only) {
      const [covId, cov] = covDim;
      const left = runQuery({ ...spec, filters: [...spec.filters, { dimension: covId, values: [only] }] }, rows, reg).result;
      const [a, b] = [top!, bottom!].map((g) => left?.rows.find((r) => r.dims[spec.dimensions[0]!] === g.dims[spec.dimensions[0]!]));
      if (a && b && a.n >= MIN_SAMPLE && b.n >= MIN_SAMPLE) {
        const who = only.toLowerCase();
        const reads = clearLead(a, b) ? "same" : clearLead(b, a) ? "opposite" : "unclear";
        const others = cov.values.filter((v) => v !== only).join(" and ");
        keep = {
          lead: { same: `The gap is there among ${who} players too.`, opposite: `Among ${who} players, it's the other way round.`, unclear: `Among ${who} players, the gap isn't clear.` }[reads],
          proofs: [{ value: `${pct0(a.values[m.id] as number)} vs ${pct0(b.values[m.id] as number)}`, label: `${cap(who)} players, ${label(top!, dims)} first` }],
          note: `A ${others} counts as paying whether or not they still play.`,
        };
        andLine = { same: `${who} players show it too`, opposite: `${who} players show the opposite`, unclear: `it isn't clear among ${who} players` }[reads];
      }
    }
    if (!keep) {
      const passesOut = spec.filters.some((f) => f.dimension === "plan" && f.values.length === 1);
      keep = { lead: separate ? "The gap looks bigger than luck, though this is not a formal test." : "The gap is small enough to be luck.", proofs: [{ value: `${pct0(top!.values[m.id] as number)} vs ${pct0(bottom!.values[m.id] as number)}`, label: `${label(top!, dims)} and ${label(bottom!, dims)}` }], note: passesOut ? "Only one player type is counted, so a different mix of passes can't explain it." : "Whether the same gap holds inside each player type could not be checked for this cut." };
      andLine = separate ? "the gap looks bigger than luck" : "the gap is small enough to be luck";
    }
  }
  const story = kind === "compare" && m.story && andLine ? { and: andLine, but: m.story.but, so: m.story.so } : undefined;
  const open = kind === "compare" && m.story ? !separate ? splitNote(m.story.open.note) : { lead: m.story.open.question.replace("{top}", label(top!, dims)), note: m.story.open.note } : undefined;

  // ---- too early to tell: when can it be measured? ----
  let early: ExecutiveSummary["early"];
  if (kind === "early" && m.maturity && rows) {
    const inScope = rows.filter((r) => spec.filters.every((f) => f.values.includes(r[reg.dimensions[f.dimension]!.column] as string)));
    const dates = inScope.map((r) => String(r.signup_date)).sort();
    if (dates.length) {
      const add = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
      early = { first: add(dates[0]!, m.maturity.days), all: add(dates[dates.length - 1]!, m.maturity.days), days: m.maturity.days, asOf: AS_OF, n: inScope.length };
    }
  }

  // ---- three separate indicators instead of one confidence score ----
  const halfWidths = [top, bottom].flatMap((r) => (r?.ranges[m.id] ? [(r.ranges[m.id]![1] - r.ranges[m.id]![0]) / 2] : []));
  const half = halfWidths.length ? Math.max(...halfWidths) : null;
  const measurement: Indicator =
    half === null
      ? { id: "measurement", title: "Measurement", value: m.additive ? "Exact counts" : "Not measured", level: m.additive ? "good" : "open", detail: m.additive ? "These are counts of players, not estimates." : "Too few players measured to say how precise this is." }
      : { id: "measurement", title: "Measurement", value: half <= 0.04 ? "Precise" : half <= 0.08 ? "Moderate" : "Loose", level: half <= 0.04 ? "good" : "caution", detail: `The leading rates are estimated to within about ±${(half * 100).toFixed(1)} points.` };
  const comparability: Indicator = !dims.length
    ? { id: "comparability", title: "Comparability", value: "One group", level: "good", detail: "There is nothing to compare." }
    : noOneOld
      ? { id: "comparability", title: "Comparability", value: "Not measurable", level: "open", detail: "No one is old enough to measure." }
      : v202
        ? { id: "comparability", title: "Comparability", value: "Not like for like", level: "caution", detail: "Groups differ in who joined, so part of any gap may not be the grouping." }
        : { id: "comparability", title: "Comparability", value: "Comparable", level: "good", detail: "No group's pass or timing mix stands out from the overall mix." };
  const readiness: Indicator = m.decisionCaution
    ? { id: "readiness", title: "Decision readiness", value: "Not yet", level: "open", detail: "This describes what happened. Acting on it needs more evidence." }
    : { id: "readiness", title: "Decision readiness", value: "Reporting", level: "good", detail: "Descriptive; no decision is attached to this metric." };

  // ---- the single most consequential limitation, in one sentence ----
  let keyCaveat: string;
  let shortCaveat = "";
  if (noOneOld && ranked.length === 0) keyCaveat = noOneOld.message;
  else if (top && bottom && top !== bottom && m.decisionCaution) {
    const reasons: string[] = [];
    if (v202) {
      const words = [...new Set(Object.values(COVARIATE_WORDS).filter((w) => v202.message.toLowerCase().includes(w === "pass mix" ? "(player type)" : "(quarter joined)")))];
      reasons.push(`differences in ${words.length ? words.join(" and ") : "who joined"}`);
    }
    reasons.push("missing acquisition costs");
    const shortWords = v202 ? [...new Set(Object.values(COVARIATE_WORDS).filter((w) => v202.message.toLowerCase().includes(w === "pass mix" ? "(player type)" : "(quarter joined)")))] : [];
    shortCaveat = `Not yet a ${/budget/i.test(m.decisionCaution) ? "budget call" : "decision"}: ${shortWords.length ? shortWords.join(" and ") + " differs, " : ""}costs are missing.`;
    keyCaveat = `${label(top, dims)} is higher on ${short(m)}, but ${reasons.join(" and ")} mean this is not yet a ${/budget/i.test(m.decisionCaution) ? "budget recommendation" : "recommendation to act"}.`;
  } else keyCaveat = (m.limits ?? [])[0] ?? brief.doesNotEstablish[0] ?? "This is a description of this data, not a conclusion about causes.";

  if (!shortCaveat) shortCaveat = keyCaveat;
  const matMsg = checks.find((c) => c.code === "V201" && c.title === "Recent players not counted")?.message.match(/^(\d[\d,]*) of [\d,]+ matched players \((\d+%)\)/);
  const steps: Step[] = (m.nextSteps ?? [])
    .filter((st) => matMsg || !/\{tooNew/.test(st.detail))
    .map((st) => ({ title: st.title, detail: st.detail.replace("{tooNewPct}", matMsg?.[2] ?? "").replace("{tooNew}", matMsg?.[1] ?? "") }))
    .slice(0, 3);

  // ---- Level 2: each caution visible as one line, the reason behind an expander ----
  const context: ContextItem[] = [];
  const matNote = checks.find((c) => c.code === "V201" && (c.title === "Recent players not counted" || c.status === "warn"));
  if (matNote)
    context.push({
      id: "maturity",
      title: "Cohort maturity",
      statement: matNote.status === "warn" ? matNote.message : matNote.message.replace(/^(\d[\d,]* of \d[\d,]*) matched players \((\d+%)\).*$/, "$2 of players ($1) are too new to evaluate."),
      why: "A player who joined last month has not had time to stay or leave. Counting them as dropouts would make every group look worse than it is, so they are left out until they are old enough.",
      level: matNote.status === "warn" ? "open" : "good",
    });
  if (v202)
    context.push({
      id: "comparability",
      title: "Comparability",
      statement: comparabilityStatement(v202.message),
      why: "If one group bought more passes or joined at a different time, its numbers can differ for reasons that have nothing to do with the group itself. Treat the gap as a lead to examine, not a verdict.",
      level: "caution",
    });
  if (thin.length)
    context.push({
      id: "sample",
      title: "Sample size",
      statement: `${thin.map((r) => `${label(r, dims)} has only ${r.n} ${unit} measured`).join("; ")}, so ${thin.length > 1 ? "they are" : "it is"} shown but not ranked.`,
      why: "A rate from a few dozen people swings widely. It could easily be many points higher or lower with a different handful of players, so it should not be compared with the larger groups.",
      level: "caution",
    });
  if (dims.length)
    context.push({
      id: "causality",
      title: "Causality",
      statement: "Observed differences do not establish that the group causes them.",
      why: "Channels attract different people. Without an experiment, such as a holdout, there is no way to separate what a group brings in from what it does. Non-overlapping ranges say the gap is unlikely to be noise. They do not say why it exists.",
      level: "open",
    });
  if (m.decisionCaution)
    context.push({
      id: "readiness",
      title: "Decision readiness",
      statement: m.decisionCaution,
      why: "Retention is only one side of the trade. A group can keep players well and still cost too much to acquire, or the reverse. The cost side is not in this data.",
      level: "open",
    });

  // ---- the shared frame: the same shape for every kind; only the content differs ----
  const sumAll = result.rows.reduce((a, r) => a + (typeof r.values[m.id] === "number" ? (r.values[m.id] as number) : 0), 0);
  const openFromMetric = (lead?: string): { lead: string; note: string } => ({ lead: lead ?? m.limits?.[0] ?? brief.doesNotEstablish[0] ?? "This describes the data, not the causes.", note: brief.doesNotEstablish[1] ?? "" });
  const fill = (list: Step[]): Step[] => {
    const generic: Step[] = [
      { title: "Find out what each player cost", detail: "Bring in cost per acquired player and payback by channel." },
      { title: "Refresh as the data matures", detail: "Re-run once more players reach the measured age." },
      { title: "Evaluate before acting", detail: "Judge whether the finding changes a decision before proposing a change." },
    ];
    return [...list, ...generic.filter((g) => !list.some((l) => l.title === g.title))].slice(0, 3);
  };
  let frame: Frame;
  if (kind === "compare" && story && keep && open) {
    frame = { and: story.and, but: story.but, so: story.so, left: { title: "What holds up", ...keep }, right: { title: "What's unknown", ...open }, steps: fill(steps) };
  } else if (kind === "early") {
    const e = early;
    frame = {
      and: `${e ? e.n.toLocaleString("en-US") : "these"} ${unit} joined too recently to have reached day ${m.maturity?.days ?? ""}`.trim(),
      but: "counting them now would only count days they have not lived yet",
      so: e ? `come back on ${new Date(e.first + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}` : "come back once they are old enough",
      left: { title: "What we can say", lead: e ? `${e.n.toLocaleString("en-US")} ${unit} signed up in this period.` : `Some ${unit} signed up in this period.`, note: "Sign-up counts are exact; only the later outcome is not yet measurable." },
      right: { title: "What we cannot say yet", lead: `How many will still be active at day ${m.maturity?.days ?? ""}.`.replace("day .", "the measured day."), note: "A value now would look like 0% and be wrong." },
      steps: [
        { title: "Re-run when the first reach the age", detail: e ? `The earliest sign-ups can be measured on ${e.first}.` : "As soon as anyone is old enough." },
        { title: "Re-run when everyone has", detail: e ? `All of them can be measured by ${e.all}.` : "When the whole period has matured." },
        { title: "Compare an earlier cohort", detail: "Read how an older month looked at the same age." },
      ],
    };
  } else {
    const main = lead ?? result.rows[0];
    const proofs = kind === "single" && main ? [{ value: val(main), label: `${main.n.toLocaleString("en-US")} ${unit} measured` }] : [lead, other].filter((r): r is ResultRow => !!r && (kind !== "sparse" || r === lead)).map((r) => ({ value: val(r), label: label(r, dims) }));
    const share = kind === "count" && lead && sumAll ? Math.round(((lead.values[m.id] as number) / sumAll) * 100) : null;
    const andText = kind === "count" && lead ? `${label(lead, dims)} brings ${share === 0 ? "less than 1" : share}% of ${spec.filters.length ? "the" : "all"} ${short(m)}${spec.filters.length ? " shown" : ""}` : (kind === "time" || kind === "compare") && lead ? (m.additive || separate ? `${label(lead, dims)} is ${low ? "lowest" : "highest"} at ${val(lead)}` : `the highest and lowest 95% ranges overlap`) : kind === "single" && main ? `it is measured on ${main.n.toLocaleString("en-US")} ${unit}` : top ? `${label(top, dims)} is the only group with enough ${unit}` : `no group has enough ${unit} yet`;
    const mostlyNew = kind === "single" && v201?.status === "warn" ? v201.message.match(/^([\d,]+) of ([\d,]+)/) : null;
    const butText = kind === "time" && thin.length > 2 ? `${thin.length} of the ${result.rows.length} groups are too new to read` : kind === "time" && thin.length ? `${thin.map((r) => label(r, dims)).join(" and ")} ${thin.length > 1 ? "are" : "is"} too new to read` : mostlyNew ? `${mostlyNew[1]} of the ${mostlyNew[2]} who joined are too new to count` : (m.story?.but ?? lowerFirst(openFromMetric().lead));
    const o = m.story?.open;
    frame = {
      and: andText,
      but: butText,
      so: mostlyNew ? "wait for the rest before you use this number" : m.story?.so ?? lowerFirst(m.nextDecision ?? brief.informs),
      left: { title: "What holds up", lead: headline, proofs, note: facts[0]?.note },
      right: { title: "What's unknown", ...(!o ? openFromMetric() : /\{top\}/.test(o.question) ? splitNote(o.note) : { lead: o.question, note: o.note }) },
      steps: fill(steps),
    };
  }
  /** "Is {top} the better buy?" needs a leading group. Without one, lead with the limitation itself. */
  function splitNote(t: string): { lead: string; note: string } {
    const [first, ...rest] = t.split(/(?<=\.)\s/);
    return { lead: first!, note: rest.join(" ") };
  }
  function lowerFirst(t: string) {
    return /^("|[A-Z][a-z]+ [A-Z])/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
  }

  return {
    definition: `${plainName(m)}${dims.length ? " · by " + dims.map((d) => reg.dimensions[d]!.label.toLowerCase()).join(" and ") : ""}${spec.filters.length ? " · " + spec.filters.map((f) => f.values.map(say).join(" or ")).join(", ") : ""}`,
    headline,
    facts,
    ranking,
    leader: lead && (!isTime || m.additive || separate) ? label(lead, dims) : undefined,
    scaleMax,
    isPercent,
    statusLabel: checks.some((c) => c.status === "warn") ? "Result with caution" : "Trusted result",
    statusReason: cautionReason(result, m, dims),
    statusLevel: checks.some((c) => c.status === "warn") ? "warn" : "pass",
    indicators: [measurement, comparability, readiness],
    keyCaveat,
    kind,
    shortCaveat,
    people,
    others: kind === "compare" ? result.rows.length - 2 : 0,
    perTen,
    story,
    keep,
    open,
    early,
    steps: frame.steps,
    frame,
    openNoteRepeats: context.some((c) => c.id === "readiness") && context.some((c) => c.id === "causality") && /no acquisition costs/.test(frame.right.note ?? ""),
    nextDecision: m.nextDecision ?? brief.informs,
    context,
    strengthen: brief.evidenceNeeded,
  };
}

export interface CompositionTable {
  covariate: string;
  title: string;
  values: string[];
  groups: { group: string; n: number; shares: Record<string, number> }[];
}

/** Mix of each comparability covariate within each group, over the players actually measured. For the evidence level. */
export function cohortComposition(spec: QuerySpec, rows: Row[], reg: Registry): CompositionTable[] {
  const dims = spec.dimensions.filter((d) => d !== "signup_month" && d !== "signup_quarter");
  if (!dims.length) return [];
  const maturity = spec.metrics.map((id) => reg.byId.get(id)!.maturity).find(Boolean);
  const filtered = rows
    .filter((r) => spec.filters.every((f) => f.values.includes(r[reg.dimensions[f.dimension]!.column] as string)))
    .filter((r) => (maturity ? r[maturity.column] === 1 : true));
  const dimCols = dims.map((d) => reg.dimensions[d]!.column);
  const fixed = new Set([...spec.dimensions, ...spec.filters.map((f) => f.dimension)].map((d) => reg.dimensions[d]!.column));
  const out: CompositionTable[] = [];
  for (const cov of reg.comparability.covariates) {
    if (fixed.has(cov)) continue;
    const def = Object.values(reg.dimensions).find((d) => d.column === cov)!;
    const groups = new Map<string, Row[]>();
    for (const r of filtered) {
      const k = dimCols.map((c) => String(r[c])).join(" · ");
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
    }
    out.push({
      covariate: cov,
      title: `${def.label} mix of players measured`,
      values: def.values,
      groups: [...groups.entries()].map(([group, set]) => ({ group, n: set.length, shares: Object.fromEntries(def.values.map((v) => [v, set.filter((r) => r[cov] === v).length / set.length])) })),
    });
  }
  return out;
}
