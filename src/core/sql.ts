import type { Condition, QuerySpec, RawMetric, Registry } from "./types";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const lit = (v: string | number) => (typeof v === "number" ? String(v) : q(v));
const cond = (c: Condition) => `${c.column} = ${lit(c.equals)}`;

export const dimExpr = (id: string, reg: Registry) => reg.dimensions[id]?.column as string;

/** SQL aggregate expression for a metric, derived only from registry definitions. */
export function metricSql(m: RawMetric, reg: Registry): string {
  const d = m.definition;
  if (d.kind === "sum") {
    const expr = d.terms.map((t, i) => (i === 0 ? (t.sign === -1 ? `-${t.column}` : t.column) : `${t.sign === 1 ? "+" : "-"} ${t.column}`)).join(" ");
    return `SUM(${expr})`;
  }
  if (d.kind === "count") {
    return d.where && d.where.length ? `COUNT(CASE WHEN ${d.where.map(cond).join(" AND ")} THEN 1 END)` : "COUNT(*)";
  }
  const num = metricSql(reg.byId.get(d.numerator) as RawMetric, reg);
  const den = metricSql(reg.byId.get(d.denominator) as RawMetric, reg);
  return `1.0 * ${num} / NULLIF(${den}, 0)`;
}

export function buildSql(spec: QuerySpec, reg: Registry): string {
  const dimSel = spec.dimensions.map((d) => `  ${dimExpr(d, reg)} AS ${d}`);
  const metSel = spec.metrics.map((id) => `  ${metricSql(reg.byId.get(id) as RawMetric, reg)} AS ${id}`);
  const lines = ["SELECT", [...dimSel, ...metSel].join(",\n"), `FROM ${reg.dataset.table}`];
  if (spec.filters.length) {
    const conds = spec.filters.map((f) => `${dimExpr(f.dimension, reg)} IN (${f.values.map(q).join(", ")})`);
    lines.push(`WHERE ${conds.join("\n  AND ")}`);
  }
  if (spec.dimensions.length) {
    lines.push(`GROUP BY ${spec.dimensions.map((_, i) => i + 1).join(", ")}`);
    const timeFirst = spec.dimensions.some((d) => d === "signup_month" || d === "signup_quarter");
    lines.push(timeFirst ? `ORDER BY ${spec.dimensions.map((_, i) => i + 1).join(", ")}` : `ORDER BY ${spec.dimensions.length + 1} ${spec.rank === "lowest" ? "ASC" : "DESC"}`);
  }
  return lines.join("\n") + ";";
}
