import { describe, expect, it } from "vitest";
import { AUDIT_VERSION, auditToMarkdown, buildCausalAudit, buildResultAudit, replayAudit } from "../../src/players/audit";
import { buildBrief } from "../../src/players/brief";
import { buildExecutive, cohortComposition } from "../../src/players/executive";
import { blockedReason } from "../../src/players/frame";
import { bothMeasures, compareMeanings, withoutPasses } from "../../src/players/compare";
import { costPerKept, MOST, readCost } from "../../src/players/cost";
import { nearestCauseQuestions } from "../../src/players/nearest";
import { analyzeCausal, chanceRange, monthlyPicture, monthVerdict } from "../../src/players/causal";
import { AS_OF, DEFAULT_SEED, daysUntilAsOf, generatePlayers } from "../../src/players/data";
import { runQuery, wilson } from "../../src/players/execute";
import { RuleBasedPlanner, type PlanResult } from "../../src/players/planner";
import { say } from "../../src/players/format";
import { loadRegistry, registry } from "../../src/players/registry";
import { buildSql } from "../../src/players/sql";
import { hasFailure, validateResult, validateSpec } from "../../src/players/validate";
import type { QuerySpec, RawRegistry, Row } from "../../src/players/types";
import raw from "../../src/players/metrics.json";
import { EXAMPLES, PAYING_WITHOUT_PASSES, STILL_PAYING, STILL_PLAYING } from "../src/ui/examples";
import { decodeRoute, encodeRoute, type Route } from "../src/ui/route";

const rows = generatePlayers();
const spec = (p: Partial<QuerySpec>): QuerySpec => ({ metrics: ["players_signed_up"], dimensions: [], filters: [], ...p });
const codes = (s: QuerySpec) => validateSpec(s, registry).filter((c) => c.status === "fail").map((c) => c.code);
const clone = () => JSON.parse(JSON.stringify(raw)) as RawRegistry;
const plan = (q: string) => RuleBasedPlanner.plan(q, registry);
const ok = (p: PlanResult) => {
  if (p.status !== "ok") throw new Error(`expected ok, got ${p.status}`);
  return p;
};

/** Advice only the owner of a metric registry could follow. */
const TELLS_THEM_TO_BUILD_IT = /registry|certif|register|define it|formula|propose/i;
/** Every question offered in place of a refused one has to work when pressed. */
function expectAllRun(from: string, questions: string[]) {
  expect(questions.length, from).toBeGreaterThanOrEqual(2);
  expect(questions.length, from).toBeLessThanOrEqual(3);
  for (const q of questions) {
    const p = plan(q);
    if (p.status === "causal") expect(p.event, `${from} -> ${q}`).toBeTruthy();
    else expect(runQuery(ok(p).spec, rows, registry).executed, `${from} -> ${q}`).toBe(true);
  }
}

describe("AC-01..06 registry", () => {
  it("defines >= 10 metrics with governance and decision fields", () => {
    expect(registry.metrics.length).toBeGreaterThanOrEqual(10);
    for (const m of registry.metrics) {
      expect(m.owner).toBeTruthy();
      expect(m.description).toBeTruthy();
      expect(["certified", "draft"]).toContain(m.status);
      expect(m.dimensions.length).toBeGreaterThan(0);
      expect(m.caveats.length).toBeGreaterThan(0);
    }
    for (const id of ["players_signed_up", "retention_d30", "retention_d90", "paid_retention_d90"]) {
      const m = registry.byId.get(id)!;
      expect(m.informs, id).toBeTruthy();
      expect(m.limits?.length, id).toBeGreaterThan(0);
      expect(m.evidenceNeeded?.length, id).toBeGreaterThan(0);
    }
  });
  it("rejects duplicates, unknown dimensions, bad ratio components, bad concepts", () => {
    let r = clone();
    r.metrics.push({ ...r.metrics[0]! });
    expect(() => loadRegistry(r)).toThrow(/duplicate/);
    r = clone();
    r.metrics[0]!.dimensions.push("planet");
    expect(() => loadRegistry(r)).toThrow(/unknown dimension/);
    r = clone();
    const ret = r.metrics.find((m) => m.id === "retention_d90")!;
    if (ret.definition.kind === "ratio") ret.definition.denominator = "nope";
    expect(() => loadRegistry(r)).toThrow(/missing metric/);
    r = clone();
    r.concepts[0]!.options[0]!.metricId = "nope";
    expect(() => loadRegistry(r)).toThrow(/concept/);
    r = clone();
    r.metrics.find((m) => m.id === "eligible_d90")!.dimensions = ["channel"];
    expect(() => loadRegistry(r)).toThrow(/component/);
  });
  it("has a draft metric, blocked unless overridden, including via components (AC-03)", () => {
    expect(registry.metrics.some((m) => m.status === "draft")).toBe(true);
    expect(codes(spec({ metrics: ["activity_rate_d90_all"] }))).toContain("V007");
    expect(codes(spec({ metrics: ["active_d90_any_players"] }))).toContain("V007");
    const checks = validateSpec(spec({ metrics: ["activity_rate_d90_all"], allowDraft: true }), registry);
    expect(hasFailure(checks)).toBe(false);
    expect(checks.find((c) => c.code === "V008")?.status).toBe("warn");
  });
  it("defines the three retention metrics once, as ratios of counts of players old enough (AC-04)", () => {
    for (const [id, num, den] of [["retention_d30", "active_d30_players", "eligible_d30"], ["retention_d90", "active_d90_players", "eligible_d90"], ["paid_retention_d90", "paid_d90_players", "eligible_d90"]] as const) {
      const d = registry.byId.get(id)!.definition;
      expect(d).toMatchObject({ kind: "ratio", numerator: num, denominator: den });
      expect(registry.byId.get(num)!.definition).toMatchObject({ kind: "count" });
    }
    expect(JSON.stringify(registry.byId.get("active_d90_players")!.definition)).toContain("mature_d90");
  });
  it("blocks paid retention by plan with the governed reason (AC-05)", () => {
    const c = validateSpec(spec({ metrics: ["paid_retention_d90"], dimensions: ["plan"] }), registry).find((x) => x.code === "V004")!;
    expect(c.status).toBe("fail");
    expect(c.message).toMatch(/pay up front/);
  });
});

describe("AC-07..09 synthetic data", () => {
  it("is deterministic for a seed and differs across seeds", () => {
    expect(generatePlayers(DEFAULT_SEED)).toEqual(generatePlayers(DEFAULT_SEED));
    expect(generatePlayers(1)).not.toEqual(generatePlayers(2));
  });
  it("has enough volume and variety across 2025", () => {
    expect(rows.length).toBeGreaterThanOrEqual(8000);
    expect(new Set(rows.map((r) => r.signup_month)).size).toBe(12);
    expect(new Set(rows.map((r) => r.channel)).size).toBe(6);
    expect(new Set(rows.map((r) => r.plan)).size).toBe(2);
    expect(new Set(rows.map((r) => r.platform)).size).toBe(3);
    expect(rows.every((r) => String(r.signup_date).startsWith("2025-"))).toBe(true);
    expect(AS_OF).toBe("2025-12-31");
  });
  it("sets maturity from the as-of date and only flags outcomes for mature players", () => {
    for (const r of rows) {
      const age = daysUntilAsOf(r.signup_date as string);
      expect(r.mature_d30).toBe(age >= 30 ? 1 : 0);
      expect(r.mature_d90).toBe(age >= 90 ? 1 : 0);
      if (!r.mature_d30) expect(r.active_d30).toBe(0);
      if (!r.mature_d90) expect([r.active_d90, r.paid_d90]).toEqual([0, 0]);
      if (r.active_d90) expect(r.active_d30).toBe(1);
    }
  });
  it("is visibly thin for one channel", () => {
    expect(rows.filter((r) => r.channel === "Podcast").length).toBeLessThan(60);
  });
});

describe("AC-11..16 clarification", () => {
  const Q = "Which acquisition channels are bringing in customers who actually stick around?";
  it("returns a clarification, not a result, for an ambiguous word (AC-11)", () => {
    const p = plan(Q);
    expect(p.status).toBe("clarify");
    for (const q of ["Which channel brought in players who stayed past 90 days?", "retention by channel", "who stays?"]) expect(plan(q).status, q).toBe("clarify");
  });
  it("offers >= 3 governed definitions with plain-language descriptions and no preselected choice (AC-12/13)", () => {
    const p = plan(Q);
    if (p.status !== "clarify") throw new Error("expected clarify");
    expect(p.clarification.options.map((o) => o.metricId)).toEqual(["retention_d30", "retention_d90", "paid_retention_d90"]);
    for (const o of p.clarification.options) {
      expect(registry.byId.has(o.metricId)).toBe(true);
      expect(o.plain.length).toBeGreaterThan(20);
    }
    expect(p.clarification.chosen).toBeUndefined();
    expect(p.draft.dimensions).toEqual(["channel"]);
  });
  it("resolves to a normal plan and records the offer and the choice (AC-14)", () => {
    const p = plan(Q);
    if (p.status !== "clarify") throw new Error("expected clarify");
    const r = ok(RuleBasedPlanner.resolve(p.draft, p.clarification, "retention_d90", registry));
    expect(r.spec).toEqual({ metrics: ["retention_d90"], dimensions: ["channel"], filters: [] });
    expect(r.clarification?.chosen).toBe("retention_d90");
    expect(r.clarification?.options).toHaveLength(3);
    expect(r.assumptions.join(" ")).toMatch(/you chose/);
    expect(runQuery(r.spec, rows, registry).executed).toBe(true);
  });
  it("rejects a choice that is not an offered definition", () => {
    const p = plan(Q);
    if (p.status !== "clarify") throw new Error("expected clarify");
    expect(RuleBasedPlanner.resolve(p.draft, p.clarification, "players_signed_up", registry).status).toBe("refused");
  });
  it("skips clarification when the definition is explicit (AC-15)", () => {
    for (const [q, id] of [["Day 90 retention by channel", "retention_d90"], ["30 day retention by plan", "retention_d30"], ["paid at day 90 by channel", "paid_retention_d90"]] as const) {
      const p = ok(plan(q));
      expect(p.spec.metrics, q).toEqual([id]);
    }
  });
});

