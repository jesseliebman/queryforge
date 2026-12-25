import { filterAllowed, isEffectivelyDraft } from "./registry";
import type { Check, QueryResult, QuerySpec, Registry } from "./types";

export const MAX_DIMENSIONS = 2;
export const MIN_SAMPLE = 30;
/** Above this share of matched players too new to measure, V201 warns instead of passing. */
export const MOSTLY_NEW = 0.5;

const pass = (code: string, title: string, message: string): Check => ({ code, status: "pass", title, message });
const fail = (code: string, title: string, message: string): Check => ({ code, status: "fail", title, message });
const warn = (code: string, title: string, message: string): Check => ({ code, status: "warn", title, message });

export const hasFailure = (checks: Check[]) => checks.some((c) => c.status === "fail");

/**
 * Pre-execution validation. Pure function of (spec, registry).
 * Codes: V001 empty, V002 unknown metric, V003 unknown dimension, V004 dimension not allowed,
 * V005 bad filter, V006 too many dimensions, V007 draft blocked, V008 draft override (warn),
 * V010-V013 are the corresponding "pass" entries.
 */
export function validateSpec(spec: QuerySpec, reg: Registry): Check[] {
  const checks: Check[] = [];

  if (spec.metrics.length === 0) {
    checks.push(fail("V001", "Metric required", "Choose at least one metric from the registry."));
    return checks;
  }

  const unknownMetrics = spec.metrics.filter((m) => !reg.byId.has(m));
  if (unknownMetrics.length) {
    checks.push(fail("V002", "Unknown metric", `Not in the registry: ${unknownMetrics.join(", ")}. Only governed metrics can be queried.`));
  } else {
    checks.push(pass("V010", "Metrics are governed", `${spec.metrics.length} metric(s) found in the registry.`));
  }

  const unknownDims = [...spec.dimensions, ...spec.filters.map((f) => f.dimension)].filter((d) => !reg.dimensions[d]);
  if (unknownDims.length) {
    checks.push(fail("V003", "Unknown dimension", `Not a known dimension: ${[...new Set(unknownDims)].join(", ")}.`));
  }

  if (spec.dimensions.length > MAX_DIMENSIONS) {
    checks.push(fail("V006", "Too many dimensions", `Group by at most ${MAX_DIMENSIONS} dimensions (got ${spec.dimensions.length}). Wider cuts produce unreliable small cells.`));
  }

  if (!unknownMetrics.length && !unknownDims.length) {
    const bad: string[] = [];
    for (const id of spec.metrics) {
      const m = reg.byId.get(id)!;
      for (const d of [...spec.dimensions, ...spec.filters.filter((f) => !filterAllowed(m, f)).map((f) => f.dimension)]) {
        if (!m.dimensions.includes(d)) {
          const why = m.blockedDimensions?.[d];
          bad.push(`${m.label} cannot be cut by ${reg.dimensions[d]!.label}${why ? `. ${why}` : ""}`);
        }
      }
    }
    if (bad.length) checks.push(fail("V004", "Dimension not allowed", [...new Set(bad)].map((b) => (b.endsWith(".") ? b : b + ".")).join(" ")));
    else checks.push(pass("V011", "Dimensions permitted", "Every requested cut is allowed for every metric."));

    const badFilters: string[] = [];
    for (const f of spec.filters) {
      const dim = reg.dimensions[f.dimension]!;
      if (f.values.length === 0) badFilters.push(`${dim.label} filter has no values`);
      for (const v of f.values) if (!dim.values.includes(v)) badFilters.push(`"${v}" is not a ${dim.label} value`);
    }
    if (badFilters.length) checks.push(fail("V005", "Invalid filter", badFilters.join("; ") + "."));
    else checks.push(pass("V012", "Filters valid", spec.filters.length ? "All filter values exist in the dimension." : "No filters applied."));

    const drafts = spec.metrics.filter((id) => isEffectivelyDraft(reg, id));
    if (drafts.length && !spec.allowDraft) {
      checks.push(fail("V007", "Uncertified metric", `${drafts.map((id) => reg.byId.get(id)!.label).join(", ")} is draft (not certified). Blocked by default.`));
    } else if (drafts.length) {
      checks.push(warn("V008", "Draft metric override", `Running with uncertified metric(s): ${drafts.map((id) => reg.byId.get(id)!.label).join(", ")}. Do not use for decisions.`));
    } else {
      checks.push(pass("V013", "Metrics certified", "All requested metrics are certified."));
    }
  }
  return checks;
}

