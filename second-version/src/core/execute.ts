import { isEffectivelyDraft, leafIds } from "./registry";
import { buildSql, metricSql } from "./sql";
import { hasFailure, validateResult, validateSpec, type CompositionFinding, type MaturityNote, type PostContext } from "./validate";
import type { Calculation, Cell, ExecutionOutcome, LineageEntry, QueryResult, QuerySpec, RawMetric, Registry, ResultColumn, ResultRow, Row } from "./types";

type Acc = Record<string, number>; // leaf metric id -> running sum/count

function leafContribution(m: RawMetric, row: Row): number {
  const d = m.definition;
  if (d.kind === "sum") return d.terms.reduce((s, t) => s + t.sign * (row[t.column] as number), 0);
  if (d.kind === "count") return !d.where || d.where.every((c) => row[c.column] === c.equals) ? 1 : 0;
  return 0;
}

/** Evaluates a metric from accumulated leaf totals. Ratios divide totals (never average ratios). */
function evaluate(reg: Registry, id: string, acc: Acc): number | null {
  const m = reg.byId.get(id)!;
  if (m.definition.kind === "ratio") {
    const num = evaluate(reg, m.definition.numerator, acc);
    const den = evaluate(reg, m.definition.denominator, acc);
    return num === null || den === null || den === 0 ? null : num / den;
  }
  return acc[id] ?? 0;
}

const round = (n: number | null) => (n === null ? null : Math.round(n * 1e6) / 1e6);