describe("AC-17..22 validation and execution", () => {
  it("blocks empty, unknown, disallowed, invalid, too-wide specs", () => {
    expect(codes(spec({ metrics: [] }))).toContain("V001");
    expect(codes(spec({ metrics: ["profit"] }))).toContain("V002");
    expect(codes(spec({ dimensions: ["planet"] }))).toContain("V003");
    expect(codes(spec({ filters: [{ dimension: "channel", values: ["Billboard"] }] }))).toContain("V005");
    expect(codes(spec({ filters: [{ dimension: "channel", values: [] }] }))).toContain("V005");
    expect(codes(spec({ dimensions: ["channel", "plan", "platform"] }))).toContain("V006");
  });
  it("passes a clean spec with coded pass entries and does not execute on failure", () => {
    const checks = validateSpec(spec({ dimensions: ["channel"] }), registry);
    expect(checks.every((c) => c.status === "pass" && /^V\d{3}$/.test(c.code) && c.message)).toBe(true);
    const out = runQuery(spec({ metrics: ["profit"] }), rows, registry);
    expect(out.executed).toBe(false);
    expect(out.result).toBeUndefined();
  });
  it("matches hand-computed counts and retention", () => {
    const total = runQuery(spec({ metrics: ["players_signed_up", "eligible_d90", "active_d90_players"] }), rows, registry).result!.rows[0]!.values;
    expect(total.players_signed_up).toBe(rows.length);
    expect(total.eligible_d90).toBe(rows.filter((r) => r.mature_d90 === 1).length);
    expect(total.active_d90_players).toBe(rows.filter((r) => r.mature_d90 === 1 && r.active_d90 === 1).length);
    const ret = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }), rows, registry).result!;
    for (const g of ret.rows) {
      const sub = rows.filter((r) => r.channel === g.dims.channel && r.mature_d90 === 1);
      expect(g.values.retention_d90).toBeCloseTo(sub.filter((r) => r.active_d90 === 1).length / sub.length, 5);
      expect(g.n).toBe(sub.length);
    }
  });
  it("computes ratios from summed components, and averaging group ratios gives a different answer (AC-21)", () => {
    const by = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }), rows, registry).result!.rows;
    const naive = by.reduce((s, g) => s + (g.values.retention_d90 as number), 0) / by.length;
    const overall = runQuery(spec({ metrics: ["retention_d90"] }), rows, registry).result!.rows[0]!.values.retention_d90 as number;
    expect(Math.abs(naive - overall)).toBeGreaterThan(0.001);
  });
  it("reconciles grouped additive totals to the independent total (AC-18)", () => {
    const out = runQuery(spec({ metrics: ["players_signed_up", "eligible_d90"], dimensions: ["channel", "plan"] }), rows, registry);
    expect(out.result!.checks.find((c) => c.code === "V101")!.status).toBe("pass");
    const fail = validateResult(spec({ dimensions: ["channel"] }), registry, { rows: [{ dims: { channel: "A" }, values: { players_signed_up: 10 }, n: 100, ranges: {}, calc: {} }, { dims: { channel: "B" }, values: { players_signed_up: 5 }, n: 100, ranges: {}, calc: {} }] }, { players_signed_up: 20 }, 200);
    expect(fail.find((c) => c.code === "V101")?.status).toBe("fail");
  });
  it("warns on small samples using players measured, not rows scanned (AC-19)", () => {
    const out = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }), rows, registry);
    expect(out.result!.checks.find((c) => c.code === "V102")!.status).toBe("warn");
    const podcast = out.result!.rows.find((r) => r.dims.channel === "Podcast")!;
    expect(podcast.n).toBe(rows.filter((r) => r.channel === "Podcast" && r.mature_d90 === 1).length);
    expect(podcast.n).toBeLessThan(rows.filter((r) => r.channel === "Podcast").length);
  });
  it("warns on empty results (AC-20)", () => {
    const out = runQuery(spec({ filters: [{ dimension: "channel", values: ["TV Show"] }] }), rows.filter((r) => r.channel !== "TV Show"), registry);
    expect(out.result!.checks.find((c) => c.code === "V103")?.status).toBe("warn");
  });
  it("returns null for a ratio with a zero denominator", () => {
    expect(runQuery(spec({ metrics: ["retention_d90"] }), [] as Row[], registry).result!.rows[0]!.values.retention_d90).toBeNull();
  });
  it("generates SQL and lineage from registry definitions only (AC-22)", () => {
    const s = spec({ metrics: ["retention_d90"], dimensions: ["channel"], filters: [{ dimension: "plan", values: ["Free"] }] });
    const sql = buildSql(s, registry);
    expect(sql).toContain("COUNT(CASE WHEN mature_d90 = 1 AND active_d90 = 1 THEN 1 END)");
    expect(sql).toContain("NULLIF(COUNT(CASE WHEN mature_d90 = 1 THEN 1 END), 0)");
    expect(sql).toContain("FROM players");
    expect(sql).toContain("WHERE plan IN ('Free')");
    expect(buildSql(spec({ filters: [{ dimension: "channel", values: ["O'Brien"] }] }), registry)).toContain("'O''Brien'");
    const l = runQuery(s, rows, registry).result!.lineage;
    expect(l.map((e) => e.metricId)).toEqual(["retention_d90", "active_d90_players", "eligible_d90"]);
    expect(l.every((e) => e.owner && e.status && e.definition)).toBe(true);
  });
});

describe("AC-23..26 cohort comparability", () => {
  it("states how many recent players are excluded and why (AC-23)", () => {
    const out = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }), rows, registry);
    const c = out.result!.checks.find((x) => x.code === "V201")!;
    const excluded = rows.filter((r) => r.mature_d90 !== 1).length;
    expect(c.status).toBe("pass");
    expect(c.message).toContain(excluded.toLocaleString("en-US"));
    expect(c.message).toContain(AS_OF);
  });
  it("returns n/a with a warning, not 0%, when no one is old enough (AC-24)", () => {
    const out = runQuery(spec({ metrics: ["retention_d90"], filters: [{ dimension: "signup_month", values: ["2025-12"] }] }), rows, registry);
    expect(out.result!.rows[0]!.values.retention_d90).toBeNull();
    expect(out.result!.checks.find((c) => c.code === "V201")!.status).toBe("warn");
  });
  it("warns when a group's plan or quarter mix differs from the overall mix, naming the gap (AC-25)", () => {
    const out = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }), rows, registry);
    const c = out.result!.checks.find((x) => x.code === "V202")!;
    expect(c.status).toBe("warn");
    expect(c.message).toMatch(/Social Ads: \d+% Free against \d+% overall/);
  });
  it("skips a covariate that the query itself groups or filters on", () => {
    const byPlan = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["plan"] }), rows, registry);
    expect(byPlan.result!.checks.find((c) => c.code === "V202")!.message).not.toMatch(/Free|Season Pass/);
    const filtered = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"], filters: [{ dimension: "plan", values: ["Free"] }, { dimension: "signup_quarter", values: ["2025-Q1"] }] }), rows, registry);
    expect(filtered.result!.checks.find((c) => c.code === "V202")!.status).toBe("pass");
  });
  it("computes a Wilson 95% range from component counts (AC-26)", () => {
    const [lo, hi] = wilson(50, 100);
    expect(lo).toBeCloseTo(0.4038, 3);
    expect(hi).toBeCloseTo(0.5962, 3);
    const g = runQuery(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }), rows, registry).result!.rows[0]!;
    const [a, b] = g.ranges.retention_d90!;
    expect(a).toBeLessThan(g.values.retention_d90 as number);
    expect(b).toBeGreaterThan(g.values.retention_d90 as number);
    expect(g.calc.retention_d90!.denominator).toBe(g.n);
  });
});

describe("AC-27..31 decision brief", () => {
  const brief = (s: QuerySpec) => {
    const out = runQuery(s, rows, registry);
    return { b: buildBrief(s, out.result!, registry), out };
  };
  it("has the four parts for every executed example (AC-27)", () => {
    for (const ex of EXAMPLES) {
      let p = plan(ex.question);
      if (p.status === "clarify") p = RuleBasedPlanner.resolve(p.draft, p.clarification, ex.choose!, registry);
      if (p.status !== "ok") continue;
      const out = runQuery(p.spec, rows, registry);
      if (!out.result) continue;
      const b = buildBrief(p.spec, out.result, registry);
      expect(b.establishes.length, ex.question).toBeGreaterThan(0);
      expect(b.doesNotEstablish.length, ex.question).toBeGreaterThan(0);
      expect(b.informs.length, ex.question).toBeGreaterThan(10);
      expect(b.evidenceNeeded.length, ex.question).toBeGreaterThan(0);
    }
  });
  it("cites numbers and sample sizes from the result, and never ranks thin groups (AC-28)", () => {
    const { b, out } = brief(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }));
    const ranked = out.result!.rows.filter((r) => r.n >= 30).sort((a, c) => (c.values.retention_d90 as number) - (a.values.retention_d90 as number));
    const top = ranked[0]!;
    expect(b.establishes[0]).toContain(top.dims.channel);
    expect(b.establishes[0]).toContain((top.values.retention_d90! * 100).toFixed(1));
    expect(b.establishes[0]).toContain(top.n.toLocaleString("en-US"));
    expect(b.establishes.join(" ")).not.toContain("Podcast");
    expect(b.doesNotEstablish.join(" ")).toMatch(/Podcast \(n=\d+\)/);
  });
  it("builds 'does not establish' from limits and fired checks (AC-29)", () => {
    const { b } = brief(spec({ metrics: ["retention_d90"], dimensions: ["channel"] }));
    const t = b.doesNotEstablish.join(" ");
    expect(t).toMatch(/joined fewer than 90 days/);
    expect(t).toMatch(/Social Ads: \d+% Free/);
    expect(t).toMatch(/association, not an experiment/);
    expect(t).toMatch(/worth what they cost to acquire/);
  });
  it("cautions that retention alone does not justify moving budget and names the evidence (AC-30)", () => {
    for (const id of ["retention_d30", "retention_d90", "paid_retention_d90"]) {
      const { b } = brief(spec({ metrics: [id], dimensions: ["channel"] }));
      expect(b.caution, id).toMatch(/does not justify (reallocating|moving) acquisition budget/);
      expect(b.caution + b.evidenceNeeded.join(" "), id).toMatch(/cost per acquired player/);
      expect(b.informs).not.toMatch(/reallocat|move budget|shift (budget|spend)/i);
    }
  });
  it("explains refused and blocked outcomes with what to do next (AC-31)", () => {
    const refused = plan("What was our customer lifetime value by channel?");
    if (refused.status !== "refused") throw new Error("expected refused");
    expect(refused.reason).toMatch(/not defined/);
    expect(refused.suggestions.length).toBeGreaterThan(0);
    const blocked = runQuery(ok(plan("Paid at day 90 by plan")).spec, rows, registry);
    expect(blocked.checks.find((c) => c.status === "fail")!.message.length).toBeGreaterThan(40);
  });
});

describe("AC-32..35 causal questions", () => {
  const Q = "Did the November promotion cause the jump in Social Ads sign-ups?";
  const causal = () => {
    const p = plan(Q);
    if (p.status !== "causal" || !p.event) throw new Error("expected causal with event");
    return analyzeCausal({ metricId: p.metricId, event: p.event, filters: p.filters }, rows, registry);
  };
  it("recognizes causal wording and extracts metric, scope and period (AC-32)", () => {
    const p = plan(Q);
    expect(p.status).toBe("causal");
    if (p.status === "causal") {
      expect(p.metricId).toBe("players_signed_up");
      expect(p.event).toBe("2025-11");
      expect(p.filters).toEqual([{ dimension: "channel", values: ["Social Ads"] }]);
    }
    for (const q of ["Did the spring email cause the jump in sign-ups in March?", "Was the drop in Friend Invite sign-ups in July due to the new landing page?"]) expect(plan(q).status, q).toBe("causal");
  });
  it("returns the four parts with computed content (AC-32/33)", () => {
    const r = causal();
    expect(r.know.length).toBeGreaterThan(0);
    expect(r.dontKnow.length).toBeGreaterThan(0);
    expect(r.wouldEstablish.join(" ")).toMatch(/holdout/);
    expect(r.canExamine.map((e) => e.title)).toEqual(["Timing and baseline", "Other channels over the same months", "Who joined: pass mix", "What happened next: day-30 retention"]);
    const nov = rows.filter((x) => x.channel === "Social Ads" && x.signup_month === "2025-11").length;
    const oct = rows.filter((x) => x.channel === "Social Ads" && x.signup_month === "2025-10").length;
    expect(r.know[0]).toContain(nov.toLocaleString("en-US"));
    expect(r.know[0]).toContain(oct.toLocaleString("en-US"));
    for (const e of r.canExamine) {
      expect(e.sql).toMatch(/^SELECT/);
      expect(runQuery(e.spec, rows, registry).executed).toBe(true);
    }
  });
  it("never states or implies the change was caused by anything (AC-34)", () => {
    const text = JSON.stringify(causal());
    expect(text).not.toMatch(/(was|were|is) caused by|proves|proved|because of the (promo|offer|campaign)|the promotion (drove|caused)/i);
    expect(causal().dontKnow[0]).toMatch(/Whether anything in particular/);
  });
  it("reads the pass-mix and retention examinations from the data", () => {
    const r = causal();
    const mix = r.canExamine.find((e) => e.title.includes("pass mix"))!.detail;
    const share = (mo: string) => rows.filter((x) => x.channel === "Social Ads" && x.signup_month === mo && x.plan === "Season Pass").length / rows.filter((x) => x.channel === "Social Ads" && x.signup_month === mo).length;
    expect(mix).toContain(`${Math.round(share("2025-10") * 100)}%`);
    expect(mix).toContain(`${Math.round(share("2025-11") * 100)}%`);
    // The short clue says the same numbers as the full write-up.
    for (const e of r.canExamine) for (const n of [e.clue.from, e.clue.to]) if (n) expect(e.title.includes("day-30") ? e.detail.replace(/(\d+\.\d)%/g, (_, x) => `${Math.round(Number(x))}%`) : e.detail, e.clue.ask).toContain(n);
    expect(r.canExamine.map((e) => e.clue.answer)).toEqual(["Yes. Chance rarely moves it this much.", "No. Just Social Ads.", "Yes. More of them paid up front.", "Less than the month before."]);
    expect(r.canExamine.find((e) => e.title.includes("day-30"))!.detail).toMatch(/cannot be measured/);
  });
  it("refuses, with guidance, when the period or the metric is missing (AC-35)", () => {
    const noMonth = plan("Did the promotion cause the jump in Social Ads sign-ups?");
    expect(noMonth.status === "causal" && noMonth.reason).toMatch(/month/);
    const noMetric = plan("Did the promo cause the jump?");
    expect(noMetric.status === "causal" && noMetric.reason).toMatch(/Name the thing/);
  });
});

