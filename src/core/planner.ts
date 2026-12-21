import type { Filter, QuerySpec, RawConcept, Registry } from "./types";

export interface Interpretation {
  interpretation: string[];
  assumptions: string[];
}

/** The definition a visitor was offered and the one they chose. Recorded in the audit record. */
export interface Clarification {
  conceptId: string;
  word: string;
  prompt: string;
  options: { metricId: string; label: string; plain: string }[];
  chosen?: string;
}

export type PlanResult =
  | ({ status: "ok"; spec: QuerySpec; clarification?: Clarification } & Interpretation)
  | { status: "refused"; reason: string; suggestions: string[] }
  | { status: "clarify"; clarification: Clarification; draft: Draft }
  | { status: "causal"; metricId: string; dimensions: string[]; filters: Filter[]; event?: string; reason?: string; assumptions: string[] };

/** What the planner understood before the ambiguous word is resolved. */
export interface Draft {
  dimensions: string[];
  filters: Filter[];
  assumptions: string[];
  question: string;
}

/** Swap point: an LLM-backed planner implements this same interface. Output is always re-validated. */
export interface Planner {
  readonly name: string;
  plan(question: string, reg: Registry): PlanResult;
  /** Completes a clarification with the visitor's chosen governed definition. */
  resolve(draft: Draft, clarification: Clarification, metricId: string, reg: Registry): PlanResult;
}

/** Business terms we recognize but deliberately do not define. Better to refuse than to guess. */
const UNSUPPORTED_TERMS = ["profit", "margin", "ltv", "lifetime value", "clv", "churn", "churn rate", "conversion", "conversion rate", "roas", "cac", "cost per acquisition", "customer acquisition cost", "revenue", "arpu", "mrr", "forecast", "predict", "traffic", "sessions"];

const CAUSAL_TRIGGERS = ["cause", "caused", "causes", "causing", "because of", "due to", "led to", "result of", "impact of", "effect of", "responsible for"];

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, phrase: string) => new RegExp(`(^|[^a-z0-9])${esc(phrase)}([^a-z0-9]|$)`).test(text);

