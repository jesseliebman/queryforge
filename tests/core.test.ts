import { describe, expect, it } from "vitest";
import { DEFAULT_SEED, generateOrders } from "../src/core/data";
import { runQuery } from "../src/core/execute";
import { RuleBasedPlanner } from "../src/core/planner";
import { loadRegistry, registry } from "../src/core/registry";
import { buildSql } from "../src/core/sql";
import { hasFailure, validateResult, validateSpec } from "../src/core/validate";
import type { OrderRow, QuerySpec, RawRegistry } from "../src/core/types";
import raw from "../src/registry/metrics.json";

const rows = generateOrders();
const spec = (p: Partial<QuerySpec>): QuerySpec => ({ metrics: ["net_revenue"], dimensions: [], filters: [], ...p });
const codes = (s: QuerySpec) => validateSpec(s, registry).filter((c) => c.status === "fail").map((c) => c.code);

describe("AC-01..04 registry", () => {
  it("defines >= 7 metrics with required governance fields", () => {
    expect(registry.metrics.length).toBeGreaterThanOrEqual(7);
    for (const m of registry.metrics) {
      expect(m.owner).toBeTruthy();
      expect(m.description).toBeTruthy();
      expect(["certified", "draft"]).toContain(m.status);
      expect(m.dimensions.length).toBeGreaterThan(0);
      expect(m.synonyms.length).toBeGreaterThan(0);
    }
  });
  it("includes a draft metric (AC-03)", () => {
    expect(registry.metrics.some((m) => m.status === "draft")).toBe(true);
  });
  const clone = () => JSON.parse(JSON.stringify(raw)) as RawRegistry;
  it("rejects duplicate ids", () => {
    const r = clone();
    r.metrics.push({ ...r.metrics[0]! });
    expect(() => loadRegistry(r)).toThrow(/duplicate/);
  });
  it("rejects unknown dimensions", () => {
    const r = clone();
    r.metrics[0]!.dimensions.push("planet");
    expect(() => loadRegistry(r)).toThrow(/unknown dimension/);
  });
  it("rejects ratios with missing components", () => {
    const r = clone();
    const aov = r.metrics.find((m) => m.id === "aov")!;
    if (aov.definition.kind === "ratio") aov.definition.denominator = "nope";
    expect(() => loadRegistry(r)).toThrow(/missing metric/);
  });
});