describe("AC-36..39 audit record", () => {
  const rec = () => {
    const p = plan("Which acquisition channels are bringing in customers who actually stick around?");
    if (p.status !== "clarify") throw new Error("expected clarify");
    const r = ok(RuleBasedPlanner.resolve(p.draft, p.clarification, "retention_d90", registry));
    return buildResultAudit({ question: "Which acquisition channels are bringing in customers who actually stick around?", plan: r, spec: r.spec, rows: rows.length })!;
  };
  it("contains every required section (AC-37)", () => {
    const a = rec();
    expect(a.auditVersion).toBe(AUDIT_VERSION);
    expect(a.question).toMatch(/stick around/);
    expect(a.clarification?.chosen).toBe("retention_d90");
    expect(a.clarification?.options.length).toBe(3);
    expect(a.interpretation.length).toBeGreaterThan(0);
    expect(a.spec).toBeTruthy();
    expect(a.sql).toMatch(/^SELECT/);
    expect(a.lineage!.length).toBe(3);
    expect(a.calculations![0]!.calc.retention_d90).toBeTruthy();
    expect(a.checks!.some((c) => c.code === "V201")).toBe(true);
    expect(a.brief!.establishes.length).toBeGreaterThan(0);
    expect(a.limitations.join(" ")).toMatch(/synthetic/);
    expect(a.planner).toMatch(/no LLM/);
    expect(a.provenance).toMatchObject({ dataset: "Captain Biscuit players", seed: DEFAULT_SEED, rows: rows.length, asOf: AS_OF, syntheticData: true });
    expect(a.provenance.registryFingerprint).toMatch(/^[0-9a-f]{8}$/);
  });
  it("replays to the same result and detects tampering (AC-38)", () => {
    const a = rec();
    expect(replayAudit(JSON.parse(JSON.stringify(a)))).toEqual({ ok: true, problems: [] });
    const bad = JSON.parse(JSON.stringify(a));
    bad.calculations[0].values.retention_d90 = 0.99;
    const r = replayAudit(bad);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/calculated rows differ/);
    const bad2 = JSON.parse(JSON.stringify(a));
    bad2.provenance.registryFingerprint = "deadbeef";
    expect(replayAudit(bad2).ok).toBe(false);
  });
  it("exports causal responses and replays them (AC-39)", () => {
    const c = buildCausalAudit({ question: "q", metricId: "players_signed_up", event: "2025-11", filters: [{ dimension: "channel", values: ["Social Ads"] }], assumptions: [], rows: rows.length });
    expect(c.kind).toBe("causal");
    expect(replayAudit(JSON.parse(JSON.stringify(c))).ok).toBe(true);
    expect(auditToMarkdown(c)).toMatch(/## What we don't know/);
  });
  it("renders a readable Markdown version with the same numbers", () => {
    const a = rec();
    const md = auditToMarkdown(a);
    for (const h of ["## Definition chosen", "## Query", "## Calculations", "## Validation checks", "## Decision brief", "## Limitations"]) expect(md).toContain(h);
    expect(md).toContain((a.calculations![0]!.values.retention_d90! * 100).toFixed(1));
    expect(md).toContain(`/ ${a.calculations![0]!.calc.retention_d90!.denominator}`);
  });
});

describe("AC-40..45 planner and examples", () => {
  it("maps plain questions to specs using synonyms and parses filters", () => {
    const p = ok(plan("How many players signed up each month for TV Show on iOS in Q3?"));
    expect(p.spec.metrics).toEqual(["players_signed_up"]);
    expect(p.spec.dimensions).toEqual(["signup_month"]);
    expect(p.spec.filters).toContainEqual({ dimension: "channel", values: ["TV Show"] });
    expect(p.spec.filters).toContainEqual({ dimension: "platform", values: ["iOS"] });
    expect(p.spec.filters).toContainEqual({ dimension: "signup_quarter", values: ["2025-Q3"] });
  });
  it("is labeled rule-based with no LLM (AC-40)", () => expect(RuleBasedPlanner.name).toMatch(/no LLM/));
  it("refuses undefined terms with suggestions instead of guessing (AC-41)", () => {
    for (const q of ["What is customer lifetime value by channel?", "churn rate by plan", "CAC by channel", "conversion by platform", "total revenue by month", "tell me a joke"]) {
      const p = plan(q);
      expect(p.status, q).toBe("refused");
      if (p.status === "refused") expect(p.suggestions.length).toBeGreaterThan(0);
    }
  });
  it("refuses a cut, filter or year the data does not have, instead of dropping it (AC-70)", () => {
    const cases: [string, string][] = [
      ["Day 90 retention by country", "country"],
      ["Day 90 retention by region", "region"],
      ["How many players signed up in Germany?", "germany"],
      ["How many sign-ups in 2024?", "2024"],
      ["Did the March promotion cause the jump in Email sign-ups?", "email"],
      ["Which campaign brought the most sign-ups?", "campaign"],
      ["Who sticks around by age?", "age"],
    ];
    for (const [q, word] of cases) {
      const p = plan(q);
      expect(p.status, q).toBe("refused");
      if (p.status === "refused") { expect(p.why, q).toBe("scope"); expect(p.reason.toLowerCase(), q).toContain(`"${word}"`); }
    }
    for (const q of ["Day 90 retention by channel for Season Passes", "How many sign-ups in 2025?", "Day 30 retention for new players in the last quarter", "How many people joined by platform in June?".replace("joined", "signed up"), "Compare day 90 retention across channels", "Show me sign-ups per month for iOS"]) expect(plan(q).status, q).toBe("ok");
  });
  it("compares named groups instead of pooling them, and does not group by a value already fixed (AC-71)", () => {
    const two = ok(plan("Compare day 90 retention for TV Show and Social Ads"));
    expect(two.spec.dimensions).toEqual(["channel"]);
    expect(two.assumptions.join(" ")).toMatch(/compared them instead of combining/);
    expect(ok(plan("Day 90 retention by channel for Season Passes")).spec.dimensions).toEqual(["channel"]);
  });
  it("treats a why question as causal (AC-72)", () => {
    const p = plan("Why did sign-ups drop in February?");
    expect(p.status).toBe("causal");
    if (p.status === "causal") expect(p.event).toBe("2025-02");
  });
  it("sends planner output through validation and never sets the draft override (AC-42/43)", () => {
    const p = ok(plan("Day 90 activity rate including recent sign-ups by channel"));
    expect(p.spec.allowDraft).toBeFalsy();
    expect(runQuery(p.spec, rows, registry).executed).toBe(false);
    expect(JSON.stringify(p.spec)).not.toMatch(/SELECT/i);
    expect(typeof RuleBasedPlanner.plan).toBe("function");
    expect(typeof RuleBasedPlanner.resolve).toBe("function");
  });
  it("every advertised example behaves as documented (AC-44/45)", () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(8);
    expect(new Set(EXAMPLES.map((e) => e.expect))).toEqual(new Set(["clarify", "clean", "warning", "blocked", "refused", "causal"]));
    for (const ex of EXAMPLES) {
      let p = plan(ex.question);
      if (ex.expect === "refused") { expect(p.status, ex.question).toBe("refused"); continue; }
      if (ex.expect === "causal") { expect(p.status, ex.question).toBe("causal"); expect(p.status === "causal" && p.event, ex.question).toBeTruthy(); continue; }
      if (ex.expect === "clarify") {
        expect(p.status, ex.question).toBe("clarify");
        if (p.status !== "clarify") continue;
        expect(ex.choose, ex.question).toBeTruthy();
        p = RuleBasedPlanner.resolve(p.draft, p.clarification, ex.choose!, registry);
      }
      expect(p.status, ex.question).toBe("ok");
      if (p.status !== "ok") continue;
      const out = runQuery(p.spec, rows, registry);
      if (ex.expect === "blocked") expect(out.executed, ex.question).toBe(false);
      else {
        expect(out.executed, ex.question).toBe(true);
        expect(out.checks.some((c) => c.status === "warn"), ex.question).toBe(ex.expect === "warning" || ex.expect === "clarify");
      }
    }
  });
});

