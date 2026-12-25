import { fmt, fmtRange, say } from "./format";
import { metricFor } from "./registry";
import { MIN_SAMPLE } from "./validate";
import type { QueryResult, QuerySpec, Registry, ResultRow } from "./types";

/** A decision-oriented reading of a result: evidence, its limits, the decision it informs, and what would improve it. */
export interface DecisionBrief {
  establishes: string[];
  doesNotEstablish: string[];
  informs: string;
  evidenceNeeded: string[];
  /** Why this result alone is not enough to act on, when the metric has such a rule. */
  caution?: string;
}

const uniq = (xs: string[]) => [...new Set(xs)];
const label = (r: ResultRow, dims: string[]) => dims.map((d) => say(r.dims[d])).join(" · ");

export function buildBrief(spec: QuerySpec, result: QueryResult, reg: Registry): DecisionBrief {
  const metrics = spec.metrics.map((id) => metricFor(reg, id, spec.filters));
  const m = metrics[0]!;
  const unit = reg.dataset.rowLabel;
  const rows = result.rows;
  const dims = spec.dimensions;
  const establishes: string[] = [];

  const measured = (r: ResultRow) => (m.additive || r.n >= MIN_SAMPLE) && r.values[m.id] !== null && r.values[m.id] !== undefined;
  const ranked = rows.filter(measured);
  const thin = rows.filter((r) => !m.additive && r.n < MIN_SAMPLE);
  const val = (r: ResultRow) => fmt(r.values[m.id] ?? null, m.format);
  const rng = (r: ResultRow) => (r.ranges[m.id] ? ` (95% range ${fmtRange(r.ranges[m.id]!)})` : "");

  if (!dims.length) {
    const r = rows[0];
    if (r) establishes.push(r.values[m.id] === null ? `${m.label} cannot be calculated here: no ${unit} are old enough to measure yet.` : `${m.label} is ${val(r)}${rng(r)}, based on ${r.n.toLocaleString("en-US")} ${unit} measured.`);
  } else if (ranked.length >= 2) {
    const sorted = [...ranked].sort((a, b) => (b.values[m.id] as number) - (a.values[m.id] as number));
    const top = sorted[0]!;
    const bottom = sorted[sorted.length - 1]!;
    const gap = (top.values[m.id] as number) - (bottom.values[m.id] as number);
    const gapText = m.format === "percent" ? `${(gap * 100).toFixed(1)} percentage points` : fmt(gap, m.format);
    establishes.push(`Highest: ${label(top, dims)} at ${val(top)}${rng(top)}, ${top.n.toLocaleString("en-US")} ${unit} measured.`);
    establishes.push(`Lowest: ${label(bottom, dims)} at ${val(bottom)}${rng(bottom)}, ${bottom.n.toLocaleString("en-US")} ${unit} measured.`);
    const a = top.ranges[m.id];
    const b = bottom.ranges[m.id];
    if (a && b) {
      establishes.push(
        a[0] > b[1]
          ? `The gap is ${gapText}, and the two 95% ranges do not overlap, so sampling noise alone is an unlikely explanation. This is not a formal test of the difference.`
          : `The gap is ${gapText}, but the 95% ranges overlap, so this data cannot separate them with confidence.`,
      );
    } else establishes.push(`The spread between highest and lowest is ${gapText}.`);
    if (m.additive) {
      const sum = ranked.reduce((s, r) => s + (r.values[m.id] as number), 0);
      if (sum > 0) establishes.push(`${label(top, dims)} accounts for ${Math.round(((top.values[m.id] as number) / sum) * 100)}% of the ${m.label.toLowerCase()} shown.`);
    }
  } else if (ranked.length === 1) {
    const r = ranked[0]!;
    establishes.push(`${label(r, dims)}: ${val(r)}${rng(r)}, ${r.n.toLocaleString("en-US")} ${unit} measured. Only one group has enough ${unit} to report, so there is nothing to compare.`);
  } else {
    establishes.push(`No group has at least ${MIN_SAMPLE} ${unit} measured, so this result is too thin to support a comparison.`);
  }

  const not: string[] = [];
  if (thin.length) not.push(`Groups with fewer than ${MIN_SAMPLE} ${unit} measured are shown but not ranked: ${thin.map((r) => `${label(r, dims) || "total"} (n=${r.n})`).join(", ")}.`);
  for (const c of result.checks) {
    if (c.code === "V201" && (c.title === "Recent players not counted" || c.status === "warn")) not.push(c.message);
    if (c.code === "V202" && c.status === "warn") not.push(c.message);
  }
  for (const x of metrics) not.push(...(x.limits ?? []));
  if (dims.length) not.push("This compares groups that already differ in who they attract. It is an association, not an experiment, so it does not show what any group's channel, pass or month caused.");

  const informs = uniq(metrics.map((x) => x.informs ?? "")).filter(Boolean).join(" ") || "Descriptive reporting only; no decision is attached to this metric.";
  const need = uniq(metrics.flatMap((x) => x.evidenceNeeded ?? []));
  if (result.checks.some((c) => c.code === "V202" && c.status === "warn")) need.push("Compare like with like: the same player type and quarter joined within each group.");
  const caution = metrics.map((x) => x.decisionCaution).find(Boolean);

  return { establishes, doesNotEstablish: uniq(not), informs, evidenceNeeded: uniq(need), caution };
}
