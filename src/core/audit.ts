import type { CausalResponse } from "./causal";
import { analyzeCausal } from "./causal";
import { AS_OF, DEFAULT_SEED, GENERATOR_VERSION, generatePlayers } from "./data";
import type { DecisionBrief } from "./brief";
import { buildBrief } from "./brief";
import { runQuery } from "./execute";
import { fmt, fmtRange } from "./format";
import type { Clarification, PlanResult } from "./planner";
import { registry, registryFingerprint } from "./registry";
import type { Check, Filter, LineageEntry, QuerySpec, Registry, ResultColumn, ResultRow } from "./types";

export const AUDIT_VERSION = 1;
export const PLANNER_LABEL = "Rule-based planner (no LLM)";

export interface AuditRecord {
  auditVersion: number;
  kind: "result" | "causal";
  question: string;
  planner: string;
  provenance: { dataset: string; company: string; seed: number; generator: string; rows: number; asOf: string; registryFingerprint: string; syntheticData: true };
  clarification?: Clarification;
  interpretation: string[];
  assumptions: string[];
  spec?: QuerySpec;
  sql?: string;
  lineage?: LineageEntry[];
  columns?: ResultColumn[];
  /** Rows with the arithmetic behind each ratio. */
  calculations?: ResultRow[];
  checks?: Check[];
  brief?: DecisionBrief;
  causal?: CausalInput & { response: CausalResponse };
  limitations: string[];
}

export interface CausalInput {
  metricId: string;
  event: string;
  filters: Filter[];
}

const LIMITS = [
  "All data is synthetic and generated from a fixed seed; it describes no real business.",
  "The planner is rule-based, so it understands a fixed set of phrasings; it is not an LLM.",
  "Group comparisons are associations, not experiments.",
];

function provenance(reg: Registry, rows: number): AuditRecord["provenance"] {
  return { dataset: reg.dataset.name, company: reg.dataset.company, seed: DEFAULT_SEED, generator: GENERATOR_VERSION, rows, asOf: AS_OF, registryFingerprint: registryFingerprint(reg), syntheticData: true };
}

export function buildResultAudit(input: { question: string; plan: Extract<PlanResult, { status: "ok" }>; spec: QuerySpec; rows: number }, reg: Registry = registry): AuditRecord | undefined {
  const data = generatePlayers();
  const out = runQuery(input.spec, data, reg);
  if (!out.result) return undefined;
  return {
    auditVersion: AUDIT_VERSION,
    kind: "result",
    question: input.question,
    planner: PLANNER_LABEL,
    provenance: provenance(reg, input.rows),
    clarification: input.plan.clarification,
    interpretation: input.plan.interpretation,
    assumptions: input.plan.assumptions,
    spec: input.spec,
    sql: out.result.sql,
    lineage: out.result.lineage,
    columns: out.result.columns,
    calculations: out.result.rows,
    checks: out.checks,
    brief: buildBrief(input.spec, out.result, reg),
    limitations: [...LIMITS, ...(buildBrief(input.spec, out.result, reg).doesNotEstablish)],
  };
}

export function buildCausalAudit(input: { question: string } & CausalInput & { assumptions: string[]; rows: number }, reg: Registry = registry): AuditRecord {
  const response = analyzeCausal(input, generatePlayers(), reg);
  return {
    auditVersion: AUDIT_VERSION,
    kind: "causal",
    question: input.question,
    planner: PLANNER_LABEL,
    provenance: provenance(reg, input.rows),
    interpretation: [`Metric: ${reg.byId.get(input.metricId)!.label}`, `Period of interest: ${response.eventLabel}`, `Scope: ${response.scope}`],
    assumptions: input.assumptions,
    causal: { metricId: input.metricId, event: input.event, filters: input.filters, response },
    limitations: [...LIMITS, ...response.dontKnow],
  };
}