describe("AC-74..77 the question asked is the question answered", () => {
  const answer = (q: string, choose?: string) => {
    let p = plan(q);
    if (p.status === "clarify") p = RuleBasedPlanner.resolve(p.draft, p.clarification, choose!, registry);
    const { spec } = ok(p);
    const out = runQuery(spec, rows, registry);
    return { spec, out, x: buildExecutive(spec, out.result!, buildBrief(spec, out.result!, registry), registry, rows) };
  };
  const refusal = (q: string) => {
    const p = plan(q);
    if (p.status !== "refused") throw new Error(`"${q}" was ${p.status}, expected refused`);
    return p;
  };

  it("leads with the lowest group when asked for the lowest (AC-74)", () => {
    const { spec, out, x } = answer("Which channel has the lowest day 90 retention?");
    expect(spec.rank).toBe("lowest");
    const measured = out.result!.rows.filter((r) => r.n >= 30);
    const min = measured.reduce((a, b) => ((a.values.retention_d90 as number) < (b.values.retention_d90 as number) ? a : b));
    expect(x.headline).toBe(`${min.dims.channel} keeps far fewer players.`);
    expect(x.leader).toBe(min.dims.channel);
    expect(x.facts[0]!.label).toBe(min.dims.channel);
    expect(x.people.map((p) => [p.label, p.lead])).toEqual([[min.dims.channel, true], ["TV Show", false]]);
    expect(x.ranking[0]!.label).toBe(min.dims.channel);
    expect(out.result!.sql).toMatch(/ORDER BY 2 ASC/);
    expect(answer("Which channel has the highest day 90 retention?").x.headline).toMatch(/^TV Show keeps far more players/);
  });
  it("leads with the fewest for counts, including a tiny group, and for months (AC-74)", () => {
    const count = (col: string) => {
      const t = new Map<string, number>();
      for (const r of rows) t.set(r[col] as string, (t.get(r[col] as string) ?? 0) + 1);
      return [...t.entries()].sort((a, b) => a[1] - b[1])[0]![0];
    };
    expect(answer("Which channel has the fewest sign-ups?").x.headline).toBe(`${count("channel")} brings the fewest sign-ups.`);
    expect(answer("Which month had the fewest sign-ups?").x.headline).toBe(`${say(count("signup_month"))} brought the fewest sign-ups.`);
    expect(answer("Which channel retains worst?", "retention_d30").x.headline).toMatch(/^Social Ads keeps .*fewer players/);
  });
  it("resolves everyday names and phrasings (AC-75)", () => {
    for (const q of ["Which channel retains best?", "Which channel has the most loyal players?", "Which channels bring players who keep playing?", "Active players by channel"]) expect(plan(q).status, q).toBe("clarify");
    expect(answer("Day 90 retention for the cartoon").spec.filters).toEqual([{ dimension: "channel", values: ["TV Show"] }]);
    expect(answer("How many players signed up on iPhone?").spec.filters).toEqual([{ dimension: "platform", values: ["iOS"] }]);
    expect(answer("Compare day 90 retention for paid social and referrals").spec.dimensions).toEqual(["channel"]);
    expect(answer("How did sign-ups trend by quarter?").spec.dimensions).toEqual(["signup_quarter"]);
    expect(answer("How many players joined from January to March?").spec.filters[0]!.values).toEqual(["2025-01", "2025-02", "2025-03"]);
    expect(answer("How many players signed up last month?").spec.filters[0]!.values).toEqual(["2025-12"]);
    const longer = answer("Do iPhone players keep playing longer?", "retention_d90").spec;
    expect([longer.dimensions, longer.filters]).toEqual([["platform"], []]);
  });
  it("never drops a word it does not know, with or without a preposition (AC-76)", () => {
    for (const [q, word] of [
      ["Day 90 retention Germany", "Germany"], ["Germany day 90 retention by channel", "Germany"], ["VIP sign-ups by channel", "VIP"], ["Day 60 retention by channel", "Day 60"],
      ["Sign-ups since June", "since"], ["Second lowest day 90 retention by channel", "Second"], ["Average sign-ups per month", "Average"], ["Weekend sign-ups", "Weekend"],
      ["Top 3 channels by sign-ups", "3"], ["Which day had the most sign-ups?", "day"], ["Which channel do players leave from most?", "leave"],
    ] as const) expect(refusal(q).reason, q).toContain(`"${word}"`);
  });
  it("refuses what it cannot do, and says what would work (AC-77)", () => {
    expect(refusal("Day 90 retention excluding Social Ads").reason).toMatch(/can't leave a group out/);
    expect(refusal("Day 90 retention by channel not iOS").reason).toMatch(/can't leave a group out/);
    expect(refusal("What is the lowest day 90 retention?").reason).toMatch(/not of what: add a cut/);
    expect(refusal("What share of sign-ups are iOS?").reason).toMatch(/count here, not a "share"/);
    expect(refusal("Sign-ups by month and quarter").reason).toMatch(/not both at once/);
    expect(refusal("How many downloads by channel?").why).toBe("undefined");
    // What would work instead is offered as questions, and each one runs.
    for (const q of ["Weekend sign-ups", "Sign-ups by age"]) expectAllRun(q, refusal(q).suggestions);
  });
});

describe("AC-53..60 executive-first presentation", () => {
  const exec = (s: QuerySpec) => {
    const out = runQuery(s, rows, registry);
    const brief = buildBrief(s, out.result!, registry);
    return { x: buildExecutive(s, out.result!, brief, registry, rows), out, brief };
  };
  const hero = spec({ metrics: ["retention_d90"], dimensions: ["channel"] });

  it("leads with one finding, the two numbers that matter, and a caution status (AC-53)", () => {
    const { x, out } = exec(hero);
    const sorted = out.result!.rows.filter((r) => r.n >= 30).sort((a, b) => (b.values.retention_d90 as number) - (a.values.retention_d90 as number));
    expect(x.kind).toBe("compare");
    expect(x.headline).toBe(`${sorted[0]!.dims.channel} keeps far more players.`);
    expect(x.facts).toHaveLength(2);
    expect(x.facts[0]!.value).toBe(((sorted[0]!.values.retention_d90 as number) * 100).toFixed(1) + "%");
    expect(x.facts[1]!.label).toBe(sorted[sorted.length - 1]!.dims.channel);
    expect(x.statusLabel).toBe("Result with caution");
  });
  it("states the single most consequential limitation in one sentence, naming pass mix and missing costs (AC-54)", () => {
    const { x } = exec(hero);
    expect(x.keyCaveat).toMatch(/^TV Show is higher on day-90 retention, but differences in pass mix and missing acquisition costs mean this is not yet a budget recommendation\.$/);
    expect(x.nextDecision).toMatch(/Investigate whether the leading group's advantage holds after accounting for acquisition economics/);
  });
  it("separates measurement, comparability and decision readiness and never says high confidence (AC-55)", () => {
    const { x } = exec(hero);
    expect(x.indicators.map((i) => i.id)).toEqual(["measurement", "comparability", "readiness"]);
    expect(x.indicators.find((i) => i.id === "comparability")!.value).toBe("Not like for like");
    expect(x.indicators.find((i) => i.id === "readiness")!.value).toBe("Not yet");
    expect(x.indicators.find((i) => i.id === "measurement")!.detail).toMatch(/±\d+\.\d points/);
    expect(JSON.stringify(x)).not.toMatch(/high confidence/i);
  });
  it("makes every caution visible with a plain-language reason held separately (AC-56)", () => {
    const { x } = exec(hero);
    expect(x.context.map((c) => c.id)).toEqual(["maturity", "comparability", "sample", "causality", "readiness"]);
    expect(x.context[0]!.statement).toMatch(/^27% of players \(2,609 of 9,557\) are too new to evaluate\.$/);
    expect(x.context[1]!.statement).toBe("Social Ads has a different pass mix: 55% on Free against 76% overall.");
    expect(x.context[2]!.statement).toMatch(/^Podcast has only \d+ players measured, so it is shown but not ranked\.$/);
    expect(x.context[3]!.statement).toMatch(/do not establish/);
    for (const c of x.context) {
      expect(c.statement.length).toBeGreaterThan(20);
      expect(c.why.length).toBeGreaterThan(60);
    }
  });
  it("never ranks a thin group: it is listed after the ranked groups and marked thin (AC-57)", () => {
    const { x } = exec(hero);
    const thin = x.ranking.filter((r) => r.thin);
    expect(thin.map((r) => r.label)).toEqual(["Podcast"]);
    expect(x.ranking[x.ranking.length - 1]!.label).toBe("Podcast");
    expect(x.facts.map((f) => f.label)).not.toContain("Podcast");
    expect(x.headline).not.toMatch(/Podcast/);
  });
  it("keeps the four-part brief intact underneath (AC-58)", () => {
    const { x, brief } = exec(hero);
    expect(brief.establishes.length).toBeGreaterThan(0);
    expect(brief.doesNotEstablish.length).toBeGreaterThan(0);
    expect(brief.evidenceNeeded).toEqual(x.strengthen);
    expect(x.strengthen.join(" ")).toMatch(/cost per acquired player/i);
  });
  it("handles n/a, single totals, counts and time cuts honestly", () => {
    const na = exec(spec({ metrics: ["retention_d90"], filters: [{ dimension: "signup_month", values: ["2025-12"] }] })).x;
    expect(na.headline).toBe("Too early to tell.");
    expect(na.kind).toBe("early");
    expect(na.facts[0]!.value).toBe("n/a");
    expect(na.keyCaveat).toMatch(/no value yet/);
    expect(na.indicators.find((i) => i.id === "comparability")!.value).toBe("One group");
    const total = exec(spec({ metrics: ["retention_d90"] })).x;
    expect(total.headline).toMatch(/^Day-90 retention is \d+\.\d%\.$/);
    const counts = exec(spec({ dimensions: ["platform"] })).x;
    expect(counts.headline).toMatch(/brings the most sign-ups\.$/);
    expect(counts.indicators.find((i) => i.id === "measurement")!.value).toBe("Exact counts");
    expect(counts.indicators.find((i) => i.id === "readiness")!.value).toBe("Reporting");
    const time = exec(spec({ metrics: ["retention_d90"], dimensions: ["signup_month"] })).x;
    expect(time.ranking.map((r) => r.label)).toEqual(registry.dimensions.signup_month!.values.map(say));
    expect(time.ranking.filter((r) => r.thin).map((r) => r.label)).toEqual(["November 2025", "December 2025"]);
  });
  it("shows a comparison as people out of ten, with the exact rate beside them (AC-63)", () => {
    const { x, out } = exec(hero);
    expect(x.people).toHaveLength(2);
    const lead = out.result!.rows.find((r) => r.dims.channel === "TV Show")!;
    expect(x.people[0]!.label).toBe("TV Show");
    expect(x.people[0]!.outOfTen).toBe(Math.round((lead.values.retention_d90 as number) * 10));
    expect(x.people[0]!.percent).toBe(Math.round((lead.values.retention_d90 as number) * 100) + "%");
    expect(x.people[0]!.lead).toBe(true);
    expect(x.perTen).toMatch(/^How many of 10 still play at day 90:$/);
  });
  it("tells the story as and / but / so, and says whether the gap survives within the same plan (AC-64)", () => {
    const { x } = exec(hero);
    expect(x.story).toEqual({ and: "Free and Season Pass both show it", but: "this data doesn't show the cost", so: "find the cost before moving money" });
    const lead = rows.filter((r) => r.channel === "TV Show" && r.plan === "Season Pass" && r.mature_d90 === 1);
    const lag = rows.filter((r) => r.channel === "Social Ads" && r.plan === "Season Pass" && r.mature_d90 === 1);
    const rate = (set: typeof rows) => Math.round((set.filter((r) => r.active_d90 === 1).length / set.length) * 100);
    expect(x.keep!.proofs.find((p) => p.label === "Season Pass players")!.value).toBe(`${rate(lead)}% vs ${rate(lag)}%`);
    expect(x.keep!.lead).toMatch(/not just about who bought a pass/);
  });
  it("keeps the next steps in proportion to the evidence: economics first, never a budget test (AC-65)", () => {
    const { x } = exec(hero);
    expect(x.steps.map((s) => s.title)).toEqual(["Find out what each player cost", "Look again when they are old enough", "Then decide"]);
    expect(x.steps[0]!.detail).toMatch(/cost per acquired player and payback/);
    expect(x.steps[1]!.detail).toMatch(/^2,609 recent sign-ups \(27%\) are too new to measure/);
    expect(x.steps[2]!.detail).toMatch(/before proposing a controlled budget test/);
    expect(x.steps.map((s) => s.title + s.detail).join(" ")).not.toMatch(/test a small shift|move .* spend/i);
  });
  it("chooses the visual from the question, but every result shares one frame (AC-66, AC-69)", () => {
    const cases: [string, QuerySpec][] = [
      ["compare", hero],
      ["single", spec({ metrics: ["retention_d90"] })],
      ["count", spec({ dimensions: ["platform"] })],
      ["time", spec({ metrics: ["retention_d90"], dimensions: ["signup_month"] })],
      ["early", spec({ metrics: ["retention_d90"], filters: [{ dimension: "signup_month", values: ["2025-12"] }] })],
    ];
    for (const [kind, sp] of cases) {
      const { x } = exec(sp);
      expect(x.kind, kind).toBe(kind);
      const f = x.frame;
      for (const t of [f.and, f.but, f.so, f.left.title, f.left.lead, f.right.title, f.right.lead]) expect(t.length, `${kind}: ${t}`).toBeGreaterThan(3);
      expect(f.steps, kind).toHaveLength(3);
      for (const st of f.steps) {
        expect(st.title.length).toBeGreaterThan(3);
        expect(st.detail, kind).not.toMatch(/\{|\(\)|undefined/);
      }
      expect(JSON.stringify(f), kind).not.toMatch(/test a small shift/i);
    }
    // Only the visual differs: counts get no people and no compare-only story, yet still get the frame.
    const counts = exec(spec({ dimensions: ["platform"] })).x;
    expect(counts.people).toEqual([]);
    expect(counts.story).toBeUndefined();
    expect(counts.frame.and).toMatch(/brings \d+% of all sign-ups$/);
    expect(counts.frame.steps[0]!.title).toBe("Check retention");
  });
  it("gives causal answers the same frame, and a blocked cut its governed reason (AC-69, AC-86)", () => {
    const c = analyzeCausal({ metricId: "players_signed_up", event: "2025-11", filters: [{ dimension: "channel", values: ["Social Ads"] }] }, rows, registry);
    expect(c.frame.and).toBe("chance rarely moves it this much");
    expect(c.frame.but).toBe("the numbers don't show why");
    expect(c.frame.left.title).toBe("What we know");
    expect(c.frame.right.title).toBe("What we do not know");
    expect(c.frame.steps).toHaveLength(3);
    expect(JSON.stringify(c.frame)).not.toMatch(/caused by|proves/i);

    const blockedSpec = spec({ metrics: ["paid_retention_d90"], dimensions: ["plan"] });
    const out = runQuery(blockedSpec, rows, registry);
    expect(out.result).toBeUndefined();
    const b = blockedReason(blockedSpec, out.checks, registry);
    expect(b.headline).toMatch(/would mislead/);
    expect(b.reason).toBe(registry.byId.get("paid_retention_d90")!.blockedDimensions!.plan);
    expect(b.reason).toMatch(/^Season Pass players pay up front.+Comparing player types on who paid would mislead/);

    const draftSpec = spec({ metrics: ["activity_rate_d90_all"], dimensions: ["channel"] });
    const d = blockedReason(draftSpec, runQuery(draftSpec, rows, registry).checks, registry);
    expect(d.headline).toMatch(/still a draft/);
    expect(d.reason).toMatch(/^It understates every group that signed up recently/);
    for (const x of [b, d]) expect(x.headline + x.reason).not.toMatch(TELLS_THEM_TO_BUILD_IT);
  });
  it("keeps size, record and cause apart, for a channel as well as for everyone (AC-72)", () => {
    const at = (event: string, ch: string) => analyzeCausal({ metricId: "players_signed_up", event, filters: [{ dimension: "channel", values: [ch] }] }, rows, registry);
    const ads = at("2025-11", "Social Ads");
    expect([ads.change!.size, ads.change!.place]).toEqual(["clear", "high"]);
    const quiet = at("2025-11", "TV Show");
    expect([quiet.change!.size, quiet.change!.place]).toEqual(["ordinary", "inside"]);
    expect(quiet.canExamine.map((e) => e.detail).join(" ")).toMatch(/larger move was in the other channels/);
    expect(quiet.canExamine.map((e) => e.detail).join(" ")).toMatch(/pass mix barely moved/);
    expect(quiet.canExamine.map((e) => e.clue.answer).slice(0, 3)).toEqual(["No. A dip this small is ordinary.", "Yes, and by more.", "No. About the same mix."]);
    // The drop back after the November jump is as big as the jump, and it is a return to normal.
    expect([at("2025-12", "Social Ads").change!.size, at("2025-12", "Social Ads").change!.place]).toEqual(["clear", "back"]);
    // Three podcast sign-ups after two is nothing, however the percentage looks.
    expect(at("2025-02", "Podcast").change!.size).toBe("ordinary");
    expect(at("2025-04", "Podcast").frame.and).toBe("it's down 1 player from March");
    expect(at("2025-01", "TV Show").frame.but).toMatch(/no earlier month/);
    expect(at("2025-01", "TV Show").change).toBeUndefined();
    expect(JSON.stringify(at("2025-03", "TV Show"))).toMatch(/also old enough to measure at day 90/);
    expect(JSON.stringify(ads)).toMatch(/Day 90 cannot be measured for all November 2025/);
  });
  // Change, whether it is more than chance, where it sits against earlier months. The cause is unknown every time.
  const MONTHS_READ: [string, string, string | undefined, string | undefined, string | undefined][] = [
    ["January", "959", undefined, undefined, undefined],
    ["February", "687", "−28%", "clear", "unsure"],
    ["March", "728", "+6%", "ordinary", "unsure"],
    ["April", "681", "−6%", "ordinary", "low"],
    ["May", "700", "+3%", "ordinary", "inside"],
    ["June", "665", "−5%", "ordinary", "low"],
    ["July", "726", "+9%", "ordinary", "inside"],
    ["August", "886", "+22%", "clear", "inside"],
    ["September", "869", "−2%", "ordinary", "inside"],
    ["October", "762", "−12%", "slight", "back"],
    ["November", "1,161", "+52%", "clear", "high"],
    ["December", "733", "−37%", "clear", "back"],
  ];
  for (const [i, [name, value, change, size, place]] of MONTHS_READ.entries())
    it(`${name}: ${size ? `${size}, ${place}` : "nothing earlier to compare"} (AC-72)`, () => {
      const r = analyzeCausal({ metricId: "players_signed_up", event: `2025-${String(i + 1).padStart(2, "0")}`, filters: [] }, rows, registry);
      expect(r.summary.event.value).toBe(value);
      expect(r.summary.change).toBe(change);
      expect(r.change?.size).toBe(size);
      expect(r.change?.place).toBe(place);
      // The size is checked against the raw rows, not against the app's own arithmetic.
      if (size) {
        const n = (m: number) => rows.filter((x) => x.signup_month === `2025-${String(m).padStart(2, "0")}`).length;
        const z = Math.abs(n(i + 1) - n(i)) / Math.sqrt(n(i + 1) + n(i));
        expect(size).toBe(z > 3 ? "clear" : z > 1.96 ? "slight" : "ordinary");
        expect(r.canExamine[0]!.clue.answer).toMatch({ clear: /^Yes\./, slight: /^Probably, but only just\.$/, ordinary: /^No\./ }[size]!);
        // Ordinary months aren't sent looking for a cause, and no month is told what the cause was.
        expect(r.frame.but + r.frame.so).toMatch(size === "ordinary" ? /chance alone.+don't look for a cause/ : /the numbers don't show why/);
      }
      if (i < 3) expect(JSON.stringify(r)).not.toMatch(/highest month|lowest month|normal range|near the average/i);
      expect(JSON.stringify(r)).not.toMatch(/\breal\b/);
    });
  it("draws all 12 months by the rule the written answer uses, for everyone and for each channel (AC-101)", () => {
    for (const channel of [undefined, ...registry.dimensions.channel!.values]) {
      const filters = channel ? [{ dimension: "channel", values: [channel] }] : [];
      const picture = monthlyPicture({ metricId: "players_signed_up", filters }, rows, registry);
      expect(picture).toHaveLength(12);
      for (const p of picture) {
        const said = analyzeCausal({ metricId: "players_signed_up", event: p.month, filters }, rows, registry);
        const where = `${channel ?? "everyone"}, ${p.name}`;
        expect(p.change, where).toEqual(said.change);
        expect(p.value, where).toBe(rows.filter((r) => r.signup_month === p.month && (!channel || r.channel === channel)).length);
        if (!said.change) { expect(p.range, where).toBeUndefined(); expect(monthVerdict(p)).toBe("No earlier month to compare."); continue; }
        // Labelled means outside the bar, unlabelled means inside it, and the decision is the one the story gives.
        const [lo, hi] = p.range!;
        expect(p.side, where).toBe(p.value! > hi ? "above" : p.value! < lo ? "below" : undefined);
        expect(p.side === undefined, where).toBe(said.change.size === "ordinary");
        expect(monthVerdict(p), where).toMatch({ clear: /^Yes\. Look/, slight: /^Maybe\. It's only a hint/, ordinary: /^No\. Leave it/ }[said.change.size]);
        expect(said.frame.so, where).toMatch({ clear: /find the cause/, slight: /hint/, ordinary: /don't look for a cause/ }[said.change.size]);
      }
    }
    const everyone = monthlyPicture({ metricId: "players_signed_up", filters: [] }, rows, registry);
    expect(everyone.filter((p) => p.side).map((p) => `${p.name} ${p.change!.size} ${p.side}`)).toEqual(["February clear below", "August clear above", "October slight below", "November clear above", "December clear below"]);
  });
  it("puts the edge of the bar exactly where the rule changes its answer (AC-101)", () => {
    for (const before of [0, 1, 2, 7, 40, 175, 762, 5000]) {
      const [lo, hi] = chanceRange(before);
      const beyond = (x: number) => x !== before && Math.abs(x - before) / Math.sqrt(x + before) > 1.96;
      for (const inside of [lo, hi]) expect(beyond(inside), `${before}: ${inside}`).toBe(false);
      expect(beyond(hi + 1), `${before}: above`).toBe(true);
      if (lo > 0) expect(beyond(lo - 1), `${before}: below`).toBe(true);
    }
  });
  it("shows a month nobody joined as missing, and never breaks on an empty table (AC-101)", () => {
    const gap = monthlyPicture({ metricId: "players_signed_up", filters: [] }, rows.filter((r) => r.signup_month !== "2025-05"), registry);
    expect(gap[4]).toEqual({ month: "2025-05", name: "May", value: null });
    expect(monthVerdict(gap[4]!)).toBe("Nobody is on record.");
    expect(monthlyPicture({ metricId: "players_signed_up", filters: [] }, [], registry).every((p) => p.value === null && !p.range)).toBe(true);
  });
  it("reads December as a big fall back to the usual level (AC-72)", () => {
    const r = analyzeCausal({ metricId: "players_signed_up", event: "2025-12", filters: [] }, rows, registry);
    expect(r.change!.placeText).toBe("Back near the average before November.");
    expect(r.know.join(" ")).toContain("The average for the months before November 2025 was 766.");
  });

  it("does not name a leading month, or blame pass mix, when the ranges overlap (AC-73)", () => {
    const month = exec(spec({ metrics: ["retention_d90"], dimensions: ["signup_month"] })).x;
    expect(month.headline).toBe("Day-90 retention does not clearly differ by month joined.");
    expect(month.frame.and).toMatch(/overlap/);
    expect(month.leader).toBeUndefined();
    expect(exec(spec({ dimensions: ["signup_month"] })).x.leader).toBe("November 2025");
    expect(exec(spec({ dimensions: ["signup_month"] })).x.headline).toMatch(/brought the most sign-ups\.$/);
    const platform = exec(spec({ metrics: ["retention_d90"], dimensions: ["platform"] })).x;
    expect(JSON.stringify(platform.frame)).not.toMatch(/comes down to plan/);
    expect(platform.frame.and).toMatch(/small enough to be luck/);
    expect(platform.frame.right.lead).not.toMatch(/better buy/);
    const some = exec(spec({ dimensions: ["platform"], filters: [{ dimension: "platform", values: ["iOS", "Android"] }] })).x;
    expect(some.frame.and).toMatch(/of the sign-ups shown$/);
  });
  it("does not headline a rate from a handful of players, and never names a missing leader (AC-73)", () => {
    const pod = exec(spec({ metrics: ["retention_d90"], filters: [{ dimension: "channel", values: ["Podcast"] }] })).x;
    expect(pod.headline).toBe("Only 18 players measured: too few to rely on.");
    expect(pod.people).toEqual([]);
    for (const metric of ["retention_d30", "retention_d90", "paid_retention_d90"]) expect(JSON.stringify(exec(spec({ metrics: [metric] })).x.frame)).not.toMatch(/Is (Total|the leader)/);
  });
  it("gives every kind of refusal one plain sentence and two or three questions that run (AC-70, AC-86)", () => {
    const kinds: Record<string, string> = { "What was our customer lifetime value by channel?": "undefined", "What's the weather?": "unmatched", "Day 90 retention by country": "scope", "Day 90 retention excluding Social Ads": "wording" };
    for (const [q, why] of Object.entries(kinds)) {
      const p = plan(q);
      if (p.status !== "refused") throw new Error(`${q} was ${p.status}`);
      expect(p.why, q).toBe(why);
      expect(p.reason, q).toMatch(/^[^.]+\.$/);
      expect(p.reason, q).not.toMatch(TELLS_THEM_TO_BUILD_IT);
      expect(p.reason, q).not.toMatch(/governed|metric/);
      expectAllRun(q, p.suggestions);
    }
    const weather = plan("What's the weather?");
    expect(weather.status === "refused" && weather.reason).toContain('"weather"');
  });
  it("does not call a number trusted when most of the players it is about are too new to count (AC-81)", () => {
    const q4 = exec(spec({ metrics: ["retention_d90"], filters: [{ dimension: "signup_quarter", values: ["2025-Q4"] }] }));
    expect(q4.out.result!.checks.find((c) => c.code === "V201")!.status).toBe("warn");
    expect(q4.x.statusLabel).toBe("Result with caution");
    expect(q4.x.frame.but).toBe("2,609 of the 2,656 who joined are too new to count");
    expect(q4.x.frame.so).toMatch(/^wait/);
    // The whole year leaves out a minority, which is stated but is not a warning.
    expect(exec(spec({ metrics: ["retention_d90"] })).out.result!.checks.find((c) => c.code === "V201")!.status).toBe("pass");
  });
  it("counts the groups that are too new instead of listing dozens of them (AC-82)", () => {
    const { x } = exec(spec({ metrics: ["retention_d90"], dimensions: ["channel", "signup_month"] }));
    expect(x.frame.but).toMatch(/^\d+ of the 72 groups are too new to read$/);
  });
  it("answers a cause question it cannot take with what it can do, naming what was asked (AC-83)", () => {
    const why = (q: string) => { const p = RuleBasedPlanner.plan(q, registry); return p.status === "causal" ? p.reason : p.status; };
    expect(why("Why did retention drop in October?")).toMatch(/not .*retention/);
    expect(why("Why are sign-ups up?")).toMatch(/Name the month/);
    expectAllRun("cause", nearestCauseQuestions([]));
    expectAllRun("cause", nearestCauseQuestions([{ dimension: "channel", values: ["Social Ads"] }]));
  });
  it("says when a too-early result can first be measured (AC-67)", () => {
    const { x } = exec(spec({ metrics: ["retention_d90"], filters: [{ dimension: "signup_month", values: ["2025-12"] }] }));
    const dec = rows.filter((r) => r.signup_month === "2025-12").map((r) => String(r.signup_date)).sort();
    const add = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 90 * 86400000).toISOString().slice(0, 10);
    expect(x.early).toEqual({ first: add(dec[0]!), all: add(dec[dec.length - 1]!), days: 90, asOf: "2025-12-31", n: dec.length });
    expect(x.people).toEqual([]);
  });
  it("calls a gap within sampling noise too close to call, and a clear gap far more likely (AC-68)", () => {
    const sp = spec({ metrics: ["retention_d90"], dimensions: ["platform"] });
    const { x, out } = exec(sp);
    const ok = out.result!.rows.filter((r) => r.n >= 30).sort((a, b) => (b.values.retention_d90 as number) - (a.values.retention_d90 as number));
    const separate = ok[0]!.ranges.retention_d90![0] > ok[ok.length - 1]!.ranges.retention_d90![1];
    expect(x.kind).toBe("compare");
    if (separate) expect(x.headline).toMatch(/more players/);
    else {
      expect(x.headline).toMatch(/too close to call\.$/);
      expect(x.story!.and).not.toMatch(/holds/);
    }
    expect(exec(hero).x.headline).toMatch(/far more players/);
  });
  it("describes cohort composition from the players actually measured (AC-59)", () => {
    const tables = cohortComposition(hero, rows, registry);
    expect(tables.map((t) => t.covariate)).toEqual(["signup_quarter", "plan"]);
    const plan = tables.find((t) => t.covariate === "plan")!;
    const ps = plan.groups.find((g) => g.group === "Social Ads")!;
    const measured = rows.filter((r) => r.channel === "Social Ads" && r.mature_d90 === 1);
    expect(ps.n).toBe(measured.length);
    expect(ps.shares.Free).toBeCloseTo(measured.filter((r) => r.plan === "Free").length / measured.length, 6);
    for (const g of plan.groups) expect(Object.values(g.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
    expect(cohortComposition(spec({ metrics: ["retention_d90"], dimensions: ["plan"] }), rows, registry).map((t) => t.covariate)).toEqual(["signup_quarter"]);
    expect(cohortComposition(spec({ metrics: ["retention_d90"] }), rows, registry)).toEqual([]);
  });
  it("gives causal questions a headline summary from the data and leaves the audit replayable (AC-60)", () => {
    const r = analyzeCausal({ metricId: "players_signed_up", event: "2025-11", filters: [{ dimension: "channel", values: ["Social Ads"] }] }, rows, registry);
    const nov = rows.filter((x) => x.channel === "Social Ads" && x.signup_month === "2025-11").length;
    const oct = rows.filter((x) => x.channel === "Social Ads" && x.signup_month === "2025-10").length;
    expect(r.summary.event.value).toBe(nov.toLocaleString("en-US"));
    expect(r.summary.previous!.value).toBe(oct.toLocaleString("en-US"));
    expect(r.summary.change).toMatch(/^\+\d+%$/);
    const rec = buildResultAuditForHero();
    expect(replayAudit(JSON.parse(JSON.stringify(rec))).ok).toBe(true);
  });
});

function buildResultAuditForHero() {
  const p = RuleBasedPlanner.plan("Which acquisition channels are bringing in customers who actually stick around?", registry);
  if (p.status !== "clarify") throw new Error("expected clarify");
  const r = RuleBasedPlanner.resolve(p.draft, p.clarification, "retention_d90", registry);
  if (r.status !== "ok") throw new Error("expected ok");
  return buildResultAudit({ question: "q", plan: r, spec: r.spec, rows: generatePlayers().length })!;
}

describe("AC-85 the winner depends on the meaning", () => {
  it("compares the leader under each meaning, with every number from the engine", () => {
    const c = compareMeanings(rows, registry)!;
    expect(c.groups.map((g) => [g.label, g.playing.percent, g.paying.percent])).toEqual([["TV Show", "60%", "32%"], ["Social Ads", "34%", "50%"]]);
    expect(c.groups.map((g) => [g.playing.leads, g.paying.leads])).toEqual([[true, false], [false, true]]);
    for (const g of c.groups) {
      const set = rows.filter((r) => r.channel === g.label && r.mature_d90 === 1);
      expect(g.playing.value).toBeCloseTo(set.filter((r) => r.active_d90 === 1).length / set.length, 5);
      expect(g.paying.value).toBeCloseTo(set.filter((r) => r.paid_d90 === 1).length / set.length, 5);
      expect([g.playing.n, g.paying.n]).toEqual([set.length, set.length]);
    }
  });
  it("claims nothing when the same channel leads both ways", () => {
    expect(compareMeanings(rows.map((r) => ({ ...r, paid_d90: r.active_d90! })), registry)).toBeUndefined();
    expect(compareMeanings([], registry)).toBeUndefined();
  });
  it("asks for each meaning by name", () => {
    expect(ok(plan(STILL_PLAYING)).spec).toEqual({ metrics: ["retention_d90"], dimensions: ["channel"], filters: [] });
    expect(ok(plan(STILL_PAYING)).spec).toEqual({ metrics: ["paid_retention_d90"], dimensions: ["channel"], filters: [] });
  });
});

describe("AC-94 the reversal, explained", () => {
  it("measures every channel among free players, from the raw rows, and flags the small one", () => {
    const c = withoutPasses(rows, registry)!;
    expect(c.pair).toEqual(["TV Show", "Social Ads"]);
    expect(c.passShare).toBe("45%");
    expect(c.rows.map((r) => [r.label, r.everyone, r.n, r.free?.percent, r.free?.range])).toEqual([
      ["TV Show", "32%", 945, "18%", "16 to 21"],
      ["App Store Search", "30%", 1901, "15%", "14 to 17"],
      ["Friend Invite", "29%", 404, "14%", "11 to 18"],
      ["Movie Trailer", "26%", 1156, "12%", "10 to 14"],
      ["Social Ads", "50%", 874, "10%", "8 to 12"],
      ["Podcast", undefined, 16, undefined, undefined],
    ]);
    for (const r of c.rows) {
      const free = rows.filter((x) => x.channel === r.label && x.mature_d90 === 1 && x.plan === "Free");
      expect(r.n).toBe(free.length);
      if (r.free) expect(r.free.value).toBeCloseTo(free.filter((x) => x.paid_d90 === 1).length / free.length, 5);
    }
  });
  it("claims nothing when taking the passes out doesn't turn the result round", () => {
    expect(withoutPasses(rows.map((r) => (r.channel === "Social Ads" && r.plan === "Free" ? { ...r, paid_d90: r.mature_d90! } : r)), registry)).toBeUndefined();
    expect(withoutPasses([], registry)).toBeUndefined();
  });
  it("lets the paying rate leave passes out, but never compare the two player types or show passes alone (AC-05)", () => {
    const paid = (p: Partial<QuerySpec>) => runQuery(spec({ metrics: ["paid_retention_d90"], ...p }), rows, registry).executed;
    expect(paid({ dimensions: ["channel"], filters: [{ dimension: "plan", values: ["Free"] }] })).toBe(true);
    expect(paid({ filters: [{ dimension: "plan", values: ["Season Pass"] }] })).toBe(false);
    expect(paid({ filters: [{ dimension: "plan", values: ["Free", "Season Pass"] }] })).toBe(false);
    expect(paid({ dimensions: ["plan"], filters: [{ dimension: "plan", values: ["Free"] }] })).toBe(false);
  });
  it("rejects a registry that allows a filter it doesn't block, or a value that doesn't exist", () => {
    const bad = clone();
    bad.metrics.find((m) => m.id === "retention_d90")!.allowedFilters = { plan: ["Gold"] };
    expect(() => loadRegistry(bad)).toThrow(/does not block[\s\S]*unknown value "Gold"/);
  });
  it("never says ads win on paying without the caveat, in the answer, the evidence or the record", () => {
    const p = ok(plan(STILL_PAYING));
    const out = runQuery(p.spec, rows, registry);
    const x = buildExecutive(p.spec, out.result!, buildBrief(p.spec, out.result!, registry), registry, rows);
    expect(x.frame.and).toBe("it isn't clear among free players");
    expect(x.frame.but).toBe("Season Pass players pay up front");
    expect(x.frame.left).toMatchObject({ lead: "Among free players, the gap isn't clear.", note: "A Season Pass counts as paying whether or not they still play." });
    expect(JSON.stringify(x)).not.toMatch(/could not be checked/);
    const free = ok(plan(PAYING_WITHOUT_PASSES));
    expect(free.spec).toEqual({ metrics: ["paid_retention_d90"], dimensions: ["channel"], filters: [{ dimension: "plan", values: ["Free"] }] });
    const rec = buildResultAudit({ question: PAYING_WITHOUT_PASSES, plan: free, spec: free.spec, rows: rows.length })!;
    expect(rec.brief!.doesNotEstablish.join(" ")).toMatch(/says nothing about real players/);
    expect(rec.brief!.doesNotEstablish.join(" ")).not.toMatch(/look better here|paying and inactive/);
    expect(replayAudit(JSON.parse(JSON.stringify(rec)))).toEqual({ ok: true, problems: [] });
  });
});

describe("AC-102 playing against paying, every channel", () => {
  it("matches the raw rows on both measures, with and without prepaid passes, and flags the small channel", () => {
    for (const freeOnly of [false, true]) {
      const both = bothMeasures(rows, registry, freeOnly);
      expect(both.rows.map((r) => r.label)).toEqual(["TV Show", "App Store Search", "Friend Invite", "Movie Trailer", "Social Ads", "Podcast"]);
      for (const r of both.rows) {
        const players = rows.filter((x) => x.channel === r.label && x.mature_d90 === 1 && (!freeOnly || x.plan === "Free"));
        expect(r.n).toBe(players.length);
        if (r.label === "Podcast") { expect([r.playing, r.paying]).toEqual([undefined, undefined]); continue; }
        for (const [cell, column] of [[r.playing!, "active_d90"], [r.paying!, "paid_d90"]] as const) {
          const yes = players.filter((x) => x[column] === 1).length;
          expect(cell.value).toBeCloseTo(yes / players.length, 5);
          expect(cell.bounds[0]).toBeCloseTo(wilson(yes, players.length)[0], 5);
          expect(cell.bounds[1]).toBeCloseTo(wilson(yes, players.length)[1], 5);
        }
      }
    }
    expect(bothMeasures(rows, registry, false).rows.at(-1)!.n).toBe(18);
  });
  it("agrees with the reversal, and with the result that takes the passes out", () => {
    const [everyone, free, third] = [bothMeasures(rows, registry, false), bothMeasures(rows, registry, true), withoutPasses(rows, registry)!];
    for (const g of compareMeanings(rows, registry)!.groups) {
      const r = everyone.rows.find((x) => x.label === g.label)!;
      expect([r.playing, r.paying]).toEqual([g.playing, g.paying]);
    }
    for (const t of third.rows) {
      const [e, f] = [everyone, free].map((b) => b.rows.find((r) => r.label === t.label)!);
      expect(e!.paying?.percent).toBe(t.everyone);
      expect(f!.n).toBe(t.n);
      expect(f!.paying && { value: f!.paying.value, percent: f!.paying.percent, range: f!.paying.range }).toEqual(t.free);
    }
  });
  it("names a channel as most only when its range is clear of every other one", () => {
    expect(bothMeasures(rows, registry, false)).toMatchObject({ mostPlaying: "TV Show", mostPaying: "Social Ads" });
    const free = bothMeasures(rows, registry, true);
    expect(free.mostPlaying).toBe("TV Show");
    expect(free.mostPaying).toBeUndefined(); // TV Show 16 to 21 overlaps App Store Search 14 to 17
    expect(bothMeasures([], registry, false)).toEqual({ rows: [] });
  });
});

describe("AC-103 what a player would have to cost", () => {
  const M = "retention_d90";
  const rates = runQuery(spec({ metrics: [M], dimensions: ["channel"] }), rows, registry).result!.rows;
  const row = (a: ReturnType<typeof costPerKept>, label: string) => a.rows.find((r) => r.label === label)!;
  it("reads costs, and never guesses at one it isn't sure of", () => {
    for (const [t, v] of [["4", 4], ["$4.50", 4.5], [" 1,250.5 ", 1250.5], ["0", 0], ["0.00", 0], [".75", 0.75], ["1,000,000", MOST]] as const) expect(readCost(t), t).toEqual({ kind: "cost", value: v });
    for (const t of ["", "   "]) expect(readCost(t)).toEqual({ kind: "blank" });
    for (const t of ["4,50", "-3", "abc", "1e3", "4.555", "$", ".", "1.2.3", "Infinity", "NaN", "12,34,567", "5 6"]) expect(readCost(t), t).toMatchObject({ kind: "problem", message: "Type a number, like 4.50." });
    for (const t of ["1000000.01", "99999999999999"]) expect(readCost(t), t).toMatchObject({ kind: "problem", message: "Use $1,000,000 or less." });
  });
  it("divides the typed cost by the share kept, counted from the raw rows", () => {
    const a = costPerKept(rates, M, { "TV Show": 6, "Social Ads": 2 });
    for (const [label, cost] of [["TV Show", 6], ["Social Ads", 2]] as const) {
      const old = rows.filter((x) => x.channel === label && x.mature_d90 === 1);
      const kept = old.filter((x) => x.active_d90 === 1).length;
      expect(row(a, label).perKept).toBeCloseTo((cost * old.length) / kept, 3);
      const [lo, hi] = wilson(kept, old.length);
      expect(row(a, label).range![0]).toBeCloseTo(cost / hi, 3);
      expect(row(a, label).range![1]).toBeCloseTo(cost / lo, 3);
    }
    expect(a).toMatchObject({ typed: 2, winner: "Social Ads" });
    expect(row(a, "Movie Trailer").perKept).toBeUndefined();
  });
  it("assumes no cost: nothing typed gives no numbers, and one cost names no winner", () => {
    const none = costPerKept(rates, M, {});
    expect(none.typed).toBe(0);
    for (const r of none.rows) expect([r.cost, r.perKept, r.range, r.winsUnder]).toEqual([undefined, undefined, undefined, undefined]);
    const one = costPerKept(rates, M, { "TV Show": 5 });
    expect(one.winner).toBeUndefined();
    expect(row(one, "TV Show").winsUnder).toBeUndefined();
    expect(row(one, "Social Ads").winsUnder).toBeGreaterThan(0); // what ads would have to cost to beat it
  });
  it("flips the winner exactly where it says it does, for every channel and size of cost", () => {
    const labels = rates.filter((r) => r.n >= 30).map((r) => r.dims.channel!);
    for (const base of [0.5, 5, 80, 1000, MOST]) for (const label of labels) {
      const costs = Object.fromEntries(labels.map((l, i) => [l, base * (1 - i * 0.07)]));
      const limit = row(costPerKept(rates, M, costs), label).winsUnder!;
      expect(costPerKept(rates, M, { ...costs, [label]: limit - 0.01 }).winner, `${label} under ${limit}`).toBe(label);
      expect(costPerKept(rates, M, { ...costs, [label]: limit + 0.01 }).winner, `${label} over ${limit}`).not.toBe(label);
    }
  });
  it("handles zero, ties and the largest cost", () => {
    const free = costPerKept(rates, M, { "TV Show": 0, "Social Ads": 3 });
    expect(free.winner).toBe("TV Show");
    expect(row(free, "TV Show").perKept).toBe(0);
    expect(row(free, "Social Ads").winsUnder).toBe(0); // nothing beats free
    expect(costPerKept(rates, M, { "TV Show": 0, "Social Ads": 0 }).winner).toBeUndefined();
    const big = costPerKept(rates, M, Object.fromEntries(rates.map((r) => [r.dims.channel!, MOST])));
    expect(big.winner).toBe("TV Show");
    for (const r of big.rows.filter((x) => !x.few)) expect(Number.isFinite(r.perKept) && Number.isFinite(r.range![1])).toBe(true);
  });
  it("gives no number for the channel with 18 players, even when a cost is passed in", () => {
    const a = costPerKept(rates, M, { Podcast: 1, "TV Show": 5 });
    expect(a.rows.at(-1)).toEqual({ label: "Podcast", n: 18, few: true });
    expect(a.typed).toBe(1);
  });
});

describe("AC-98 no claim from too few players, and no false claim about the others", () => {
  const stay = (event: string, ch?: string) => analyzeCausal({ metricId: "players_signed_up", event, filters: ch ? [{ dimension: "channel", values: [ch] }] : [] }, rows, registry).canExamine.find((e) => e.title.includes("day-30"))!;
  it("does not compare who stuck around when either month has fewer than 30 players measured", () => {
    expect(stay("2025-12").detail).toMatch(/n=25\)/);
    expect(stay("2025-12").clue.answer).toBe("Too few players to tell.");
    expect(stay("2025-12").detail).toMatch(/fewer than 30 players measured, too few to compare/);
    expect(stay("2025-11").clue.answer).toBe("Less than the month before.");
    for (const ch of [undefined, ...registry.dimensions.channel!.values])
      for (let i = 2; i <= 12; i++) {
        const event = `2025-${String(i).padStart(2, "0")}`;
        if (ch === "Podcast" && i === 12) continue; // nobody is old enough, so the clue isn't shown
        const e = stay(event, ch);
        const few = [...e.detail.matchAll(/n=(\d+)/g)].some((x) => Number(x[1]) < 30);
        expect(e.clue.answer === "Too few players to tell.", `${ch} ${event}`).toBe(few);
      }
  });
  it("holds who joined and who stuck around to the same chance rule as sign-ups (AC-99)", () => {
    const seen = new Set<string>();
    for (const ch of [undefined, ...registry.dimensions.channel!.values])
      for (let i = 2; i <= 12; i++) {
        const [prev, event] = [i - 1, i].map((x) => `2025-${String(x).padStart(2, "0")}`) as [string, string];
        const found = analyzeCausal({ metricId: "players_signed_up", event, filters: ch ? [{ dimension: "channel", values: [ch] }] : [] }, rows, registry).canExamine;
        // Counted here from the raw rows, not read back from the answer.
        const month = (mo: string) => rows.filter((r) => r.signup_month === mo && (!ch || r.channel === ch));
        const mix = [prev, event].map((mo) => [month(mo).filter((r) => r.plan === "Season Pass").length, month(mo).length] as const);
        const stick = found.find((e) => e.title.includes("day-30"));
        const cases: [string, string, number, number, number, number, number][] = [["mix", found.find((e) => e.title.includes("pass mix"))!.clue.answer, mix[0]![0], mix[0]![1], mix[1]![0], mix[1]![1], 0.1]];
        if (stick) {
          const [n1, n2] = [...stick.detail.matchAll(/n=(\d+)/g)].map((x) => Number(x[1])) as [number, number];
          const [p1, p2] = [...stick.detail.matchAll(/([\d.]+)% for/g)].map((x) => Number(x[1]) / 100) as [number, number];
          cases.push(["stick", stick.clue.answer, Math.round(p1 * n1), n1, Math.round(p2 * n2), n2, 0.05]);
        }
        for (const [what, answer, a, n1, b, n2, close] of cases) {
          const p = (a + b) / (n1 + n2);
          const d = b / n2 - a / n1;
          const z = d === 0 ? 0 : Math.abs(d) / Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
          const kind = Math.min(n1, n2) < 30 ? "few" : z > 3 ? "clear" : z > 1.96 ? "slight" : Math.abs(d) < close ? "same" : "chance";
          const more = d > 0;
          const expected = {
            few: "Too few players to tell.",
            chance: "The gap could be chance.",
            same: what === "mix" ? "No. About the same mix." : "About the same as before.",
            slight: what === "mix" ? `Probably. ${more ? "More" : "Fewer"} paid up front.` : `Probably ${more ? "more" : "less"}, but only just.`,
            clear: what === "mix" ? `Yes. ${more ? "More" : "Fewer"} of them paid up front.` : `${more ? "More" : "Less"} than the month before.`,
          }[kind];
          expect(answer, `${what} ${ch} ${event}`).toBe(expected);
          seen.add(`${what} ${kind}`);
        }
      }
    // Every kind of answer turns up for both questions, so none of the wording above goes untested.
    expect(seen.size).toBe(10);
  });
  const others = (ch: string, event: string, from: Row[] = rows) => analyzeCausal({ metricId: "players_signed_up", event, filters: [{ dimension: "channel", values: [ch] }] }, from, registry).canExamine.find((e) => e.title.includes("Other channels"))!;
  it("says the other channels moved, or didn't, only as far as chance allows (AC-100)", () => {
    const seen = new Set<string>();
    for (const ch of registry.dimensions.channel!.values)
      for (let i = 2; i <= 12; i++) {
        const [prev, event] = [i - 1, i].map((x) => `2025-${String(x).padStart(2, "0")}`) as [string, string];
        const count = (mo: string, own: boolean) => rows.filter((r) => r.signup_month === mo && (r.channel === ch) === own).length;
        const [a, b, x, y] = [count(prev, true), count(event, true), count(prev, false), count(event, false)];
        const w = (m: number, n: number) => Math.abs(n - m) / Math.sqrt(m + n);
        const gap = Math.abs(Math.log(b / a) - Math.log(y / x)) / Math.sqrt(1 / a + 1 / b + 1 / x + 1 / y);
        const close = Math.abs(b / a - y / x) <= 0.1;
        const expected =
          Math.min(a, b, x, y) < 30 ? "Too few players to tell."
            : w(x, y) <= 1.96 ? (w(a, b) <= 1.96 ? "No more than chance." : gap <= 1.96 ? "Not clearly." : gap <= 3 ? `Probably just ${ch}.` : `No. Just ${ch}.`)
              : w(x, y) <= 3 ? "Probably, but only just."
                : gap <= 1.96 ? (close ? "Yes, about as much." : "Yes, they moved too.") : gap <= 3 ? "Yes, probably by more." : "Yes, and by more.";
        expect(others(ch, event).clue.answer, `${ch} ${event}`).toBe(expected);
        seen.add(expected.replace(ch, "X"));
      }
    expect(seen.size).toBe(10);
    expect(others("Social Ads", "2025-11").clue.answer).toBe("No. Just Social Ads.");
    // Podcast had two and three sign-ups, while everyone else rose 22%.
    expect(others("Podcast", "2025-08").detail).not.toMatch(/concentrated/);
  });
  it("words a smaller move, and a move the other way, in the other channels (AC-100)", () => {
    // Neither happens in this data, so the sign-ups are made to measure.
    const made = (ch: string, mo: string, n: number) => Array.from({ length: n }, () => ({ ...rows.find((r) => r.channel === ch)!, signup_month: mo }));
    const world = (ours: [number, number], rest: [number, number]) => [...made("Social Ads", "2025-05", ours[0]), ...made("Social Ads", "2025-06", ours[1]), ...made("TV Show", "2025-05", rest[0]), ...made("TV Show", "2025-06", rest[1])];
    const say = (ours: [number, number], rest: [number, number]) => others("Social Ads", "2025-06", world(ours, rest)).clue.answer;
    expect(say([200, 600], [1000, 1300])).toBe("Yes, but by less.");
    expect(say([400, 520], [1000, 1150])).toBe("Yes, they moved too.");
    expect(say([400, 560], [1000, 1150])).toBe("Yes, but probably by less.");
    expect(say([200, 600], [1300, 1000])).toBe("Yes, but the other way.");
  });
  it("says a group is the only one with enough players only when it is", () => {
    let only = 0;
    for (const m of registry.metrics)
      for (const d of m.dimensions)
        for (const filters of [[], [{ dimension: "channel", values: ["TV Show", "Podcast"] }]])
          for (const rank of [undefined, "lowest" as const]) {
            const s = spec({ metrics: [m.id], dimensions: [d], filters, allowDraft: true, ...(rank && { rank }) });
            const out = runQuery(s, rows, registry);
            if (!out.result) continue;
            const and = buildExecutive(s, out.result, buildBrief(s, out.result, registry), registry, rows).frame.and;
            const enough = out.result.rows.filter((r) => r.n >= 30).length;
            if (/only group/.test(and)) { only++; expect(enough, `${m.id} by ${d}`).toBe(1); }
          }
    expect(only).toBeGreaterThan(0);
    const draft = spec({ metrics: ["activity_rate_d90_all"], dimensions: ["channel"], allowDraft: true });
    const say = (s: QuerySpec) => { const r = runQuery(s, rows, registry).result!; return buildExecutive(s, r, buildBrief(s, r, registry), registry, rows).frame.and; };
    expect(say(draft)).toBe("TV Show is highest at 46.2%");
    expect(say({ ...draft, rank: "lowest" })).toBe("Social Ads is lowest at 22.0%");
  });
});

describe("AC-96 cautions, refusals and notes in plain words", () => {
  it("gives every caution one sentence, and a clean result none", () => {
    const reason = (s: QuerySpec) => { const out = runQuery(s, rows, registry); return buildExecutive(s, out.result!, buildBrief(s, out.result!, registry), registry, rows).statusReason; };
    const by = (metric: string, dimensions: string[], more: Partial<QuerySpec> = {}) => reason(spec({ metrics: [metric], dimensions, ...more }));
    expect(by("retention_d90", ["channel"])).toBe("A bigger share of Social Ads players paid up front.");
    expect(by("paid_retention_d90", ["channel"], { filters: [{ dimension: "plan", values: ["Free"] }] })).toBe("Podcast has too few players to rank.");
    expect(by("retention_d90", ["signup_month"])).toBe("2 groups have too few players to trust.");
    expect(by("retention_d90", [], { filters: [{ dimension: "signup_month", values: ["2025-12"] }] })).toBe("Nobody joined long enough ago.");
    expect(by("retention_d90", [], { filters: [{ dimension: "signup_quarter", values: ["2025-Q4"] }] })).toBe("Most of these players joined too recently to count.");
    expect(by("activity_rate_d90_all", ["channel"], { allowDraft: true })).toBe("Nobody has checked this number yet.");
    expect(by("players_signed_up", ["platform"])).toBe("");
    for (const metric of ["players_signed_up", "retention_d30", "retention_d90", "paid_retention_d90"])
      for (const a of ["channel", "platform", "signup_month", "signup_quarter"])
        for (const b of [undefined, "platform", "channel"]) {
          if (a === b) continue;
          const s = spec({ metrics: [metric], dimensions: b ? [a, b] : [a] });
          const warned = runQuery(s, rows, registry).checks.some((c) => c.status === "warn");
          expect(reason(s), `${metric} by ${a} ${b ?? ""}`).toMatch(warned ? /^[A-Z0-9][^.]+\.$/ : /^$/);
        }
  });
  it("names a word it doesn't know, instead of saying where it stopped", () => {
    const p = plan("Who pays?");
    expect(p.status === "refused" && p.reason).toBe('I don\'t know the word "pays" here: I can only answer questions about who signed up, who stayed and who kept paying.');
    const out = plan("Day 90 retention excluding Social Ads");
    expect(out.status === "refused" && out.reason).toBe('I can\'t leave a group out of a result yet, and "excluding" asks me to.');
  });
  it("uses no inside terms in the example notes", () => {
    for (const ex of EXAMPLES) expect(ex.note, ex.question).not.toMatch(/ambiguous|definition|reconcil|thin|mix|n\/a|registry|cut\b|draft|metric|override|undefined|governed/i);
  });
});

describe("AC-86, AC-91 refusals lead somewhere", () => {
  it("answers the portfolio's question, and says cost is missing when asked who is worth paying for", () => {
    const p = plan("Which channels bring customers who stick around?");
    expect(p.status).toBe("clarify");
    if (p.status === "clarify") expect(p.draft.dimensions).toEqual(["channel"]);
    for (const q of ["Which customers are worth paying for?", "Which customers who stick around are worth paying for?", "Which channel has the most valuable players?", "What is the ROI by channel?"]) {
      const w = plan(q);
      expect(w.status, q).toBe("refused");
      if (w.status === "refused") { expect(w.reason, q).toMatch(/doesn't record what a player costs/); expectAllRun(q, w.suggestions); }
    }
  });
  it("offers the nearest question for a top three and for two retention days, without answering for them", () => {
    const top = plan("Top 3 channels by day 90 retention");
    const two = plan("Compare day 30 and day 90 retention by channel");
    if (top.status !== "refused" || two.status !== "refused") throw new Error("expected refused");
    expect(top.suggestions[0]).toBe("Which channel has the highest day 90 retention?");
    expect(new Set(two.suggestions.slice(0, 2))).toEqual(new Set(["Who is still playing after 30 days, by channel?", "Who is still playing after 90 days, by channel?"]));
    for (const p of [top, two]) expectAllRun("nearest", p.suggestions);
  });
  it("still refuses everything the data cannot answer, and every suggestion runs", () => {
    for (const q of ["churn rate by plan", "CAC by channel", "Forecast sign-ups for next month", "Predict which player will leave", "Will player 42 stay?", "Day 90 retention by country", "Retention by gender", "Paid at day 90 by age", "Lowest sign-ups by region", "Paid at day 90 by player type in Germany", "Sign-ups by month and quarter", "What is the lowest day 90 retention?", "Average sign-ups per month", "tell me a joke", "?"]) {
      const p = plan(q);
      expect(p.status, q).toBe("refused");
      if (p.status === "refused") expectAllRun(q, p.suggestions);
    }
  });
});

describe("AC-87 one address per screen", () => {
  it("reads back exactly what it wrote", () => {
    const routes: Route[] = [
      { kind: "question", question: "Which channels bring customers who stick around?" },
      { kind: "question", question: 'Who stays & pays = 100% #1 + "é"?', meaning: "retention_d90" },
      { kind: "question", question: "Paid at day 90 by player type", without: ["plan"] },
      { kind: "manual", metrics: ["retention_d30", "retention_d90"], by: ["channel", "plan"], only: { dimension: "platform", value: "iOS" }, draft: true },
      { kind: "manual", metrics: [], by: [] },
    ];
    for (const r of routes) expect(decodeRoute(encodeRoute(r))).toEqual(r);
    expect(encodeRoute({ kind: "start" })).toBe("");
  });
  it("keeps the prepaid-pass switch in the address, and refuses any other value for it (AC-102)", () => {
    const r: Route = { kind: "question", question: STILL_PAYING, freeOnly: true };
    expect(encodeRoute(r)).toContain("passes=out");
    expect(decodeRoute(encodeRoute(r))).toEqual(r);
    for (const bad of ["#q=x&passes=in", "#q=x&passes=", "#metrics=retention_d90&passes=out"]) expect(decodeRoute(bad)).toEqual({ kind: "start" });
  });
  it("treats anything damaged or unknown as the start screen", () => {
    for (const h of ["", "#", "#main", "#q=", "#q=%E0%A4%A", "#q=a&q=b", "#q=a&nope=1", "#nope", "#q=a&draft=yes", "#q=" + "a".repeat(201), "#%%%"]) expect(decodeRoute(h), h).toEqual({ kind: "start" });
  });
});

describe("AC-88 plain words that match the method", () => {
  it("never calls a gap too big to be luck, in the page's text or the record", () => {
    for (const metrics of [["retention_d30"], ["retention_d90"], ["paid_retention_d90"]])
      for (const dimensions of [["channel"], ["platform"], ["channel", "platform"]]) {
        const s = spec({ metrics, dimensions });
        const out = runQuery(s, rows, registry);
        const brief = buildBrief(s, out.result!, registry);
        const x = buildExecutive(s, out.result!, brief, registry, rows);
        expect(JSON.stringify([x, brief])).not.toMatch(/too big to be luck|larger than sampling noise alone/);
        expect(x.definition).not.toMatch(/retention|active\)/i);
      }
  });
});