export interface MaturityNote {
  metricId: string;
  days: number;
  /** Matched players too new to have reached the day. */
  excluded: number;
  /** Players matched by the filters. */
  total: number;
}

export interface CompositionFinding {
  group: string;
  covariate: string;
  covariateLabel: string;
  value: string;
  groupShare: number;
  overallShare: number;
}

export interface PostContext {
  maturity: MaturityNote[];
  composition: CompositionFinding[];
  asOf: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Post-execution checks over a computed result.
 * V101 reconciliation, V102 small sample (players actually measured), V103 empty result,
 * V201 cohort maturity, V202 comparable mix.
 * `independentTotals` are computed without grouping so the reconciliation is not tautological.
 */
export function validateResult(
  spec: QuerySpec,
  reg: Registry,
  result: Pick<QueryResult, "rows">,
  independentTotals: Record<string, number>,
  rowsMatched: number,
  ctx?: PostContext,
): Check[] {
  const checks: Check[] = [];
  if (rowsMatched === 0 || result.rows.length === 0) {
    checks.push(warn("V103", "No rows returned", `Filters matched no ${reg.dataset.rowLabel}. Check your filters.`));
    return checks;
  }

  const additive = spec.metrics.filter((id) => reg.byId.get(id)!.additive);
  if (spec.dimensions.length && additive.length) {
    const mismatches: string[] = [];
    for (const id of additive) {
      const grouped = result.rows.reduce((s, r) => s + (r.values[id] ?? 0), 0);
      const total = independentTotals[id] ?? NaN;
      if (Math.abs(grouped - total) > Math.max(0.01, Math.abs(total) * 1e-9)) mismatches.push(`${reg.byId.get(id)!.label}: groups sum to ${grouped.toFixed(2)} but total is ${total.toFixed(2)}`);
    }
    if (mismatches.length) checks.push(fail("V101", "Reconciliation failed", mismatches.join("; ")));
    else checks.push(pass("V101", "Reconciles to total", `Grouped totals match the ungrouped total for ${additive.map((id) => reg.byId.get(id)!.label).join(", ")}.`));
  } else if (!spec.dimensions.length) {
    checks.push(pass("V101", "Single total", "Ungrouped query; nothing to reconcile."));
  } else {
    checks.push(pass("V101", "Ratios from components", "Ratios are computed from summed components, not averaged."));
  }

  for (const note of ctx?.maturity ?? []) {
    const m = reg.byId.get(note.metricId)!;
    const measured = note.total - note.excluded;
    if (measured === 0) {
      checks.push(warn("V201", "No one old enough to measure", `${m.label} needs players at least ${note.days} days old on ${ctx!.asOf}. Every matched player is newer, so there is no value yet (shown as n/a, not 0%).`));
    } else if (note.excluded === 0) {
      checks.push(pass("V201", "Everyone old enough", `All matched players are at least ${note.days} days old on ${ctx!.asOf}, so ${m.label} counts all of them.`));
    } else {
      // A number that leaves out most of the people it is about cannot be called trusted.
      checks.push((note.excluded / note.total > MOSTLY_NEW ? warn : pass)("V201", "Recent players not counted", `${note.excluded.toLocaleString("en-US")} of ${note.total.toLocaleString("en-US")} matched players (${pct(note.excluded / note.total)}) joined fewer than ${note.days} days before ${ctx!.asOf}, so ${m.label} does not count them yet.`));
    }
  }

  const small = result.rows.filter((r) => r.n < MIN_SAMPLE);
  const unit = reg.dataset.rowLabel;
  if (small.length) {
    checks.push(warn("V102", "Small samples", `${small.length} of ${result.rows.length} row(s) are based on fewer than ${MIN_SAMPLE} ${unit} measured. Treat those values as noisy.`));
  } else {
    checks.push(pass("V102", "Adequate samples", `Every row is based on at least ${MIN_SAMPLE} ${unit} measured.`));
  }

  if (ctx && spec.dimensions.length) {
    if (ctx.composition.length) {
      const text = ctx.composition.map((c) => `${c.group}: ${pct(c.groupShare)} ${c.value} against ${pct(c.overallShare)} overall (${c.covariateLabel.toLowerCase()})`).join("; ");
      checks.push(warn("V202", "Groups are not like for like", `${text}. A gap between groups may partly reflect who joined when and who bought a pass, not the grouping itself.`));
    } else {
      checks.push(pass("V202", "Comparable mix", `No group's mix of ${reg.comparability.covariates.join(" or ").replace(/_/g, " ")} differs from the overall mix by more than ${Math.round(reg.comparability.maxShareGap * 100)} percentage points.`));
    }
  }
  return checks;
}