/** 95% Wilson score interval for a proportion. */
export function wilson(successes: number, n: number, z = 1.96): [number, number] {
  if (n <= 0) return [0, 0];
  const p = successes / n;
  const d = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

function buildLineage(spec: QuerySpec, reg: Registry): LineageEntry[] {
  const out: LineageEntry[] = [];
  const seen = new Set<string>();
  const add = (id: string, role: "requested" | "component") => {
    if (seen.has(id)) return;
    seen.add(id);
    const m = reg.byId.get(id)!;
    out.push({ metricId: id, label: m.label, owner: m.owner, status: m.status, role, definition: metricSql(m, reg) });
  };
  for (const id of spec.metrics) {
    add(id, "requested");
    const m = reg.byId.get(id)!;
    if (m.definition.kind === "ratio") {
      add(m.definition.numerator, "component");
      add(m.definition.denominator, "component");
    }
  }
  return out;
}

/** Dimensions whose covariate is already fixed by the query, so mix comparison would be circular. */
function coveredCovariates(spec: QuerySpec, reg: Registry): Set<string> {
  const covered = new Set<string>();
  const fixed = [...spec.dimensions, ...spec.filters.map((f) => f.dimension)];
  for (const id of fixed) {
    const col = reg.dimensions[id]!.column;
    covered.add(col);
    if (col === "signup_month") covered.add("signup_quarter");
  }
  return covered;
}

function compositionFindings(spec: QuerySpec, reg: Registry, rows: Row[], measuredRows: Row[], minSample: number): CompositionFinding[] {
  const covariates = reg.comparability.covariates.filter((c) => !coveredCovariates(spec, reg).has(c));
  if (!covariates.length || !spec.dimensions.length || !measuredRows.length) return [];
  void rows;
  const dimCols = spec.dimensions.map((d) => reg.dimensions[d]!.column);
  const groupKey = (r: Row) => dimCols.map((c) => String(r[c])).join(" · ");
  const groups = new Map<string, Row[]>();
  for (const r of measuredRows) {
    const k = groupKey(r);
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(r);
  }
  const out: CompositionFinding[] = [];
  for (const cov of covariates) {
    const label = Object.values(reg.dimensions).find((d) => d.column === cov)?.label ?? cov;
    const share = (set: Row[], v: Cell) => set.filter((r) => r[cov] === v).length / set.length;
    const values = [...new Set(measuredRows.map((r) => r[cov] as Cell))];
    for (const [g, set] of groups) {
      if (set.length < minSample) continue;
      let worst: CompositionFinding | undefined;
      for (const v of values) {
        const gs = share(set, v);
        const os = share(measuredRows, v);
        if (Math.abs(gs - os) > reg.comparability.maxShareGap && (!worst || Math.abs(gs - os) > Math.abs(worst.groupShare - worst.overallShare)))
          worst = { group: g, covariate: cov, covariateLabel: label, value: String(v), groupShare: gs, overallShare: os };
      }
      if (worst) out.push(worst);
    }
  }
  // Keep one finding per group (the largest gap) so the message stays readable.
  const best = new Map<string, CompositionFinding>();
  for (const f of out) {
    const cur = best.get(f.group);
    if (!cur || Math.abs(f.groupShare - f.overallShare) > Math.abs(cur.groupShare - cur.overallShare)) best.set(f.group, f);
  }
  return [...best.values()];
}

/** Validates then executes a spec over rows. Never executes when validation has a failure. */
export function runQuery(spec: QuerySpec, rows: Row[], reg: Registry): ExecutionOutcome {
  const pre = validateSpec(spec, reg);
  if (hasFailure(pre)) return { executed: false, checks: pre };

  const bases = spec.metrics.map((id) => reg.byId.get(id)!.sampleBase).filter((b): b is string => !!b);
  const leaves = [...new Set([...spec.metrics.flatMap((id) => leafIds(reg, id)), ...bases])];
  const filtered = rows.filter((r) => spec.filters.every((f) => f.values.includes(r[reg.dimensions[f.dimension]!.column] as string)));

  const groups = new Map<string, { dims: Record<string, string>; acc: Acc; n: number }>();
  const total: Acc = Object.fromEntries(leaves.map((l) => [l, 0]));
  for (const row of filtered) {
    const dims = Object.fromEntries(spec.dimensions.map((d) => [d, String(row[reg.dimensions[d]!.column])]));
    const key = spec.dimensions.map((d) => dims[d]).join("\u0000");
    let g = groups.get(key);
    if (!g) {
      g = { dims, acc: Object.fromEntries(leaves.map((l) => [l, 0])), n: 0 };
      groups.set(key, g);
    }
    g.n += 1;
    for (const l of leaves) {
      const c = leafContribution(reg.byId.get(l)!, row);
      g.acc[l] = (g.acc[l] as number) + c;
      total[l] = (total[l] as number) + c;
    }
  }
  if (spec.dimensions.length === 0) groups.set("", { dims: {}, acc: total, n: filtered.length });

  const effectiveN = (g: { acc: Acc; n: number }) => {
    const ns = spec.metrics.map((id) => {
      const b = reg.byId.get(id)!.sampleBase;
      return b ? (g.acc[b] as number) : g.n;
    });
    return Math.min(...ns);
  };

  const ratioParts = (id: string, acc: Acc): { calc?: Calculation; range?: [number, number] } => {
    const m = reg.byId.get(id)!;
    if (m.definition.kind !== "ratio") return {};
    const num = evaluate(reg, m.definition.numerator, acc) ?? 0;
    const den = evaluate(reg, m.definition.denominator, acc) ?? 0;
    const bothCounts = [m.definition.numerator, m.definition.denominator].every((r) => reg.byId.get(r)!.definition.kind === "count");
    return { calc: { numerator: num, denominator: den }, range: bothCounts && den > 0 ? wilson(num, den) : undefined };
  };

  let resultRows: ResultRow[] = [...groups.values()].map((g) => {
    const ranges: ResultRow["ranges"] = {};
    const calc: ResultRow["calc"] = {};
    for (const id of spec.metrics) {
      const p = ratioParts(id, g.acc);
      if (p.calc) calc[id] = p.calc;
      if (p.range) ranges[id] = [round(p.range[0]) as number, round(p.range[1]) as number];
    }
    return { dims: g.dims, n: effectiveN(g), ranges, calc, values: Object.fromEntries(spec.metrics.map((id) => [id, round(evaluate(reg, id, g.acc))])) };
  });

  const timeFirst = spec.dimensions.some((d) => d === "signup_month" || d === "signup_quarter");
  resultRows = resultRows.sort((a, b) => {
    if (timeFirst || spec.dimensions.length === 0) {
      for (const d of spec.dimensions) {
        const c = (a.dims[d] as string).localeCompare(b.dims[d] as string);
        if (c) return c;
      }
      return 0;
    }
    return ((b.values[spec.metrics[0] as string] ?? -1) as number) - ((a.values[spec.metrics[0] as string] ?? -1) as number);
  });

  const independentTotals = Object.fromEntries(spec.metrics.map((id) => [id, evaluate(reg, id, total) ?? 0]));

  const maturity: MaturityNote[] = spec.metrics
    .map((id) => ({ id, m: reg.byId.get(id)!.maturity }))
    .filter((x): x is { id: string; m: NonNullable<typeof x.m> } => !!x.m)
    .map(({ id, m }) => ({ metricId: id, days: m.days, total: filtered.length, excluded: filtered.filter((r) => r[m.column] !== 1).length }));
  const firstMaturity = spec.metrics.map((id) => reg.byId.get(id)!.maturity).find(Boolean);
  const measured = firstMaturity ? filtered.filter((r) => r[firstMaturity.column] === 1) : filtered;
  const ctx: PostContext = { maturity, composition: compositionFindings(spec, reg, filtered, measured, 30), asOf: reg.dataset.asOf };
  const post = validateResult(spec, reg, { rows: resultRows }, independentTotals, filtered.length, ctx);

  const columns: ResultColumn[] = [
    ...spec.dimensions.map((d): ResultColumn => ({ id: d, label: reg.dimensions[d]!.label, kind: "dimension" })),
    ...spec.metrics.map((id): ResultColumn => ({ id, label: reg.byId.get(id)!.label, kind: "metric", format: reg.byId.get(id)!.format })),
  ];

  const checks = [...pre, ...post];
  const result: QueryResult = {
    columns,
    rows: resultRows,
    sql: buildSql(spec, reg),
    lineage: buildLineage(spec, reg),
    rowsScanned: rows.length,
    rowsMatched: filtered.length,
    checks,
  };
  return { executed: !hasFailure(post), checks, result: hasFailure(post) ? undefined : result };
}

export { isEffectivelyDraft };
