import { buildBrief } from "./brief";
import { compareMeanings, PAYING, PLAYING, withoutPasses } from "./compare";
import { generatePlayers } from "./data";
import { runQuery } from "./execute";
import { buildExecutive, plainName } from "./executive";
import { fmt, say } from "./format";
import { blockedReason } from "./frame";
import { nearestCauseQuestions, nearestQuestions } from "./nearest";
import { RuleBasedPlanner as planner } from "./planner";
import { metricFor, registry } from "./registry";
import type { QueryResult, QuerySpec, ResultRow } from "./types";

/** A number with everything behind it, so it can be pressed. */
export interface Stat { label: string; text: string; value: number; formula: string; working?: string; /** What luck alone could do, as shares from 0 to 1. */ range?: [number, number]; sql: string }
/** One row of a picture. No `stat` means there are too few players to give a number. */
export interface StatRow { name: string; stat?: Stat }
export interface StatPanel { title: string; rows: StatRow[] }

/** The players never change, so they're made once. */
let made: ReturnType<typeof generatePlayers> | undefined;
const players = () => (made ??= generatePlayers());
const run = (spec: QuerySpec) => runQuery(spec, players(), registry);
const n = (v: number) => v.toLocaleString("en-US");

const FORMULA: Record<string, string> = {
  players_signed_up: "Players who joined in 2025",
  retention_d30: "Players still playing on day 30, out of the players who joined at least 30 days before the data stops",
  retention_d90: "Players still playing on day 90, out of the players who joined at least 90 days before the data stops",
  paid_retention_d90: "Players still paying on day 90, out of the players who joined at least 90 days before the data stops",
};
function stat(id: string, name: string, r: ResultRow, sql: string): Stat {
  const m = registry.byId.get(id)!, value = r.values[id] as number, c = r.calc[id], what = plainName(m);
  return { label: name ? `${name}, ${what.charAt(0).toLowerCase()}${what.slice(1)}` : what, text: m.format === "percent" ? `${Math.round(value * 100)}%` : fmt(value, m.format), value, formula: FORMULA[id] ?? m.description.replace(/\.$/, ""), ...(c && { working: `${n(c.numerator)} ÷ ${n(c.denominator)}` }), ...(r.ranges[id] && { range: r.ranges[id] }), sql };
}

export interface Flip {
  /** Who leads on playing, then who leads on paying. */
  pair: [string, string];
  playing: StatPanel;
  paying: StatPanel;
  /** Paying again, with the prepaid passes left out. */
  free: StatPanel;
  /** How many of the paying leader's players bought a pass. */
  passes: Stat;
}
/** Which channel's players stay, by each meaning. It stops if the winner doesn't really change, because the screen says it does. */
export function flip(): Flip {
  const both = compareMeanings(players(), registry), out = withoutPasses(players(), registry);
  if (!both || !out) throw new Error("The winner no longer changes with the meaning, so this screen has nothing to show.");
  const panel = (title: string, id: string, names: string[], freeOnly = false): StatPanel => {
    const r = run({ metrics: [id], dimensions: ["channel"], filters: freeOnly ? [{ dimension: "plan", values: ["Free"] }] : [] }).result!;
    return { title, rows: names.map((name) => ({ name, stat: stat(id, freeOnly ? `${name}, free players` : name, r.rows.find((x) => x.dims.channel === name)!, r.sql) })) };
  };
  const [a, b] = out.pair;
  const mix = run({ metrics: ["eligible_d90"], dimensions: ["channel", "plan"], filters: [{ dimension: "channel", values: [b] }] }).result!;
  const of = (plan: string) => mix.rows.find((r) => r.dims.plan === plan)!.values.eligible_d90 as number;
  const pass = of("Season Pass"), all = pass + of("Free");
  return {
    pair: [a, b], playing: panel("Still playing after 90 days", PLAYING, [a, b]), paying: panel("Still paying after 90 days", PAYING, [b, a]), free: panel("Still paying, without the passes", PAYING, [a, b], true),
    passes: { label: `${b} players who bought a Season Pass`, text: `${Math.round((pass / all) * 100)}%`, value: pass / all, formula: "Players with a Season Pass, out of the players who joined at least 90 days before the data stops", working: `${n(pass)} ÷ ${n(all)}`, sql: mix.sql },
  };
}