describe("AC-05..06 synthetic data", () => {
  it("is deterministic for a seed and differs across seeds", () => {
    expect(generateOrders(DEFAULT_SEED)).toEqual(generateOrders(DEFAULT_SEED));
    expect(generateOrders(1)).not.toEqual(generateOrders(2));
  });
  it("covers 2025 with enough variety and volume", () => {
    expect(rows.length).toBeGreaterThanOrEqual(5000);
    expect(new Set(rows.map((r) => r.month)).size).toBe(12);
    expect(new Set(rows.map((r) => r.region)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(rows.map((r) => r.channel)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(rows.map((r) => r.category)).size).toBeGreaterThanOrEqual(5);
    expect(rows.every((r) => r.order_date.startsWith("2025-"))).toBe(true);
  });
  it("never has refunds exceeding net-of-discount value", () => {
    expect(rows.every((r) => r.refund_amount <= r.gross_amount - r.discount_amount + 1e-9)).toBe(true);
  });
});

describe("AC-08..10 pre-execution validation", () => {
  it("blocks empty metrics (V001)", () => expect(codes(spec({ metrics: [] }))).toContain("V001"));
  it("blocks unknown metric (V002)", () => expect(codes(spec({ metrics: ["profit"] }))).toContain("V002"));
  it("blocks unknown dimension (V003)", () => expect(codes(spec({ dimensions: ["planet"] }))).toContain("V003"));
  it("blocks disallowed dimension (V004)", () =>
    expect(codes(spec({ metrics: ["refund_rate"], dimensions: ["customer_type"] }))).toContain("V004"));
  it("blocks bad filter value (V005)", () =>
    expect(codes(spec({ filters: [{ dimension: "region", values: ["Atlantis"] }] }))).toContain("V005"));
  it("blocks empty filter values (V005)", () =>
    expect(codes(spec({ filters: [{ dimension: "region", values: [] }] }))).toContain("V005"));
  it("blocks more than 2 dimensions (V006)", () =>
    expect(codes(spec({ dimensions: ["region", "channel", "category"] }))).toContain("V006"));
  it("blocks draft metrics by default, including via ratio components (V007)", () => {
    expect(codes(spec({ metrics: ["new_customer_share"] }))).toContain("V007");
    expect(codes(spec({ metrics: ["new_customer_orders"] }))).toContain("V007");
  });
  it("allows draft with override and adds a warning (V008)", () => {
    const checks = validateSpec(spec({ metrics: ["new_customer_share"], allowDraft: true }), registry);
    expect(hasFailure(checks)).toBe(false);
    expect(checks.find((c) => c.code === "V008")?.status).toBe("warn");
  });
  it("passes a clean spec with all pass entries", () => {
    const checks = validateSpec(spec({ dimensions: ["region"] }), registry);
    expect(checks.every((c) => c.status === "pass")).toBe(true);
    expect(checks.every((c) => /^V\d{3}$/.test(c.code) && c.message)).toBe(true);
  });
  it("does not execute when validation fails", () => {
    const out = runQuery(spec({ metrics: ["profit"] }), rows, registry);
    expect(out.executed).toBe(false);
    expect(out.result).toBeUndefined();
  });
});

describe("AC-13..16 execution", () => {
  it("matches hand-computed totals", () => {
    const out = runQuery(spec({ metrics: ["gross_revenue", "net_revenue", "orders", "units"] }), rows, registry);
    const r = out.result!.rows[0]!.values;
    const gross = rows.reduce((s, x) => s + x.gross_amount, 0);
    const net = rows.reduce((s, x) => s + x.gross_amount - x.discount_amount - x.refund_amount, 0);
    expect(r.gross_revenue).toBeCloseTo(gross, 2);
    expect(r.net_revenue).toBeCloseTo(net, 2);
    expect(r.orders).toBe(rows.length);
    expect(r.units).toBe(rows.reduce((s, x) => s + x.units, 0));
  });
  it("computes ratios from summed components, not an average of group ratios (AC-14)", () => {
    const out = runQuery(spec({ metrics: ["aov"], dimensions: ["region"] }), rows, registry);
    const byRegion = out.result!.rows;
    for (const g of byRegion) {
      const sub = rows.filter((x) => x.region === g.dims.region);
      const expected = sub.reduce((s, x) => s + x.gross_amount - x.discount_amount - x.refund_amount, 0) / sub.length;
      expect(g.values.aov).toBeCloseTo(expected, 4);
    }
    const naive = byRegion.reduce((s, g) => s + (g.values.aov as number), 0) / byRegion.length;
    const overall = runQuery(spec({ metrics: ["aov"] }), rows, registry).result!.rows[0]!.values.aov as number;
    expect(Math.abs(naive - overall)).toBeGreaterThan(1e-9); // proves the two methods differ on this data
  });
  it("applies filters and reports scanned vs matched rows", () => {
    const out = runQuery(spec({ metrics: ["orders"], filters: [{ dimension: "region", values: ["West"] }] }), rows, registry);
    expect(out.result!.rowsScanned).toBe(rows.length);
    expect(out.result!.rowsMatched).toBe(rows.filter((r) => r.region === "West").length);
    expect(out.result!.rows[0]!.values.orders).toBe(out.result!.rowsMatched);
  });
  it("orders time dimensions chronologically", () => {
    const out = runQuery(spec({ dimensions: ["month"] }), rows, registry);
    const months = out.result!.rows.map((r) => r.dims.month!);
    expect(months).toEqual([...months].sort());
    expect(months).toHaveLength(12);
  });
  it("returns null for a ratio with a zero denominator", () => {
    const empty: OrderRow[] = [];
    const out = runQuery(spec({ metrics: ["aov"] }), empty, registry);
    expect(out.result!.rows[0]!.values.aov).toBeNull();
  });
  it("generates SQL from registry definitions (AC-15)", () => {
    const sql = buildSql(spec({ metrics: ["net_revenue", "aov"], dimensions: ["region"], filters: [{ dimension: "channel", values: ["Web"] }] }), registry);
    expect(sql).toContain("SUM(gross_amount - discount_amount - refund_amount) AS net_revenue");
    expect(sql).toContain("NULLIF(COUNT(*), 0)");
    expect(sql).toContain("WHERE channel IN ('Web')");
    expect(sql).toContain("GROUP BY 1");
  });
  it("escapes quotes in generated SQL values", () => {
    const sql = buildSql(spec({ filters: [{ dimension: "region", values: ["O'Brien"] }] }), registry);
    expect(sql).toContain("'O''Brien'");
  });
  it("lineage lists requested metrics and ratio components with owner and status (AC-16)", () => {
    const out = runQuery(spec({ metrics: ["aov"] }), rows, registry);
    const l = out.result!.lineage;
    expect(l.map((e) => e.metricId)).toEqual(["aov", "net_revenue", "orders"]);
    expect(l[0]!.role).toBe("requested");
    expect(l[1]!.role).toBe("component");
    expect(l.every((e) => e.owner && e.status)).toBe(true);
  });
});

describe("AC-11..12 post-execution checks", () => {
  it("reconciles additive grouped totals to the independent total", () => {
    const out = runQuery(spec({ metrics: ["net_revenue", "orders"], dimensions: ["region", "channel"] }), rows, registry);
    const c = out.result!.checks.find((x) => x.code === "V101")!;
    expect(c.status).toBe("pass");
  });
  it("warns on small samples", () => {
    const out = runQuery(
      spec({ metrics: ["orders"], dimensions: ["region", "month"], filters: [{ dimension: "category", values: ["Accessories"] }] }),
      rows,
      registry,
    );
    expect(out.result!.checks.find((x) => x.code === "V102")?.status).toBe("warn");
  });
  it("warns on empty results (V103)", () => {
    const out = runQuery(spec({ filters: [{ dimension: "region", values: ["West"] }] }), rows.filter((r) => r.region !== "West"), registry);
    expect(out.result!.checks.find((x) => x.code === "V103")?.status).toBe("warn");
  });
  it("flags reconciliation failure when grouped totals disagree with the independent total", () => {
    const result = { rows: [{ dims: { region: "West" }, values: { orders: 10 }, n: 100 }, { dims: { region: "South" }, values: { orders: 5 }, n: 100 }] };
    const checks = validateResult(spec({ metrics: ["orders"], dimensions: ["region"] }), registry, result, { orders: 20 }, 200);
    expect(checks.find((c) => c.code === "V101")?.status).toBe("fail");
  });
});

describe("AC-17..21 planner", () => {
  const plan = (q: string) => RuleBasedPlanner.plan(q, registry);
  it("maps a plain question to a spec", () => {
    const p = plan("What was net revenue by region?");
    expect(p.status).toBe("ok");
    if (p.status === "ok") {
      expect(p.spec.metrics).toEqual(["net_revenue"]);
      expect(p.spec.dimensions).toEqual(["region"]);
    }
  });
  it("prefers the longest synonym (gross revenue vs revenue)", () => {
    const p = plan("gross revenue by quarter");
    expect(p.status === "ok" && p.spec.metrics).toEqual(["gross_revenue"]);
  });
  it("handles multiple metrics, filters and time grain", () => {
    const p = plan("Show monthly net revenue and orders for the West on mobile");
    expect(p.status).toBe("ok");
    if (p.status === "ok") {
      expect(p.spec.metrics.sort()).toEqual(["net_revenue", "orders"]);
      expect(p.spec.dimensions).toEqual(["month"]);
      expect(p.spec.filters).toContainEqual({ dimension: "region", values: ["West"] });
      expect(p.spec.filters).toContainEqual({ dimension: "channel", values: ["Mobile App"] });
    }
  });
  it("parses quarter filters", () => {
    const p = plan("orders by category in Q3");
    expect(p.status === "ok" && p.spec.filters).toContainEqual({ dimension: "quarter", values: ["2025-Q3"] });
  });
  it("records assumptions when a synonym was mapped", () => {
    const p = plan("revenue by region");
    expect(p.status === "ok" && p.assumptions.join(" ")).toMatch(/Net revenue/);
  });
  it("refuses undefined business terms instead of guessing (AC-18)", () => {
    const p = plan("What was our profit margin by region?");
    expect(p.status).toBe("refused");
    if (p.status === "refused") {
      expect(p.reason).toMatch(/profit/);
      expect(p.suggestions.length).toBeGreaterThan(0);
    }
  });
  it("refuses when a known metric is mixed with an unsupported term", () => {
    expect(plan("net revenue and profit by region").status).toBe("refused");
  });
  it("refuses unmatched questions", () => {
    expect(plan("tell me a joke").status).toBe("refused");
  });
  it("planner output goes through validation (AC-21): refund rate by customer type is blocked", () => {
    const p = plan("refund rate by customer type");
    expect(p.status).toBe("ok");
    if (p.status === "ok") expect(runQuery(p.spec, rows, registry).executed).toBe(false);
  });
  it("planner never sets the draft override", () => {
    const p = plan("new customer share by channel");
    expect(p.status === "ok" && p.spec.allowDraft).toBeFalsy();
    if (p.status === "ok") expect(runQuery(p.spec, rows, registry).executed).toBe(false);
  });
  it("end to end: every example question behaves as documented", async () => {
    const { EXAMPLES } = await import("../src/ui/examples");
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(6);
    for (const ex of EXAMPLES) {
      const p = plan(ex.question);
      if (ex.expect === "refused") {
        expect(p.status, ex.question).toBe("refused");
        continue;
      }
      expect(p.status, ex.question).toBe("ok");
      if (p.status !== "ok") continue;
      const out = runQuery(p.spec, rows, registry);
      if (ex.expect === "blocked") expect(out.executed, ex.question).toBe(false);
      else {
        expect(out.executed, ex.question).toBe(true);
        const hasWarn = out.checks.some((c) => c.status === "warn");
        expect(hasWarn, ex.question).toBe(ex.expect === "warning");
      }
    }
  });
});