const normalize = (q: string) => q.toLowerCase().replace(/[-–]/g, " ").replace(/[?!.,;:()"]/g, " ").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();

function matchConcept(text: string, reg: Registry): { concept: RawConcept; word: string } | undefined {
  for (const concept of reg.concepts) {
    const word = [...concept.triggers].sort((a, b) => b.length - a.length).find((t) => has(text, t));
    if (word) return { concept, word };
  }
  return undefined;
}

export const RuleBasedPlanner: Planner = {
  name: "Rule-based planner (no LLM)",

  plan(question, reg) {
    const text = normalize(question);
    const assumptions: string[] = [];
    const interpretation: string[] = [];

    const unsupported = UNSUPPORTED_TERMS.filter((t) => has(text, t));

    // Longest-synonym-first, masking matched text so "day 90 retention" does not also match "retention".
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

    const certified = reg.metrics.filter((m) => m.status === "certified" && m.definition.kind === "ratio").map((m) => m.label);
    const suggestions = [...certified, "Members signed up"];
    if (unsupported.length) {
      return {
        status: "refused",
        reason: `"${unsupported.join('", "')}" is not defined in the metric registry, so I won't guess a calculation for it.`,
        suggestions,
      };
    }

    // Dimensions and filters (shared by every path below).
    const dims: string[] = [];
    for (const [id, d] of Object.entries(reg.dimensions)) {
      if (d.synonyms.some((s) => has(text, s))) dims.push(id);
    }
    const pos = (id: string) => Math.min(...reg.dimensions[id]!.synonyms.map((s) => (has(text, s) ? text.indexOf(s) : 1e9)));
    dims.sort((a, b) => pos(a) - pos(b));
    // "month" and "quarter" both match? Keep the first mentioned.
    const timeDims: string[] = dims.filter((d) => d === "signup_month" || d === "signup_quarter");
    const useDims = dims.filter((d) => !timeDims.includes(d) || d === timeDims[0]).slice(0, 3);

    const filters: Filter[] = [];
    const addFilter = (dimension: string, value: string) => {
      const f = filters.find((x) => x.dimension === dimension);
      if (f) f.values.includes(value) || f.values.push(value);
      else filters.push({ dimension, values: [value] });
    };
    for (const [dimId, d] of Object.entries(reg.dimensions)) {
      if (dimId === "signup_month" || dimId === "signup_quarter") continue;
      for (const v of d.values) if (has(text, v.toLowerCase())) addFilter(dimId, v);
    }
    const qm = text.match(/\bq([1-4])\b/);
    if (qm) addFilter("signup_quarter", `2025-Q${qm[1]}`);
    if (has(text, "last quarter")) {
      addFilter("signup_quarter", "2025-Q4");
      assumptions.push('Data ends December 2025, so "last quarter" means 2025-Q4.');
    }
    MONTHS.forEach((name, i) => {
      if (has(text, name)) addFilter("signup_month", `2025-${String(i + 1).padStart(2, "0")}`);
    });

    const describe = (ms: string[], pre: Interpretation): Interpretation => {
      const interp = [`Metrics: ${ms.map((id) => reg.byId.get(id)!.label).join(", ")}`, ...pre.interpretation];
      for (const f of filters) interp.push(`Filter: ${reg.dimensions[f.dimension]!.label} is ${f.values.join(" or ")}`);
      interp.push(useDims.length ? `Grouped by: ${useDims.map((d) => reg.dimensions[d]!.label).join(", ")}` : "No grouping (single total)");
      return { interpretation: interp, assumptions: [...pre.assumptions, `Data covers ${reg.dataset.period.toLowerCase()}, as of ${reg.dataset.asOf}.`] };
    };

    // Causal questions get a structured four-part response, never an answer to "did X cause Y".
    const causalWord = CAUSAL_TRIGGERS.find((t) => has(text, t));
    if (causalWord) {
      const fallbackMetric = metrics.find((id) => reg.byId.get(id)!.additive) ?? (has(text, "sign ups") || has(text, "signups") || has(text, "members") ? "members_signed_up" : undefined);
      const monthFilter = filters.find((f) => f.dimension === "signup_month");
      const rest = filters.filter((f) => f.dimension !== "signup_month");
      if (!fallbackMetric || !monthFilter || monthFilter.values.length !== 1) {
        return {
          status: "causal",
          metricId: fallbackMetric ?? "members_signed_up",
          dimensions: [],
          filters: rest,
          reason: !fallbackMetric
            ? "Name the thing that changed, for example sign-ups."
            : "Name the month the change happened, for example November, so I can compare it with the months before.",
          assumptions: [...assumptions],
        };
      }
      return { status: "causal", metricId: fallbackMetric, dimensions: [], filters: rest, event: monthFilter.values[0], assumptions: [...assumptions, `Read "${causalWord}" as a causal claim, which this data cannot settle by itself.`] };
    }

    // An explicit governed definition skips clarification.
    const retentionFamily = metrics.filter((id) => !!reg.byId.get(id)!.maturity || id === "activity_rate_d90_all");
    const found = matchConcept(text, reg);
    if (found && retentionFamily.length === 0) {
      const clarification: Clarification = {
        conceptId: found.concept.id,
        word: found.word,
        prompt: found.concept.prompt,
        options: found.concept.options.map((o) => ({ metricId: o.metricId, label: reg.byId.get(o.metricId)!.label, plain: o.plain })),
      };
      return { status: "clarify", clarification, draft: { dimensions: useDims, filters, assumptions, question } };
    }

    if (metrics.length === 0) {
      return { status: "refused", reason: "I couldn't match your question to any governed metric.", suggestions };
    }
    const spec: QuerySpec = { metrics, dimensions: useDims, filters };
    return { status: "ok", spec, ...describe(metrics, { interpretation: [], assumptions }) };
  },

  resolve(draft, clarification, metricId, reg) {
    const chosen = clarification.options.find((o) => o.metricId === metricId);
    if (!chosen) return { status: "refused", reason: "That definition is not one of the governed options.", suggestions: clarification.options.map((o) => o.label) };
    const spec: QuerySpec = { metrics: [metricId], dimensions: draft.dimensions, filters: draft.filters };
    const interpretation = [`Metrics: ${chosen.label} (you chose this definition of "${clarification.word}")`];
    for (const f of draft.filters) interpretation.push(`Filter: ${reg.dimensions[f.dimension]!.label} is ${f.values.join(" or ")}`);
    interpretation.push(draft.dimensions.length ? `Grouped by: ${draft.dimensions.map((d) => reg.dimensions[d]!.label).join(", ")}` : "No grouping (single total)");
    return {
      status: "ok",
      spec,
      clarification: { ...clarification, chosen: metricId },
      interpretation,
      assumptions: [...draft.assumptions, `"${clarification.word}" was ambiguous, so you chose "${chosen.label}": ${chosen.plain}`, `Data covers ${reg.dataset.period.toLowerCase()}, as of ${reg.dataset.asOf}.`],
    };
  },
};