export type Answer =
  | { kind: "choose"; prompt: string; options: { id: string; plain: string }[] }
  | { kind: "no"; headline: string; reason: string; instead: string[] }
  | { kind: "answer"; headline: string; careful: string; panels: StatPanel[]; limits: string[]; read: string[]; sql: string };

/** Reads a typed question and answers it, asks what a word means, or says why it can't. It never guesses. */
export function answer(question: string, meaning?: string): Answer {
  let plan = planner.plan(question, registry);
  if (plan.status === "clarify") {
    if (!meaning) return { kind: "choose", prompt: plan.clarification.prompt, options: plan.clarification.options.map((o) => ({ id: o.metricId, plain: o.plain })) };
    plan = planner.resolve(plan.draft, plan.clarification, meaning, registry);
  }
  // The first of these is another "why" question, so it's left out.
  if (plan.status === "causal") return { kind: "no", headline: "This data can't show why.", reason: "It shows what changed, but nothing here says what caused it.", instead: nearestCauseQuestions(plan.filters).slice(1) };
  if (plan.status !== "ok") return { kind: "no", headline: "This data can't answer that.", reason: plan.status === "refused" ? plan.reason : "", instead: plan.status === "refused" ? plan.suggestions : [] };
  const { spec } = plan, whole = run(spec);
  if (!whole.result) {
    const cut = spec.dimensions.find((d) => registry.byId.get(spec.metrics[0]!)?.blockedDimensions?.[d]);
    return { kind: "no", ...blockedReason(spec, whole.checks, registry), instead: nearestQuestions({ metrics: ["retention_d90"], dimension: cut ?? spec.dimensions[0] }, registry) };
  }
  // A question can name two numbers. Each gets its own picture, in its own order.
  const parts = spec.metrics.map((id) => { const one = { ...spec, metrics: [id] }, r = run(one).result!; return { id, r, x: buildExecutive(one, r, buildBrief(one, r, registry), registry, players()) }; });
  const limits = [...new Set(parts.flatMap(({ id }) => metricFor(registry, id, spec.filters).limits ?? []))];
  const first = parts[0]!, only = first.r.rows[0];
  const early = first.x.kind === "early", one = !spec.dimensions.length && only ? stat(first.id, "", only, first.r.sql) : undefined;
  return {
    kind: "answer",
    headline: early ? first.x.headline : one ? `${one.label}: ${only!.n ? one.text : "nobody"}.` : first.x.headline,
    careful: early ? "None of these players joined long enough ago to measure. That isn't 0%." : first.x.statusReason,
    panels: early ? [] : parts.map(({ id, r, x }) => ({ title: x.definition, rows: rowsOf(id, r, spec, x.ranking) })),
    // Cost is always missing, so it's always said, once.
    limits: limits.some((l) => /\bcost\b/.test(l)) ? limits : [...limits, "What a player cost to bring in isn't in this data."],
    read: [...plan.interpretation, ...plan.assumptions],
    sql: whole.result.sql,
  };
}

function rowsOf(id: string, r: QueryResult, spec: QuerySpec, ranking: { label: string; thin: boolean }[]): StatRow[] {
  if (!spec.dimensions.length) return [{ name: "All of them", stat: stat(id, "", r.rows[0]!, r.sql) }];
  const at = new Map(r.rows.map((x) => [spec.dimensions.map((d) => say(x.dims[d])).join(" · "), x]));
  return ranking.map(({ label, thin }) => ({ name: label, ...(!thin && { stat: stat(id, label, at.get(label)!, r.sql) }) }));
}
