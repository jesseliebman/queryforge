import type { Filter, QuerySpec, Registry } from "./types";

export type PlanResult =
  | { status: "ok"; spec: QuerySpec; interpretation: string[]; assumptions: string[] }
  | { status: "refused"; reason: string; suggestions: string[] };

/** Swap point: an LLM-backed planner implements this same interface. Output is always re-validated. */
export interface Planner {
  readonly name: string;
  plan(question: string, reg: Registry): PlanResult;
}

/** Business terms we recognize but deliberately do not define. Better to refuse than to guess. */
const UNSUPPORTED_TERMS = ["profit", "margin", "cogs", "ltv", "lifetime value", "churn", "conversion", "roas", "cac", "traffic", "sessions", "inventory", "forecast", "predict"];

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const VALUE_ALIASES: Record<string, Record<string, string>> = {
  channel: { mobile: "Mobile App", app: "Mobile App", "mobile app": "Mobile App" },
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, phrase: string) => new RegExp(`(^|[^a-z0-9])${esc(phrase)}([^a-z0-9]|$)`).test(text);

export const RuleBasedPlanner: Planner = {
  name: "Rule-based planner (no LLM)",
  plan(question, reg) {
    const text = question.toLowerCase().replace(/[?!.,]/g, " ").replace(/\s+/g, " ").trim();
    const interpretation: string[] = [];
    const assumptions: string[] = [];

    const unsupported = UNSUPPORTED_TERMS.filter((t) => has(text, t));

    // Longest-synonym-first, masking matched text so "gross revenue" doesn't also match "revenue".
    const candidates = reg.metrics
      .flatMap((m) => m.synonyms.map((s) => ({ id: m.id, syn: s })))
      .sort((a, b) => b.syn.length - a.syn.length);
    let masked = ` ${text} `;
    const metrics: string[] = [];
    for (const { id, syn } of candidates) {
      if (has(masked, syn)) {
        if (!metrics.includes(id)) {
          metrics.push(id);
          const m = reg.byId.get(id)!;
          if (syn !== m.label.toLowerCase() && syn !== id.replace(/_/g, " ")) assumptions.push(`Read "${syn}" as the registry metric "${m.label}".`);
        }
        masked = masked.replace(new RegExp(`(^|[^a-z0-9])${esc(syn)}(?=[^a-z0-9]|$)`, "g"), "$1 ");
      }
    }

    const certified = reg.metrics.filter((m) => m.status === "certified" && !["refunded_amount"].includes(m.id)).map((m) => m.label);
    if (unsupported.length) {
      return {
        status: "refused",
        reason: `"${unsupported.join('", "')}" is not defined in the metric registry, so I won't guess a calculation for it.`,
        suggestions: certified.slice(0, 6),
      };
    }
    if (metrics.length === 0) {
      return {
        status: "refused",
        reason: "I couldn't match your question to any governed metric.",
        suggestions: certified.slice(0, 6),
      };
    }
    interpretation.push(`Metrics: ${metrics.map((id) => reg.byId.get(id)!.label).join(", ")}`);

    // Dimensions: any dimension synonym mentioned. "<dimension> filter value" mentions are handled below.
    const dims: string[] = [];
    for (const [id, d] of Object.entries(reg.dimensions)) {
      if (d.synonyms.some((s) => has(text, s))) dims.push(id);
    }
    // Avoid double-counting: month and quarter both -> keep the first mentioned by position.
    const pos = (id: string) => Math.min(...reg.dimensions[id]!.synonyms.map((s) => (has(text, s) ? text.indexOf(s) : 1e9)));
    dims.sort((a, b) => pos(a) - pos(b));
    const useDims = dims.slice(0, 3);

    // Filters from dimension values and months/quarters.
    const filters: Filter[] = [];
    const addFilter = (dimension: string, value: string) => {
      const f = filters.find((x) => x.dimension === dimension);
      if (f) f.values.includes(value) || f.values.push(value);
      else filters.push({ dimension, values: [value] });
    };
    for (const [dimId, d] of Object.entries(reg.dimensions)) {
      if (dimId === "month" || dimId === "quarter" || dimId === "customer_type") continue;
      for (const v of d.values) if (has(text, v.toLowerCase())) addFilter(dimId, v);
      for (const [alias, v] of Object.entries(VALUE_ALIASES[dimId] ?? {})) if (has(text, alias)) addFilter(dimId, v);
    }
    const qm = text.match(/\bq([1-4])\b/);
    if (qm) addFilter("quarter", `2025-Q${qm[1]}`);
    if (has(text, "last quarter")) {
      addFilter("quarter", "2025-Q4");
      assumptions.push('Data ends December 2025, so "last quarter" means 2025-Q4.');
    }
    MONTHS.forEach((name, i) => {
      if (has(text, name)) addFilter("month", `2025-${String(i + 1).padStart(2, "0")}`);
    });

    // A dimension that is also being filtered (e.g. "revenue by quarter in Q3") stays a grouping if requested.
    for (const f of filters) {
      const d = reg.dimensions[f.dimension]!;
      interpretation.push(`Filter: ${d.label} is ${f.values.join(" or ")}`);
    }
    interpretation.push(useDims.length ? `Grouped by: ${useDims.map((d) => reg.dimensions[d]!.label).join(", ")}` : "No grouping (single total)");
    assumptions.push("Data covers calendar year 2025 only.");

    return { status: "ok", spec: { metrics, dimensions: useDims, filters }, interpretation, assumptions };
  },
};
