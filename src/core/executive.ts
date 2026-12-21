import type { DecisionBrief } from "./brief";
import { fmt, fmtRange } from "./format";
import { MIN_SAMPLE } from "./validate";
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
  /** Upper end of the chart scale (a rate between 0 and 1, or a count). */
  scaleMax: number;
  isPercent: boolean;
  statusLabel: string;
  statusLevel: "pass" | "warn";
  indicators: Indicator[];
  keyCaveat: string;
  nextDecision: string;
  context: ContextItem[];
  strengthen: string[];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const short = (m: RawMetric) => m.shortLabel ?? m.label.toLowerCase();
const label = (r: ResultRow, dims: string[]) => dims.map((d) => r.dims[d]).join(" · ") || "Total";
const COVARIATE_WORDS: Record<string, string> = { plan: "plan mix", signup_quarter: "sign-up timing" };

/** Turns the V202 message into plain sentences, one per group that stands out. */
function comparabilityStatement(message: string): string {
  const body = message.replace(/\. A gap between groups.*$/, "");
  return body
    .split("; ")
    .map((seg) => {
      const m = seg.match(/^(.+?): (\d+)% (.+?) against (\d+)% overall \((.+)\)$/);
      if (!m) return seg;
      const [, g, a, v, b, cov] = m;
      return cov === "plan" ? `${g} has a different plan mix: ${a}% on ${v} against ${b}% overall.` : `${g} joined at a different time: ${a}% in ${v} against ${b}% overall.`;
    })
    .join(" ");
}