/** Re-runs a record against regenerated data. `ok` only if the provenance matches and the numbers reproduce. */
export function replayAudit(rec: AuditRecord, reg: Registry = registry): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  if (rec.auditVersion !== AUDIT_VERSION) problems.push(`Unsupported audit version ${rec.auditVersion}.`);
  const data = generatePlayers(rec.provenance.seed);
  if (data.length !== rec.provenance.rows) problems.push(`Row count differs: record ${rec.provenance.rows}, regenerated ${data.length}.`);
  if (rec.provenance.registryFingerprint !== registryFingerprint(reg)) problems.push("The metric registry has changed since this record was made.");
  if (rec.kind === "result" && rec.spec) {
    const out = runQuery(rec.spec, data, reg);
    if (!out.result) problems.push("The query no longer executes.");
    else {
      if (out.result.sql !== rec.sql) problems.push("The generated SQL differs.");
      if (JSON.stringify(out.result.rows) !== JSON.stringify(rec.calculations)) problems.push("The calculated rows differ.");
      if (JSON.stringify(out.checks) !== JSON.stringify(rec.checks)) problems.push("The validation checks differ.");
    }
  } else if (rec.kind === "causal" && rec.causal) {
    const again = analyzeCausal(rec.causal, data, reg);
    if (JSON.stringify(again) !== JSON.stringify(rec.causal.response)) problems.push("The causal examination differs.");
  } else problems.push("The record has no analysis to replay.");
  return { ok: problems.length === 0, problems };
}

export function auditToMarkdown(rec: AuditRecord, reg: Registry = registry): string {
  const L: string[] = [];
  L.push(`# QueryForge audit record`, "", `**Question:** ${rec.question}`, "", `**Planner:** ${rec.planner}`, `**Data:** ${rec.provenance.dataset} (${rec.provenance.rows.toLocaleString("en-US")} ${reg.dataset.rowLabel}, as of ${rec.provenance.asOf}). Synthetic. Seed ${rec.provenance.seed}, generator ${rec.provenance.generator}, registry fingerprint ${rec.provenance.registryFingerprint}.`, "");
  if (rec.clarification) {
    L.push("## Definition chosen", "", `The word "${rec.clarification.word}" was ambiguous. Options offered:`, "");
    for (const o of rec.clarification.options) L.push(`- ${o.metricId === rec.clarification.chosen ? "**Chosen:** " : ""}${o.label}: ${o.plain}`);
    L.push("");
  }
  L.push("## How the question was read", "", ...rec.interpretation.map((x) => `- ${x}`), "", ...rec.assumptions.map((x) => `- Assumption: ${x}`), "");
  if (rec.kind === "result" && rec.spec) {
    L.push("## Query", "", "```json", JSON.stringify(rec.spec), "```", "", "```sql", rec.sql ?? "", "```", "");
    L.push("## Definitions used", "");
    for (const l of rec.lineage ?? []) L.push(`- ${l.label} (${l.role}, ${l.status}, owner ${l.owner}): \`${l.definition}\``);
    L.push("", "## Calculations", "");
    const metricCols = (rec.columns ?? []).filter((c) => c.kind === "metric");
    const dimCols = (rec.columns ?? []).filter((c) => c.kind === "dimension");
    for (const r of rec.calculations ?? []) {
      const name = dimCols.map((d) => r.dims[d.id]).join(" · ") || "Total";
      for (const c of metricCols) {
        const calc = r.calc[c.id];
        const rg = r.ranges[c.id];
        L.push(`- ${name}, ${c.label}: ${fmt(r.values[c.id] ?? null, c.format)}${calc ? ` = ${calc.numerator} / ${calc.denominator}` : ""}${rg ? `, 95% range ${fmtRange(rg)}` : ""}, n=${r.n}`);
      }
    }
    L.push("", "## Validation checks", "", ...(rec.checks ?? []).map((c) => `- ${c.status.toUpperCase()} ${c.code} ${c.title}: ${c.message}`), "");
    if (rec.brief) L.push(...briefMarkdown(rec.brief));
  }
  if (rec.kind === "causal" && rec.causal) {
    const r = rec.causal.response;
    L.push("## What we know", "", ...r.know.map((x) => `- ${x}`), "", "## What we don't know", "", ...r.dontKnow.map((x) => `- ${x}`), "", "## What would establish causality", "", ...r.wouldEstablish.map((x) => `- ${x}`), "", "## What we can examine now", "");
    for (const e of r.canExamine) L.push(`- **${e.title}.** ${e.detail}`, "  ```sql", ...e.sql.split("\n").map((s) => "  " + s), "  ```");
    L.push("");
  }
  L.push("## Limitations", "", ...rec.limitations.map((x) => `- ${x}`), "");
  return L.join("\n");
}

function briefMarkdown(b: DecisionBrief): string[] {
  return [
    "## Decision brief", "",
    "### What the data establishes", ...b.establishes.map((x) => `- ${x}`), "",
    "### What it does not establish", ...b.doesNotEstablish.map((x) => `- ${x}`), "",
    "### Decision it can inform", b.informs, "",
    ...(b.caution ? ["### Caution", b.caution, ""] : []),
    "### Evidence that would improve the decision", ...b.evidenceNeeded.map((x) => `- ${x}`), "",
  ];
}
