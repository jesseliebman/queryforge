import type { QuerySpec, RawMetric, Registry } from "./types";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

const DIM_EXPR: Record<string, string> = {
  month: "SUBSTR(order_date, 1, 7)",
  quarter: "SUBSTR(order_date, 1, 4) || '-Q' || ((CAST(SUBSTR(order_date, 6, 2) AS INTEGER) + 2) / 3)",
};
export const dimExpr = (id: string, reg: Registry) => DIM_EXPR[id] ?? (reg.dimensions[id]?.column as string);

/** SQL aggregate expression for a metric, derived only from registry definitions. */
export function metricSql(m: RawMetric, reg: Registry): string {
  const d = m.definition;
  if (d.kind === "sum") {
    const expr = d.terms.map((t, i) => (i === 0 ? (t.sign === -1 ? `-${t.column}` : t.column) : `${t.sign === 1 ? "+" : "-"} ${t.column}`)).join(" ");
    return `SUM(${expr})`;
  }
  if (d.kind === "count") {
    return d.where ? `COUNT(CASE WHEN ${d.where.column} = ${q(d.where.equals)} THEN 1 END)` : "COUNT(*)";
  }
  const num = metricSql(reg.byId.get(d.numerator) as RawMetric, reg);
  const den = metricSql(reg.byId.get(d.denominator) as RawMetric, reg);
  return `1.0 * ${num} / NULLIF(${den}, 0)`;
}

export function buildSql(spec: QuerySpec, reg: Registry): string {
  const dimSel = spec.dimensions.map((d) => `  ${dimExpr(d, reg)} AS ${d}`);
  const metSel = spec.metrics.map((id) => `  ${metricSql(reg.byId.get(id) as RawMetric, reg)} AS ${id}`);
  const lines = ["SELECT", [...dimSel, ...metSel].join(",\n"), "FROM orders"];
  if (spec.filters.length) {
    const conds = spec.filters.map((f) => `${dimExpr(f.dimension, reg)} IN (${f.values.map(q).join(", ")})`);
    lines.push(`WHERE ${conds.join("\n  AND ")}`);
  }
  if (spec.dimensions.length) {
    lines.push(`GROUP BY ${spec.dimensions.map((_, i) => i + 1).join(", ")}`);
    const timeFirst = spec.dimensions.some((d) => d === "month" || d === "quarter");
    lines.push(timeFirst ? `ORDER BY ${spec.dimensions.map((_, i) => i + 1).join(", ")}` : `ORDER BY ${spec.dimensions.length + 1} DESC`);
  }
  return lines.join("\n") + ";";
}