export function buildExecutive(spec: QuerySpec, result: QueryResult, brief: DecisionBrief, reg: Registry): ExecutiveSummary {
  const m = reg.byId.get(spec.metrics[0]!)!;
  const unit = reg.dataset.rowLabel;
  const dims = spec.dimensions;
  const isTime = dims.some((d) => d === "signup_month" || d === "signup_quarter");
  const isPercent = m.format === "percent";
  const checks = result.checks;
  const v202 = checks.find((c) => c.code === "V202" && c.status === "warn");
  const v201 = checks.find((c) => c.code === "V201");
  const noOneOld = checks.find((c) => c.code === "V201" && c.status === "warn");

  const measured = (r: ResultRow) => r.values[m.id] !== null && r.values[m.id] !== undefined && r.n >= MIN_SAMPLE;
  const ranked = result.rows.filter(measured);
  const thin = result.rows.filter((r) => !measured(r));
  const sorted = [...ranked].sort((a, b) => (b.values[m.id] as number) - (a.values[m.id] as number));
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  const val = (r: ResultRow) => fmt(r.values[m.id] ?? null, m.format);
  const rangeText = (r: ResultRow) => (r.ranges[m.id] ? `95% range ${fmtRange(r.ranges[m.id]!)}` : "");

  // ---- chart rows: measured rows (ranked, or chronological for time) then thin rows, which are never ranked ----
  const toRow = (r: ResultRow, isThin: boolean): RankRow => ({ label: label(r, dims), value: r.values[m.id] ?? null, text: val(r), range: r.ranges[m.id], n: r.n, thin: isThin });
  const ordered = isTime ? result.rows.map((r) => toRow(r, !measured(r))) : [...sorted.map((r) => toRow(r, false)), ...thin.map((r) => toRow(r, true))];
  const ranking = dims.length ? ordered : [];
  const peak = Math.max(0, ...ordered.map((r) => r.range?.[1] ?? r.value ?? 0));
  const scaleMax = isPercent ? Math.min(1, Math.ceil(peak * 10) / 10 || 1) : peak || 1;

  // ---- headline and the facts under it ----
  let headline: string;
  const facts: Fact[] = [];
  if (noOneOld && ranked.length === 0) {
    headline = "Too early to measure.";
    facts.push({ label: m.label, value: "n/a", note: "No one matched is old enough yet. This is not 0%." });
  } else if (!dims.length) {
    const r = result.rows[0]!;
    headline = m.additive || !isPercent ? `${val(r)} ${short(m)}.` : `${cap(short(m))} is ${val(r)}.`;
    facts.push({ label: m.label, value: val(r), note: `${r.n.toLocaleString("en-US")} ${unit} measured${rangeText(r) ? " · " + rangeText(r) : ""}` });
  } else if (top && bottom && top !== bottom) {
    headline = isTime ? `${cap(short(m))} is highest for ${top.dims[dims[0]!]}.` : m.additive ? `${label(top, dims)} brings the most ${short(m)}.` : `${label(top, dims)} leads on ${short(m)}.`;
    facts.push({ label: label(top, dims), value: val(top), note: `${top.n.toLocaleString("en-US")} ${unit}${rangeText(top) ? " · " + rangeText(top) : ""}` });
    facts.push({ label: label(bottom, dims), value: val(bottom), note: `${bottom.n.toLocaleString("en-US")} ${unit}${rangeText(bottom) ? " · " + rangeText(bottom) : ""}` });
  } else if (top) {
    headline = `Only ${label(top, dims)} has enough ${unit} to report.`;
    facts.push({ label: label(top, dims), value: val(top), note: `${top.n.toLocaleString("en-US")} ${unit} measured` });
  } else {
    headline = `Too few ${unit} to compare.`;
    facts.push({ label: m.label, value: "n/a", note: `No group has ${MIN_SAMPLE} ${unit} measured.` });
  }

  // ---- three separate indicators instead of one confidence score ----
  const halfWidths = [top, bottom].flatMap((r) => (r?.ranges[m.id] ? [(r.ranges[m.id]![1] - r.ranges[m.id]![0]) / 2] : []));
  const half = halfWidths.length ? Math.max(...halfWidths) : null;
  const measurement: Indicator =
    half === null
      ? { id: "measurement", title: "Measurement", value: m.additive ? "Exact counts" : "Not measured", level: m.additive ? "good" : "open", detail: m.additive ? "These are counts of members, not estimates." : "Too few members measured to say how precise this is." }
      : { id: "measurement", title: "Measurement", value: half <= 0.04 ? "Precise" : half <= 0.08 ? "Moderate" : "Loose", level: half <= 0.04 ? "good" : "caution", detail: `The leading rates are estimated to within about ±${(half * 100).toFixed(1)} points.` };
  const comparability: Indicator = !dims.length
    ? { id: "comparability", title: "Comparability", value: "One group", level: "good", detail: "There is nothing to compare." }
    : noOneOld
      ? { id: "comparability", title: "Comparability", value: "Not measurable", level: "open", detail: "No one is old enough to measure." }
      : v202
        ? { id: "comparability", title: "Comparability", value: "Not like for like", level: "caution", detail: "Groups differ in who joined, so part of any gap may not be the grouping." }
        : { id: "comparability", title: "Comparability", value: "Comparable", level: "good", detail: "No group's plan or timing mix stands out from the overall mix." };
  const readiness: Indicator = m.decisionCaution
    ? { id: "readiness", title: "Decision readiness", value: "Not yet", level: "open", detail: "This describes what happened. Acting on it needs more evidence." }
    : { id: "readiness", title: "Decision readiness", value: "Reporting", level: "good", detail: "Descriptive; no decision is attached to this metric." };

  // ---- the single most consequential limitation, in one sentence ----
  let keyCaveat: string;
  if (noOneOld && ranked.length === 0) keyCaveat = noOneOld.message;
  else if (top && bottom && top !== bottom && m.decisionCaution) {
    const reasons: string[] = [];
    if (v202) {
      const words = [...new Set(Object.values(COVARIATE_WORDS).filter((w) => v202.message.toLowerCase().includes(w === "plan mix" ? "(plan)" : "(sign-up quarter)")))];
      reasons.push(`differences in ${words.length ? words.join(" and ") : "who joined"}`);
    }
    reasons.push("missing acquisition costs");
    keyCaveat = `${label(top, dims)}'s observed ${short(m)} is higher, but ${reasons.join(" and ")} mean this is not yet a ${/budget/i.test(m.decisionCaution) ? "budget recommendation" : "recommendation to act"}.`;
  } else keyCaveat = (m.limits ?? [])[0] ?? brief.doesNotEstablish[0] ?? "This is a description of this data, not a conclusion about causes.";

  // ---- Level 2: each caution visible as one line, the reason behind an expander ----
  const context: ContextItem[] = [];
  const matNote = checks.find((c) => c.code === "V201" && (c.title === "Recent members not counted" || c.status === "warn"));
  if (matNote)
    context.push({
      id: "maturity",
      title: "Cohort maturity",
      statement: matNote.status === "warn" ? matNote.message : matNote.message.replace(/^(\d[\d,]* of \d[\d,]*) matched members \((\d+%)\).*$/, "$2 of members ($1) are too new to evaluate."),
      why: "A member who joined last month has not had time to stay or leave. Counting them as dropouts would make every group look worse than it is, so they are left out until they are old enough.",
      level: matNote.status === "warn" ? "open" : "good",
    });
  if (v202)
    context.push({
      id: "comparability",
      title: "Comparability",
      statement: comparabilityStatement(v202.message),
      why: "If one group joined mostly on a different plan or at a different time, its numbers can differ for reasons that have nothing to do with the group itself. Treat the gap as a lead to examine, not a verdict.",
      level: "caution",
    });
  if (thin.length)
    context.push({
      id: "sample",
      title: "Sample size",
      statement: `${thin.map((r) => `${label(r, dims)} has only ${r.n} ${unit} measured`).join("; ")}, so ${thin.length > 1 ? "they are" : "it is"} shown but not ranked.`,
      why: "A rate from a few dozen people swings widely. It could easily be many points higher or lower with a different handful of members, so it should not be compared with the larger groups.",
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
      why: "Retention is only one side of the trade. A group can keep members well and still cost too much to acquire, or the reverse. The cost side is not in this data.",
      level: "open",
    });

  return {
    definition: `${m.label}${dims.length ? " · by " + dims.map((d) => reg.dimensions[d]!.label.toLowerCase()).join(" and ") : ""}${spec.filters.length ? " · " + spec.filters.map((f) => f.values.join(" or ")).join(", ") : ""}`,
    headline,
    facts,
    ranking,
    scaleMax,
    isPercent,
    statusLabel: checks.some((c) => c.status === "warn") ? "Result with caution" : "Trusted result",
    statusLevel: checks.some((c) => c.status === "warn") ? "warn" : "pass",
    indicators: [measurement, comparability, readiness],
    keyCaveat,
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

/** Mix of each comparability covariate within each group, over the members actually measured. For the evidence level. */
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
      title: `${def.label} mix of members measured`,
      values: def.values,
      groups: [...groups.entries()].map(([group, set]) => ({ group, n: set.length, shares: Object.fromEntries(def.values.map((v) => [v, set.filter((r) => r[cov] === v).length / set.length])) })),
    });
  }
  return out;
}
