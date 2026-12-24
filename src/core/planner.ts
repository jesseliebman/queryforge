import { say } from "./format";
import { nearestQuestions } from "./nearest";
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

/**
 * Why a question was refused: a term we know but do not define, nothing recognized, a cut or period the data
 * does not have, a word in the question that the planner cannot act on, or a cause question missing its month or change.
 */
export type RefusalKind = "undefined" | "unmatched" | "scope" | "wording" | "cause";

export type PlanResult =
  | ({ status: "ok"; spec: QuerySpec; clarification?: Clarification } & Interpretation)
  /** `reason` is one plain sentence. `suggestions` are questions that run, close to the one that was stopped. */
  | { status: "refused"; reason: string; suggestions: string[]; why?: RefusalKind }
  | { status: "clarify"; clarification: Clarification; draft: Draft }
  | { status: "causal"; metricId: string; dimensions: string[]; filters: Filter[]; event?: string; reason?: string; assumptions: string[] };

/** What the planner understood before the ambiguous word is resolved. */
export interface Draft {
  dimensions: string[];
  filters: Filter[];
  rank?: "lowest";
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

/** Business terms we recognize but deliberately do not define, by what the data is missing. Better to refuse than to guess. */
const NEEDS_COST = ["profit", "profitable", "margin", "roas", "roi", "payback", "cac", "cost per acquisition", "customer acquisition cost", "spend", "spending", "cost", "costs", "cpi", "cpa", "worth", "worth it", "worth paying for", "value", "valuable"];
const NEEDS_SPEND = ["ltv", "lifetime value", "clv", "revenue", "arpu", "mrr"];
const NEEDS_DEFINITION = ["churn", "churn rate", "conversion", "conversion rate", "forecast", "predict", "traffic", "sessions", "installs", "downloads", "playtime", "engagement"];
const UNSUPPORTED_TERMS = [...NEEDS_COST, ...NEEDS_SPEND, ...NEEDS_DEFINITION];

/** One sentence naming the term and what is missing. The longest form of a term stands for the shorter ones inside it. */
function undefinedReason(found: string[]): string {
  const terms = found.filter((t) => !found.some((o) => o !== t && has(o, t)));
  const missing = terms.some((t) => NEEDS_SPEND.includes(t))
    ? "because this data doesn't record how much players spent"
    : terms.some((t) => NEEDS_COST.includes(t))
      ? "because this data doesn't record what a player costs to bring in"
      : "so I won't guess a number for it";
  return `"${terms.join('", "')}" is not defined here, ${missing}.`;
}

const CAUSAL_TRIGGERS = ["cause", "caused", "causes", "causing", "because of", "due to", "led to", "result of", "impact of", "effect of", "responsible for", "why did", "why were", "why was", "why are", "why is", "why do", "why does", "why"];

/**
 * Words that change nothing about which players are counted or how. Every other word must be one the planner
 * acts on; anything left over stops the question, because skipping it could answer a different one.
 */
const FILLER = new Set(
  ("a an the our my your their its all any each every both either just new these those this that same actually really " +
    "and or versus vs to of on at as with from in by for per across between among within during than then which what who whom whose where when how " +
    "is are was were be been being do does did has have had can could should would will many much likely " +
    "customer customers member members user users people person player players gamer gamers game games company business data dataset number numbers count counts total overall rate rates " +
    "acquisition group groups cohort cohorts type types kind kinds year 2025 " +
    "me us we i you it they them show tell give compare compared see bring brings bringing brought get gets got give gives find found look looks please").split(" "),
);
/** Extra words that belong to a cause question, where the event month carries the meaning. */
const CAUSAL_FILLER = new Set("change changes changed jump jumped increase increased decrease decreased drop dropped rise rose fall fell growth grow grew spike spiked lift dip decline declined higher lower better worse up down go went going so more less fewer cause caused causes causing because due led result impact effect responsible why promotion promo offer discount sale".split(" "));

const LOWEST = ["lowest", "fewest", "least", "worst", "smallest", "weakest", "poorest", "bottom", "less", "fewer", "lower", "worse"];
const HIGHEST = ["highest", "most", "best", "largest", "biggest", "strongest", "greatest", "longest", "top", "more", "higher", "better", "longer"];
/** Superlatives need something to rank. "Lowest retention" with no cut is not a question this can answer. */
const SUPERLATIVE = [...LOWEST.slice(0, 8), ...HIGHEST.slice(0, 9)];
const EXCLUDING = ["not", "no", "without", "except", "excluding", "exclude", "other than", "besides", "minus", "outside", "never", "didn't", "don't", "doesn't", "isn't", "aren't"];

/** Common cuts this dataset does not have. */
const MISSING_CUTS = ["country", "countries", "region", "regions", "city", "cities", "state", "states", "market", "markets", "language", "languages", "age", "ages", "gender", "campaign", "campaigns", "creative", "segment", "segments", "persona", "industry", "week", "weekly", "weeks", "day", "daily", "date"];

type Problem = { why: RefusalKind; reason: string };

/** The word as the visitor typed it. */
const original = (question: string, w: string) => question.match(new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`, "i"))?.[0] ?? w;
/** Blanks every phrase the planner acts on, so what is left is what it would have skipped. */
const maskKnown = (text: string, known: string[]) => [...known].sort((a, b) => b.length - a.length).reduce((t, k) => t.replace(new RegExp(`(^|[^a-z0-9])${esc(k)}(?=[^a-z0-9]|$)`, "g"), "$1#"), ` ${text} `);
const leftWords = (rest: string, skip: (w: string) => boolean) => rest.trim().split(/\s+/).map((w) => w.replace(/^'+|'+$|'s$/g, "")).filter((w) => w && !w.includes("#") && !FILLER.has(w) && !skip(w));
const unknownWords = (text: string, known: string[]) => leftWords(maskKnown(text, known), () => false);

/** Finds the first thing in the question that would otherwise be dropped without a word. */
function unread(question: string, text: string, known: string[], causal: boolean): Problem | undefined {
  const typed = (w: string) => original(question, w);
  const missing = (w: string): Problem => ({ why: "scope", reason: `This data cannot be limited to or split by "${typed(w)}", so I won't show a wider number as if it answered you.` });
  const rest = maskKnown(text, known);
  const year = rest.match(/\b(?:19|20)\d\d\b/g)?.find((y) => y !== "2025");
  if (year) return missing(year);
  const out = EXCLUDING.find((w) => has(rest, w));
  if (out) return { why: "wording", reason: `I can't leave a group out of a result yet, so I stopped at "${typed(out)}" instead of answering for the wrong players.` };
  const left = leftWords(rest, (w) => causal && CAUSAL_FILLER.has(w));
  const cut = left.find((w) => MISSING_CUTS.includes(w));
  // A bare number belongs to the word after it ("day 60"), so name the number with it.
  if (cut && !left.some((w) => /^\d+$/.test(w))) return missing(cut);
  if (!left.length) return undefined;
  // "for Germany", "by age": the visitor asked for a cut, so say the data does not have it.
  const asked = rest.match(/\b(?:by|per|for|from|in|across|among|between)\s+([a-z0-9']+)/g)?.map((m) => m.split(/\s+/)[1]!).find((w) => left.includes(w));
  if (asked && !/^\d+$/.test(asked)) return missing(asked);
  return { why: "wording", reason: `I don't know what to do with "${left.map(typed).join(" ")}" in that question, so I stopped instead of skipping it.` };
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Periods read as filters. The data ends in December 2025. */
const PERIODS = ["last quarter", "this quarter", "last month", "this month"];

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

/** Rewrites everyday names ("the cartoon", "iPhone") to the value the data uses, in one pass so nothing is replaced twice. */
function canonical(text: string, reg: Registry): { text: string; read: string[] } {
  const map = new Map<string, string>();
  for (const d of Object.values(reg.dimensions)) {
    for (const v of d.values) map.set(v.toLowerCase(), v);
    for (const [v, names] of Object.entries(d.valueSynonyms ?? {})) for (const n of names) map.set(n, v);
  }
  const names = [...map.keys()].sort((a, b) => b.length - a.length).map(esc).join("|");
  const read: string[] = [];
  const out = text.replace(new RegExp(`(?<![a-z0-9])(?:${names})(?![a-z0-9])`, "g"), (hit) => {
    const v = map.get(hit)!;
    if (hit !== v.toLowerCase()) read.push(`Read "${hit}" as ${v}.`);
    return v.toLowerCase();
  });
  return { text: out, read };
}

const matchedAnything = (metrics: string[], text: string, reg: Registry) => metrics.length > 0 || !!matchConcept(text, reg);

export const RuleBasedPlanner: Planner = {
  name: "Rule-based planner (no LLM)",

  plan(question, reg) {
    const named = canonical(normalize(question), reg);
    const text = named.text;
    const assumptions: string[] = [...named.read];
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

    // "Players" is usually just who is being asked about. It is a count only when nothing else was asked for.
    const noun = reg.metrics.find((m) => m.definition.kind === "count" && !m.definition.where)?.id;
    if (noun && metrics.length > 1 && !/\b(sign(ed)? ?ups?|joined|how many)\b/.test(text)) metrics.splice(metrics.indexOf(noun), metrics.includes(noun) ? 1 : 0);

    // Dimensions and filters (shared by every path below).
    const dims: string[] = [];
    // A named period ("last quarter") is a filter, so its words must not also read as "group by quarter".
    const cutText = PERIODS.reduce((t, p) => t.replace(new RegExp(`\\b${p}\\b`, "g"), "#"), text);
    for (const [id, d] of Object.entries(reg.dimensions)) {
      if (d.synonyms.some((s) => has(cutText, s))) dims.push(id);
    }
    const pos = (id: string) => Math.min(...reg.dimensions[id]!.synonyms.map((s) => (has(cutText, s) ? cutText.indexOf(s) : 1e9)));
    dims.sort((a, b) => pos(a) - pos(b));
    // "Trend by quarter" means quarters; "by month and quarter" is refused below.
    let timeDims: string[] = dims.filter((d) => d === "signup_month" || d === "signup_quarter");
    if (timeDims.length > 1 && !/\b(month|months|monthly)\b/.test(cutText)) timeDims = ["signup_quarter"];
    const useDims = dims.filter((d) => (d !== "signup_month" && d !== "signup_quarter") || d === timeDims[0]);

    // Questions near this one, for when it has to stop. A bare "players" is who is asked about, not a number asked for.
    const stays = !!matchConcept(text, reg) || metrics.some((id) => !!reg.byId.get(id)!.maturity);
    const spoken = [...metrics.filter((id) => !stays || id !== noun), ...(stays && /\b(day 30|30 days?)\b/.test(text) ? ["retention_d30"] : []), ...(stays && /\b(day 90|90 days?)\b/.test(text) ? ["retention_d90"] : [])];
    const namedValue = Object.entries(reg.dimensions).find(([, d]) => d.values.some((v) => has(text, v.toLowerCase())))?.[0];
    const suggestions = nearestQuestions(
      { metrics: [...new Set(spoken)], dimension: useDims[0] ?? namedValue, extreme: LOWEST.some((w) => has(text, w)) ? "low" : HIGHEST.some((w) => has(text, w)) ? "high" : undefined },
      reg,
    );
    if (unsupported.length) return { status: "refused", reason: undefinedReason(unsupported), suggestions, why: "undefined" };

    const causalWord = CAUSAL_TRIGGERS.find((t) => has(text, t));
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
    if (has(text, "last month") || has(text, "this month")) {
      addFilter("signup_month", "2025-12");
      assumptions.push(`Data ends December 2025, so "${has(text, "last month") ? "last" : "this"} month" means December 2025.`);
    }
    if (has(text, "this quarter")) {
      addFilter("signup_quarter", "2025-Q4");
      assumptions.push('Data ends December 2025, so "this quarter" means Q4 2025.');
    }
    if (has(text, "last quarter")) {
      addFilter("signup_quarter", "2025-Q4");
      assumptions.push('Data ends December 2025, so "last quarter" means Q4 2025.');
    }
    // "January to March" is every month in between, not just the two that were named.
    const range = text.match(new RegExp(`\\b(?:(?:between|from) )?(${MONTHS.join("|")}) (to|through|and) (${MONTHS.join("|")})\\b`));
    const isRange = !!range && (range[2] !== "and" || range[0].startsWith("between"));
    const [from, until] = range ? [MONTHS.indexOf(range[1]!), MONTHS.indexOf(range[3]!)] : [-1, -1];
    MONTHS.forEach((name, i) => {
      if (has(text, name) || (isRange && i > from && i < until)) addFilter("signup_month", `2025-${String(i + 1).padStart(2, "0")}`);
    });
    if (isRange) assumptions.push(`Read "${range![0]}" as every month in that stretch.`);

    // A single value already fixes its dimension, so "by channel for Season Passes" groups by channel only.
    // Two or more values with nothing to group by ("TV Show and Social Ads") are a comparison, not one pooled number.
    for (const f of filters) {
      const at = useDims.indexOf(f.dimension);
      // "Do iPhone players stay longer?" asks for a comparison, so show iOS next to the rest instead of alone.
      if (f.values.length === 1 && useDims.length === 0 && filters.length === 1 && !causalWord && !SUPERLATIVE.some((w) => has(text, w)) && [...LOWEST, ...HIGHEST].some((w) => has(text, w))) {
        assumptions.push(`You asked how ${say(f.values[0])} compares, so I kept the others in to compare it with.`);
        useDims.push(f.dimension);
        filters.length = 0;
        break;
      }
      if (f.values.length === 1 && at >= 0) useDims.splice(at, 1);
    }
    const several = filters.find((f) => f.values.length > 1 && !(isRange && f.dimension === "signup_month"));
    if (several && useDims.length === 0) {
      useDims.push(several.dimension);
      assumptions.push(`You named ${several.values.map(say).join(" and ")}, so I compared them instead of combining them.`);
    }

    let rank: "lowest" | undefined;
    const describe = (ms: string[], pre: Interpretation): Interpretation => {
      const interp = [`Metrics: ${ms.map((id) => reg.byId.get(id)!.label).join(", ")}`, ...pre.interpretation];
      for (const f of filters) interp.push(`Filter: ${reg.dimensions[f.dimension]!.label} is ${f.values.map(say).join(" or ")}`);
      if (rank) interp.push("Leads with: the lowest, because that is what you asked for");
      interp.push(useDims.length ? `Grouped by: ${useDims.map((d) => reg.dimensions[d]!.label).join(", ")}` : "No grouping (single total)");
      return { interpretation: interp, assumptions: [...pre.assumptions, `Data covers ${reg.dataset.period.toLowerCase()}, as of ${reg.dataset.asOf}.`] };
    };

    const known = [
      ...reg.metrics.flatMap((m) => m.synonyms),
      ...Object.values(reg.dimensions).flatMap((d) => [...d.synonyms, ...d.values.map((v) => v.toLowerCase())]),
      ...reg.concepts.flatMap((c) => c.triggers),
      ...MONTHS, ...PERIODS, "q1", "q2", "q3", "q4",
      ...(isRange ? [range![0]] : []),
      ...LOWEST, ...HIGHEST,
      ...SUPERLATIVE.map((w) => `${w} first`),
    ];
    // What the visitor blames ("the spring email") names an event, not a cut. The answer never claims to know it.
    const blamed = causalWord ? text.match(/^did (.+?) (?:cause|lead to|result in|drive)\b/)?.[1] : undefined;
    const reason = causalWord ? text.match(/\b(?:because of|due to|caused by|result of|responsible for) (.+?)(?= (?:in|for|by|on) |$)/)?.[1] : undefined;
    for (const event of [blamed, reason]) if (event) known.push(event);
    if (matchedAnything(metrics, text, reg)) {
      const low = LOWEST.some((w) => has(text, w));
      const high = HIGHEST.some((w) => has(text, w));
      const extreme = SUPERLATIVE.find((w) => has(text, w));
      const share = /\b(share|percent|percentage)\b/.exec(text)?.[0];
      let problem: Problem | undefined;
      if (share && !matchConcept(text, reg) && metrics.every((id) => reg.byId.get(id)!.additive)) problem = { why: "wording", reason: `That is a count here, not a "${share}", so I stopped instead of answering with the wrong kind of number.` };
      problem ??= unread(question, text, share ? [...known, share] : known, !!causalWord);
      if (!problem && timeDims.length > 1) problem = { why: "wording", reason: "I can group by month or by quarter, but not both at once." };
      if (!problem && !causalWord && extreme && useDims.length === 0) problem = { why: "wording", reason: `You asked for the "${extreme}", but not of what: add a cut, like "by channel", so there is something to rank.` };
      if (problem) return { status: "refused", reason: problem.reason, suggestions, why: problem.why };
      if (low && !high && useDims.length) rank = "lowest";
    }

    // Causal questions get a structured four-part response, never an answer to "did X cause Y".
    if (causalWord) {
      const fallbackMetric = metrics.find((id) => reg.byId.get(id)!.additive) ?? (has(text, "sign ups") || has(text, "signups") || has(text, "players") ? "players_signed_up" : undefined);
      const askedAbout = metrics.length ? reg.byId.get(metrics[0]!)!.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase()) : matchConcept(text, reg)?.word;
      const monthFilter = filters.find((f) => f.dimension === "signup_month");
      const rest = filters.filter((f) => f.dimension !== "signup_month");
      if (!fallbackMetric || !monthFilter || monthFilter.values.length !== 1) {
        return {
          status: "causal",
          metricId: fallbackMetric ?? "players_signed_up",
          dimensions: [],
          filters: rest,
          reason: !fallbackMetric
            ? askedAbout ? `I can only follow sign-ups month by month for a "why" question, not ${askedAbout}.` : "Name the thing that changed, for example sign-ups."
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
      return { status: "clarify", clarification, draft: { dimensions: useDims, filters, ...(rank && { rank }), assumptions, question } };
    }

    if (metrics.length === 0) {
      const covers = "I can only answer questions about who signed up, who stayed and who kept paying";
      const stopped = unknownWords(text, known)[0];
      return { status: "refused", reason: stopped ? `${covers}, so I stopped at "${original(question, stopped)}".` : `${covers}.`, suggestions, why: "unmatched" };
    }
    const spec: QuerySpec = { metrics, dimensions: useDims, filters, ...(rank && { rank }) };
    return { status: "ok", spec, ...describe(metrics, { interpretation: [], assumptions }) };
  },

  resolve(draft, clarification, metricId, reg) {
    const chosen = clarification.options.find((o) => o.metricId === metricId);
    if (!chosen) return { status: "refused", reason: "That is not one of the meanings I offered.", suggestions: nearestQuestions({ metrics: clarification.options.map((o) => o.metricId), dimension: draft.dimensions[0] }, reg) };
    const spec: QuerySpec = { metrics: [metricId], dimensions: draft.dimensions, filters: draft.filters, ...(draft.rank && { rank: draft.rank }) };
    const interpretation = [`Metrics: ${chosen.label} (you chose this definition of "${clarification.word}")`];
    for (const f of draft.filters) interpretation.push(`Filter: ${reg.dimensions[f.dimension]!.label} is ${f.values.map(say).join(" or ")}`);
    if (draft.rank) interpretation.push("Leads with: the lowest, because that is what you asked for");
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
