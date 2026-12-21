import { isEffectivelyDraft, leafIds } from "./registry";
import { buildSql, metricSql } from "./sql";
import { hasFailure, validateResult, validateSpec } from "./validate";
import type {
  ExecutionOutcome,
  LineageEntry,
  OrderRow,
  QueryResult,
  QuerySpec,
  RawMetric,
  Registry,
  ResultColumn,
  ResultRow,
} from "./types";

type Acc = Record<string, number>; // leaf metric id -> running sum/count

function leafContribution(m: RawMetric, row: OrderRow): number {
  const d = m.definition;
  if (d.kind === "sum") return d.terms.reduce((s, t) => s + t.sign * row[t.column], 0);
  if (d.kind === "count") return !d.where || row[d.where.column] === d.where.equals ? 1 : 0;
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

function describe(m: RawMetric, reg: Registry): string {
  return metricSql(m, reg);
}

function buildLineage(spec: QuerySpec, reg: Registry): LineageEntry[] {
  const out: LineageEntry[] = [];
  const seen = new Set<string>();
  const add = (id: string, role: "requested" | "component") => {
    if (seen.has(id)) return;
    seen.add(id);
    const m = reg.byId.get(id)!;
    out.push({ metricId: id, label: m.label, owner: m.owner, status: m.status, role, definition: describe(m, reg) });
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

/** Validates then executes a spec over rows. Never executes when validation has a failure. */
export function runQuery(spec: QuerySpec, rows: OrderRow[], reg: Registry): ExecutionOutcome {
  const pre = validateSpec(spec, reg);
  if (hasFailure(pre)) return { executed: false, checks: pre };

  const leaves = [...new Set(spec.metrics.flatMap((id) => leafIds(reg, id)))];
  const filtered = rows.filter((r) =>
    spec.filters.every((f) => f.values.includes(r[f.dimension as keyof OrderRow] as unknown as string)),
  );

  const groups = new Map<string, { dims: Record<string, string>; acc: Acc; n: number }>();
  const total: Acc = Object.fromEntries(leaves.map((l) => [l, 0]));
  for (const row of filtered) {
    const dims = Object.fromEntries(spec.dimensions.map((d) => [d, String(row[d as keyof OrderRow])]));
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

  let resultRows: ResultRow[] = [...groups.values()].map((g) => ({
    dims: g.dims,
    n: g.n,
    values: Object.fromEntries(spec.metrics.map((id) => [id, round(evaluate(reg, id, g.acc))])),
  }));

  const timeFirst = spec.dimensions.some((d) => d === "month" || d === "quarter");
  resultRows = resultRows.sort((a, b) => {
    if (timeFirst || spec.dimensions.length === 0) {
      for (const d of spec.dimensions) {
        const c = (a.dims[d] as string).localeCompare(b.dims[d] as string);
        if (c) return c;
      }
      return 0;
    }
    return ((b.values[spec.metrics[0] as string] ?? 0) as number) - ((a.values[spec.metrics[0] as string] ?? 0) as number);
  });

  const independentTotals = Object.fromEntries(spec.metrics.map((id) => [id, evaluate(reg, id, total) ?? 0]));
  const post = validateResult(spec, reg, { rows: resultRows }, independentTotals, filtered.length);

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
