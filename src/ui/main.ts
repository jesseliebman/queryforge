import "./styles.css";
import { AuditRecord, auditToMarkdown, buildCausalAudit, buildResultAudit } from "../core/audit";
import type { DecisionBrief } from "../core/brief";
import { buildBrief } from "../core/brief";
import { analyzeCausal, type CausalResponse } from "../core/causal";
import { buildExecutive, cohortComposition, type ContextItem, type ExecutiveSummary, type Frame } from "../core/executive";
import { blockedFrame, refusedFrame } from "../core/frame";
import { generatePlayers } from "../core/data";
import { runQuery } from "../core/execute";
import { fmt, fmtRange } from "../core/format";
import { RuleBasedPlanner, type Clarification, type Draft, type Planner, type PlanResult, type RefusalKind } from "../core/planner";
import { registry } from "../core/registry";
import { metricSql } from "../core/sql";
import { MIN_SAMPLE } from "../core/validate";
import type { Check, ExecutionOutcome, QueryResult, QuerySpec } from "../core/types";
import { EXAMPLES } from "./examples";
import { createIntro } from "./intro";

const rows = generatePlayers();
const planner: Planner = RuleBasedPlanner;

/* ---------- tiny DOM helper: text is always set via textContent, never innerHTML ---------- */
type Child = Node | string | null | undefined | false;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean | ((e: Event) => void)> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === "function") node.addEventListener(k.replace(/^on/, ""), v);
    else if (typeof v === "boolean") (node as unknown as Record<string, unknown>)[k] = v;
    else node.setAttribute(k, v);
  }
  for (const kid of kids) if (kid !== null && kid !== undefined && kid !== false) node.append(kid);
  return node;
}

const ICON: Record<Check["status"], string> = { pass: "✓", warn: "!", fail: "✕" };
const STATUS_WORD: Record<Check["status"], string> = { pass: "Passed", warn: "Warning", fail: "Failed" };

/* ---------- state ---------- */
const state: {
  question: string;
  plan?: PlanResult;
  spec?: QuerySpec;
  outcome?: ExecutionOutcome;
  brief?: DecisionBrief;
  causal?: CausalResponse;
  /** "exec" is the executive-first layout; "classic" keeps the earlier all-in-one layout for comparison. */
  view: "exec" | "classic";
  /** Set while the visitor is choosing a definition. */
  pending?: { draft: Draft; clarification: Clarification };
  /** Whether "See the evidence" and the evidence section are open, kept across re-renders and the reading-view toggle. */
  digOpen: boolean;
  evidenceOpen: boolean;
} = { digOpen: false, evidenceOpen: false, question: "", view: new URLSearchParams(location.search).get("view") === "classic" ? "classic" : "exec" };

const resultsHost = el("section", { "aria-label": "Results", tabindex: "-1" });
const statusEl = el("div", { class: "sr", role: "status", "aria-live": "polite" });
let input: HTMLInputElement;

function execute(spec: QuerySpec) {
  state.spec = spec;
  state.outcome = runQuery(spec, rows, registry);
  state.brief = state.outcome.result ? buildBrief(spec, state.outcome.result, registry) : undefined;
  renderResults();
}

function reset() {
  state.digOpen = false;
  state.evidenceOpen = false;
  state.spec = undefined;
  state.outcome = undefined;
  state.brief = undefined;
  state.causal = undefined;
  state.pending = undefined;
}

/** Results render above the long tail of examples and the manual builder, so bring them into view when they would be off screen. */
function reveal() {
  if (typeof resultsHost.scrollIntoView !== "function") return;
  const top = resultsHost.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight * 0.6) resultsHost.scrollIntoView({ block: "start" });
}

function ask(question: string) {
  askInner(question);
  reveal();
}

function askInner(question: string) {
  state.question = question;
  input.value = question;
  reset();
  const plan = planner.plan(question, registry);
  state.plan = plan;
  if (plan.status === "ok") execute(plan.spec);
  else if (plan.status === "clarify") {
    state.pending = { draft: plan.draft, clarification: plan.clarification };
    renderResults();
  } else if (plan.status === "causal" && plan.event) {
    state.causal = analyzeCausal({ metricId: plan.metricId, event: plan.event, filters: plan.filters }, rows, registry);
    renderResults();
  } else renderResults();
}

function choose(metricId: string) {
  if (!state.pending) return;
  const plan = planner.resolve(state.pending.draft, state.pending.clarification, metricId, registry);
  state.pending = undefined;
  state.plan = plan;
  if (plan.status === "ok") execute(plan.spec);
  else renderResults();
  resultsHost.focus();
}

/* ---------- audit export ---------- */
function download(name: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = el("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function currentAudit(): AuditRecord | undefined {
  const plan = state.plan;
  if (plan?.status === "ok" && state.spec) return buildResultAudit({ question: state.question, plan, spec: state.spec, rows: rows.length });
  if (plan?.status === "causal" && plan.event) return buildCausalAudit({ question: state.question, metricId: plan.metricId, event: plan.event, filters: plan.filters, assumptions: plan.assumptions, rows: rows.length });
  return undefined;
}

function auditCard(): HTMLElement {
  const save = (kind: "json" | "md") => () => {
    const rec = currentAudit();
    if (!rec) return;
    if (kind === "json") download("queryforge-audit.json", "application/json", JSON.stringify(rec, null, 2));
    else download("queryforge-audit.md", "text/markdown", auditToMarkdown(rec));
    statusEl.textContent = `Audit record downloaded as ${kind === "json" ? "JSON" : "Markdown"}.`;
  };
  return el(
    "div",
    { class: "card", id: "audit" },
    el("h2", {}, "Audit record"),
    el("p", { class: "hint" }, "Everything needed to check this answer: the question, the definition you chose, the query and SQL, the calculations, the checks, the decision brief, the limits, and the data provenance. Replaying it on the same synthetic data reproduces the numbers."),
    el("div", { class: "actions" }, el("button", { class: "btn secondary", type: "button", id: "dl-json", onclick: save("json") }, "Download audit record (JSON)"), el("button", { class: "btn secondary", type: "button", id: "dl-md", onclick: save("md") }, "Download readable version (Markdown)")),
  );
}

/* ---------- rendering pieces ---------- */
/** Wide tables scroll sideways on a phone. Focusable and named, so the keyboard can scroll them in every browser. */
const scroller = (label: string) => ({ class: "table-wrap", tabindex: "0", role: "region", "aria-label": label });

function renderChecks(checks: Check[]): HTMLElement {
  return el(
    "ul",
    { class: "checks" },
    ...checks.map((c) =>
      el(
        "li",
        { class: `check ${c.status}` },
        el("span", { class: "icon", "aria-hidden": "true" }, ICON[c.status]),
        el("div", {}, el("strong", {}, `${STATUS_WORD[c.status]}: ${c.title}`), el("span", { class: "code" }, ` ${c.code}`), el("div", {}, c.message)),
      ),
    ),
  );
}

function renderTable(r: QueryResult): HTMLElement {
  const head = el("tr", {}, ...r.columns.map((c) => el("th", { scope: "col", class: c.kind === "metric" ? "num" : "" }, c.label)), el("th", { scope: "col", class: "num" }, `${registry.dataset.rowLabel[0]!.toUpperCase()}${registry.dataset.rowLabel.slice(1)} measured`));
  const body = r.rows.map((row) =>
    el(
      "tr",
      {},
      ...r.columns.map((c) => {
        if (c.kind === "dimension") return el("td", {}, row.dims[c.id] ?? "");
        const range = row.ranges[c.id];
        return el("td", { class: "num" }, fmt(row.values[c.id] ?? null, c.format), range && el("span", { class: "range" }, `95%: ${fmtRange(range)}`));
      }),
      el("td", { class: "num" }, row.n.toLocaleString("en-US"), row.n < MIN_SAMPLE && el("span", { class: "thin" }, "thin")),
    ),
  );
  return el("div", scroller("Query result"), el("table", {}, el("caption", { class: "sr" }, "Query result"), el("thead", {}, head), el("tbody", {}, ...body)));
}

function renderBars(r: QueryResult): HTMLElement | null {
  const metric = r.columns.find((c) => c.kind === "metric");
  const dimCols = r.columns.filter((c) => c.kind === "dimension");
  if (!metric || dimCols.length === 0 || r.rows.length > 24) return null;
  const vals = r.rows.map((x) => x.values[metric.id] ?? 0);
  const max = Math.max(...vals, 0) || 1;
  return el(
    "div",
    { class: "bars", "aria-hidden": "true" },
    ...r.rows.map((row, i) =>
      el(
        "div",
        { class: "bar-row" },
        el("span", {}, dimCols.map((d) => row.dims[d.id]).join(" · ")),
        el("div", { class: "bar-track" }, el("div", { class: "bar", style: `width:${Math.max(0, ((vals[i] as number) / max) * 100).toFixed(1)}%` })),
        el("span", { class: "bar-val" }, fmt(row.values[metric.id] ?? null, metric.format)),
      ),
    ),
  );
}

function renderLineage(r: QueryResult): HTMLElement {
  return el(
    "div",
    scroller("Definitions behind the result"),
    el(
      "table",
      { class: "lineage" },
      el("thead", {}, el("tr", {}, ...["Metric", "Role", "Status", "Owner", "Definition"].map((h) => el("th", { scope: "col" }, h)))),
      el("tbody", {}, ...r.lineage.map((l) => el("tr", {}, el("td", {}, l.label), el("td", {}, l.role), el("td", {}, el("span", { class: `badge ${l.status}` }, l.status)), el("td", {}, l.owner), el("td", {}, el("code", {}, l.definition))))),
    ),
  );
}

const list = (items: string[]) => el("ul", { class: "plain" }, ...items.map((i) => el("li", {}, i)));

function renderBrief(b: DecisionBrief): HTMLElement {
  return el(
    "div",
    { class: "card brief", id: "brief" },
    el("h2", {}, "Decision brief"),
    el("h3", {}, "What the data establishes"),
    list(b.establishes),
    el("h3", {}, "What it does not establish"),
    list(b.doesNotEstablish),
    el("h3", {}, "Decision it can inform"),
    el("p", {}, b.informs),
    b.caution && el("div", { class: "banner warn caution" }, el("span", { "aria-hidden": "true" }, "!"), el("span", { class: "grow" }, b.caution)),
    el("h3", {}, "Evidence that would improve the decision"),
    list(b.evidenceNeeded),
  );
}

function renderCausal(c: CausalResponse): HTMLElement {
  return el(
    "div",
    {},
    el(
      "div",
      { class: "card brief", id: "causal" },
      el("div", { class: "banner info" }, el("span", { "aria-hidden": "true" }, "?"), el("span", { class: "grow" }, "This is a causal question. The data can describe what changed. It cannot, by itself, say why.")),
      el("h2", {}, "What we know"),
      list(c.know),
      el("h2", {}, "What we don't know"),
      list(c.dontKnow),
      el("h2", {}, "What would establish causality"),
      list(c.wouldEstablish),
      el("h2", {}, "What we can examine now"),
      el(
        "ul",
        { class: "plain" },
        ...c.canExamine.map((e) =>
          el("li", {}, el("strong", {}, e.title + ". "), e.detail, el("details", { class: "mini" }, el("summary", {}, "Query behind this"), el("pre", { class: "sql", tabindex: "0" }, e.sql))),
        ),
      ),
    ),
    auditCard(),
  );
}


/* ---------- executive-first layout ---------- */
const LEVEL_WORD: Record<string, string> = { good: "OK", caution: "Caution", open: "Open" };

function setView(v: "exec" | "classic") {
  // The full-detail layout shows everything at once, so coming back to the executive view keeps everything open.
  if (v === "exec" && state.view === "classic") { state.digOpen = true; state.evidenceOpen = true; }
  state.view = v;
  renderResults();
  (document.getElementById(v === "exec" ? "view-exec" : "view-classic") as HTMLElement | null)?.focus();
}

function viewBar(): HTMLElement {
  const btn = (id: string, v: "exec" | "classic", text: string) => el("button", { type: "button", id, class: "seg", "aria-pressed": String(state.view === v), onclick: () => setView(v) }, text);
  return el("div", { class: "viewbar", role: "group", "aria-label": "Choose how to read this result" }, el("span", { class: "viewlabel" }, "Reading view"), btn("view-exec", "exec", "Executive"), btn("view-classic", "classic", "Full detail (previous layout)"));
}

function rankChart(x: ExecutiveSummary): HTMLElement | null {
  if (!x.ranking.length) return null;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / x.scaleMax) * 100)).toFixed(2)}%`;
  const items = x.ranking.map((r) => {
    const track = el("div", { class: "rk-track", "aria-hidden": "true" });
    if (r.value !== null) track.append(el("div", { class: `rk-bar${r.thin ? " thin" : r.label === x.leader ? " lead" : ""}`, style: `width:${pct(r.value)}` }));
    if (r.range && !r.thin) track.append(el("div", { class: "rk-range", style: `left:${pct(r.range[0])};width:${(((r.range[1] - r.range[0]) / x.scaleMax) * 100).toFixed(2)}%` }));
    const text = r.value === null ? "n/a" : r.text;
    return el("li", { class: `rk-row${r.thin ? " thin" : ""}` }, el("span", { class: "rk-label" }, r.label), track, el("span", { class: "rk-val" }, text, r.thin && el("span", { class: "rk-note" }, `n=${r.n}, not ranked`)));
  });
  const axis = x.isPercent ? `0% to ${Math.round(x.scaleMax * 100)}%` : `0 to ${Math.round(x.scaleMax).toLocaleString("en-US")}`;
  return el("div", { class: "rank" }, el("ol", { class: "rk" }, ...items), el("p", { class: "rk-axis" }, `Scale ${axis}. Lines show the 95% range where one applies.`));
}

/** A disclosure whose open state survives re-rendering. */
/** The three questions a first-time visitor is walked through, in order. */
const PATH = [EXAMPLES[0]!, EXAMPLES[4]!, EXAMPLES[8]!];
const PORTFOLIO = "https://jesseliebman.github.io/jesse-liebman-portfolio/";

function remembered(kind: "dig" | "evidence", props: Record<string, string>, ...kids: Child[]): HTMLDetailsElement {
  const d = el("details", { ...props, open: kind === "dig" ? state.digOpen : state.evidenceOpen }, ...kids);
  d.addEventListener("toggle", () => { if (kind === "dig") state.digOpen = d.open; else state.evidenceOpen = d.open; });
  return d;
}

/* ---------- question-specific presentations ---------- */
const SVG_NS = "http://www.w3.org/2000/svg";
function personIcon(on: boolean): SVGElement {
  const s = document.createElementNS(SVG_NS, "svg");
  s.setAttribute("viewBox", "0 0 34 44");
  s.setAttribute("class", on ? "on" : "off");
  s.setAttribute("aria-hidden", "true");
  const head = document.createElementNS(SVG_NS, "circle");
  head.setAttribute("cx", "17"); head.setAttribute("cy", "10"); head.setAttribute("r", "8");
  const body = document.createElementNS(SVG_NS, "path");
  body.setAttribute("d", "M3 44c0-13 5-22 14-22s14 9 14 22z");
  s.append(head, body);
  return s;
}
const longDate = (iso: string) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function statusPill(x: ExecutiveSummary): HTMLElement {
  return el("span", { class: `pill-status ${x.statusLevel}` }, el("span", { "aria-hidden": "true" }, x.statusLevel === "warn" ? "!" : "✓"), x.statusLabel);
}

function peopleRows(x: ExecutiveSummary): HTMLElement {
  return el(
    "div",
    { class: "pp" },
    ...x.people.map((p) =>
      el(
        "div",
        { class: `pp-row ${p.lead ? "lead" : "lag"}` },
        el("div", { class: "pp-who" }, p.label, el("small", {}, p.sub)),
        el(
          "div",
          { class: "pp-people", role: "img", "aria-label": `${p.label}: about ${p.outOfTen} in 10 (${p.percent})` },
          ...Array.from({ length: 10 }, (_, i) => personIcon(i < p.outOfTen)),
          el("span", { class: "pp-big" }, p.percent, p.range ? el("small", {}, ` ${p.range}`) : null),
        ),
      ),
    ),
  );
}

function earlyVisual(x: ExecutiveSummary): HTMLElement {
  const e = x.early;
  if (!e) return el("p", { class: "pp-sub" }, "No one matched is old enough to measure yet. This is not 0%.");
  return el(
    "div",
    { class: "early" },
    el("div", { class: "early-n" }, "n/a", el("small", {}, " not 0%")),
    el(
      "ol",
      { class: "tl", "aria-label": "When this can be measured" },
      el("li", { class: "now" }, el("b", {}, "Today"), longDate(e.asOf)),
      el("li", {}, el("b", {}, "First can be measured"), longDate(e.first)),
      el("li", {}, el("b", {}, "All can be measured"), longDate(e.all)),
    ),
  );
}

const sentence = (t: string) => t.replace(/\.$/, "") + ". ";
function storyLine(f: Frame): HTMLElement {
  return el("p", { class: "abt" }, el("span", {}, "And "), sentence(f.and), el("span", {}, "But "), sentence(f.but), el("span", {}, "So "), sentence(f.so).trim());
}

/** The one card every result uses: eyebrow and status, the finding, a visual that fits the question, then the story. */
function answerCard(cls: string, eyebrow: string, pill: HTMLElement, headline: string, visual: (HTMLElement | null)[], frame: Frame): HTMLElement {
  return el("article", { class: `answer ${cls}`, id: "answer", "aria-labelledby": "answer-h" }, el("p", { class: "eyebrow" }, eyebrow, pill), el("h2", { class: "finding", id: "answer-h" }, headline), ...visual, storyLine(frame));
}

function renderAnswer(x: ExecutiveSummary): HTMLElement {
  let visual: (HTMLElement | null)[];
  if ((x.kind === "compare" || x.kind === "single") && x.people.length) visual = [el("p", { class: "pp-sub" }, x.perTen), peopleRows(x), x.people.some((p) => p.range) ? el("p", { class: "pp-key" }, "The big number is the answer. The small numbers beside it are the range the real one is probably in.") : null];
  else if (x.kind === "early") visual = [earlyVisual(x)];
  else visual = [el("div", { class: "facts" }, ...x.facts.map((f) => el("div", { class: "fact" }, el("span", { class: "fact-v" }, f.value), el("span", { class: "fact-l" }, f.label), el("span", { class: "fact-n" }, f.note)))), rankChart(x)];
  return answerCard(`kind-${x.kind}`, x.definition, statusPill(x), x.headline, visual, x.frame);
}

/** Two takeaways and three steps. The same for every question. */
function renderFrame(f: Frame): HTMLElement[] {
  const card = (c: Frame["left"], cls: string) =>
    el("section", { class: `band ${cls}`, "aria-label": c.title }, el("h3", {}, c.title), el("p", { class: "band-lead" }, c.lead), c.proofs?.length ? el("div", { class: "proof" }, ...c.proofs.map((p) => el("div", {}, el("b", {}, p.value), p.label))) : null, c.note ? el("p", { class: "band-note" }, c.note) : null);
  return [
    el("div", { class: "bands" }, card(f.left, "keep"), card(f.right, "test")),
    el("div", { class: "steps-wrap" }, el("h3", { class: "steps-h" }, "What to do next"), el("ol", { class: "steps3" }, ...f.steps.map((s) => el("li", { class: "stepc" }, el("b", {}, s.title), el("span", {}, s.detail))))),
  ];
}

function renderIndicators(x: ExecutiveSummary): HTMLElement {
  return el(
    "div",
    { class: "dig-top" },
    el("p", { class: "next" }, el("strong", {}, "Next decision. "), x.nextDecision),
    el(
      "ul",
      { class: "indicators", "aria-label": "How much weight this can bear" },
      ...x.indicators.map((i) => el("li", { class: `ind ${i.level}` }, el("span", { class: "ind-t" }, i.title), el("span", { class: "ind-v" }, i.value), el("span", { class: "ind-d" }, i.detail), el("span", { class: "sr" }, ` (${LEVEL_WORD[i.level]})`))),
    ),
  );
}

function renderContext(x: ExecutiveSummary, strengthen: string[]): HTMLElement {
  const item = (c: ContextItem) =>
    el("li", { class: `ctx ${c.level}` }, el("strong", {}, c.title), el("span", { class: "ctx-s" }, c.statement), el("details", { class: "mini" }, el("summary", {}, "Why this matters"), el("p", {}, c.why)));
  return el(
    "section",
    { class: "card context", id: "context", "aria-labelledby": "context-h" },
    el("h2", { id: "context-h" }, "What to know before acting"),
    el("ul", { class: "ctx-list" }, ...x.context.map(item)),
    strengthen.length ? el("div", { class: "strengthen" }, el("h3", {}, "To act on this, you would also want"), list(strengthen)) : null,
  );
}

const METHOD_NOTE =
  "Rates are ratios of counts: players active (or paying) at the day, divided by players at least that old on the data date, within the group and filters shown. Ranges are 95% Wilson score intervals from each row's own counts, treating players as independent. They are not a test of the difference between groups, are not corrected for comparing several groups at once, and do not adjust for who joined. They show sampling noise, not cause.";

function renderEvidence(plan: Extract<PlanResult, { status: "ok" }>, spec: QuerySpec, r: QueryResult, outcome: ExecutionOutcome): HTMLElement {
  const comp = cohortComposition(spec, rows, registry);
  const compTables = comp.map((t) =>
    el(
      "div",
      { ...scroller(t.title), class: "table-wrap comp" },
      el(
        "table",
        {},
        el("caption", {}, t.title),
        el("thead", {}, el("tr", {}, el("th", { scope: "col" }, "Group"), ...t.values.map((v) => el("th", { scope: "col", class: "num" }, v)), el("th", { scope: "col", class: "num" }, "Measured"))),
        el("tbody", {}, ...t.groups.map((g) => el("tr", {}, el("td", {}, g.group), ...t.values.map((v) => el("td", { class: "num" }, `${Math.round((g.shares[v] ?? 0) * 100)}%`)), el("td", { class: "num" }, g.n.toLocaleString("en-US"))))),
      ),
    ),
  );
  return remembered(
    "evidence",
    { class: "card evidence", id: "evidence" },
    el("summary", {}, "Show the evidence", el("span", { class: "sum-sub" }, " table, definitions, method, checks, SQL, audit record")),
    el("div", { class: "evidence-body" },
      el("h3", {}, "How I read your question"),
      list(plan.interpretation),
      el("p", { class: "assume" }, plan.assumptions.join(" ")),
      el("h3", {}, "Result table"),
      renderTable(r),
      el("h3", {}, "Governed definitions"),
      renderLineage(r),
      el("h3", {}, `Method · scanned ${r.rowsScanned.toLocaleString("en-US")} ${registry.dataset.rowLabel}, ${r.rowsMatched.toLocaleString("en-US")} matched`),
      el("p", {}, METHOD_NOTE),
      ...(compTables.length ? [el("h3", {}, "Cohort composition"), ...compTables] : []),
      el("h3", {}, "Validation checks"),
      renderChecks(outcome.checks),
      el("h3", {}, "Equivalent SQL (generated from registry definitions)"),
      el("pre", { class: "sql", tabindex: "0" }, r.sql),
      auditCard(),
    ),
  );
}

function renderExecutive(plan: Extract<PlanResult, { status: "ok" }>, spec: QuerySpec, outcome: ExecutionOutcome, brief: DecisionBrief): HTMLElement[] {
  const r = outcome.result!;
  const x = buildExecutive(spec, r, brief, registry, rows);
  const dig = remembered("dig", { class: "dig", id: "dig" }, el("summary", { class: "dig-btn" }, "See the evidence behind this answer", el("span", { class: "sum-sub" }, " what to know before you act")), el("div", { class: "dig-body" }, viewBar(), renderIndicators(x), renderContext(x, x.strengthen), renderEvidence(plan, spec, r, outcome)));
  return [renderAnswer(x), ...renderFrame(x.frame), dig];
}

function renderCausalExecutive(c: CausalResponse): HTMLElement[] {
  const s = c.summary;
  const numbers = [
    { v: s.event.value, l: s.event.label, n: `${s.metricLabel}, ${s.scope}` },
    ...(s.previous ? [{ v: s.previous.value, l: s.previous.label, n: "for comparison" }] : []),
    ...(s.change ? [{ v: s.change, l: "Change", n: `${s.previous?.label ?? "earlier"} to ${s.event.label}` }] : []),
  ];
  const pill = el("span", { class: "pill-status warn" }, el("span", { "aria-hidden": "true" }, "?"), "Cause not established");
  const answer = answerCard("kind-causal", `Causal question · ${s.metricLabel} · ${s.scope}`, pill, "The data shows what changed, not why.", [el("div", { class: "facts" }, ...numbers.map((f) => el("div", { class: "fact" }, el("span", { class: "fact-v" }, f.v), el("span", { class: "fact-l" }, f.l), el("span", { class: "fact-n" }, f.n))))], c.frame);
  const section = (id: string, title: string, body: HTMLElement) => el("section", { class: "card context", id }, el("h2", {}, title), body);
  const dig = remembered(
    "dig",
    { class: "dig", id: "dig" },
    el("summary", { class: "dig-btn" }, "See the evidence behind this answer", el("span", { class: "sum-sub" }, " what we know and what we don't")),
    el(
      "div",
      { class: "dig-body" },
      viewBar(),
      el("div", { class: "card context", id: "causal" }, el("h2", {}, "What we know"), list(c.know), el("h2", {}, "What we don't know"), list(c.dontKnow), el("h2", {}, "What would establish causality"), list(c.wouldEstablish)),
      section("examine", "What we can examine now", el("ul", { class: "plain" }, ...c.canExamine.map((e) => el("li", {}, el("strong", {}, e.title + ". "), e.detail, el("details", { class: "mini" }, el("summary", {}, "Query behind this"), el("pre", { class: "sql", tabindex: "0" }, e.sql)))))),
      auditCard(),
    ),
  );
  return [answer, ...renderFrame(c.frame), dig];
}

/** A blocked cut: say what is wrong in plain words, offer the nearest cut that can run, and keep the same frame. */
function renderBlockedExec(spec: QuerySpec, outcome: ExecutionOutcome): HTMLElement[] {
  const fails = outcome.checks.filter((c) => c.status === "fail");
  const draftOnly = fails.length === 1 && fails[0]!.code === "V007";
  const metric = registry.byId.get(spec.metrics[0]!);
  const blockedDims = spec.dimensions.filter((d) => metric?.blockedDimensions?.[d]);
  const headline = draftOnly ? "This metric is still a draft." : blockedDims.length ? "I didn't run this, because the result would mislead." : "This didn't pass validation, so nothing was calculated.";
  const actions: HTMLElement[] = [];
  if (draftOnly) actions.push(el("button", { class: "btn secondary small", type: "button", onclick: () => { execute({ ...spec, allowDraft: true }); resultsHost.focus(); } }, "Run anyway with draft metric"));
  if (blockedDims.length)
    actions.push(el("button", { class: "btn secondary small", type: "button", onclick: () => { execute({ ...spec, dimensions: spec.dimensions.filter((d) => !blockedDims.includes(d)) }); resultsHost.focus(); } }, `Run it without ${blockedDims.map((d) => registry.dimensions[d]!.label.toLowerCase()).join(" and ")}`));
  const cut = `${metric?.label ?? "Query"}${spec.dimensions.length ? " · by " + spec.dimensions.map((d) => registry.dimensions[d]?.label.toLowerCase()).join(" and ") : ""}`;
  const visual = [el("div", { class: "cutchip" }, el("span", { "aria-hidden": "true" }, "✕"), cut), actions.length ? el("div", { class: "actions" }, ...actions) : null];
  const pill = el("span", { class: "pill-status warn" }, el("span", { "aria-hidden": "true" }, "✕"), "Not calculated");
  const frame = blockedFrame(spec, outcome.checks, registry);
  return [
    answerCard("kind-blocked", "Blocked by the registry", pill, headline, visual, frame),
    ...renderFrame(frame),
    remembered("dig", { class: "dig", id: "dig" }, el("summary", { class: "dig-btn" }, "See the evidence behind this answer", el("span", { class: "sum-sub" }, " the checks that ran")), el("div", { class: "dig-body" }, renderChecks(outcome.checks))),
  ];
}

function renderRefusedExec(reason: string, suggestions: string[], why: RefusalKind = "undefined"): HTMLElement[] {
  const term = reason.match(/"([^"]+)"/)?.[1];
  const pill = el("span", { class: "pill-status warn" }, el("span", { "aria-hidden": "true" }, "✕"), "No guess made");
  const cuts = Object.values(registry.dimensions).map((d) => d.label.toLowerCase());
  const frame = refusedFrame(reason, suggestions, why, cuts);
  const chip = why === "cause" ? "Needs sign-ups and one month" : why === "scope" ? `“${term}” is not in this data` : why === "wording" ? (term ? `Stopped at “${term}”` : "Stopped before guessing") : term ? `“${term}” has no governed definition` : "No governed metric matched";
  return [
    answerCard("kind-refused", "Not answered", pill, "I can't answer that one yet.", [el("div", { class: "cutchip" }, el("span", { "aria-hidden": "true" }, "?"), chip)], frame),
    ...renderFrame(frame),
    remembered("dig", { class: "dig", id: "dig" }, el("summary", { class: "dig-btn" }, "See the evidence behind this answer", el("span", { class: "sum-sub" }, " the metrics I can answer with")), el("div", { class: "dig-body" }, buildRegistry())),
  ];
}

function renderClarification(p: { draft: Draft; clarification: Clarification }): HTMLElement {
  const c = p.clarification;
  const options = c.options.map((o) => {
    const [first = "", ...rest] = o.plain.split(/(?<=\.) /);
    return el("button", { class: "option", type: "button", "data-metric": o.metricId, onclick: () => choose(o.metricId) }, el("strong", {}, first), el("span", { class: "plain-def" }, [...rest, registry.byId.get(o.metricId)!.caveats[0] ?? ""].filter(Boolean).join(" ")));
  });
  statusEl.textContent = `This question needs a definition. ${c.prompt}`;
  return el("div", { class: "card", id: "clarify" }, el("h2", { id: "clarify-h" }, c.prompt), el("p", {}, "The answer changes depending on which one you mean, so pick one and I'll run it."), el("div", { class: "choices", role: "group", "aria-labelledby": "clarify-h" }, ...options));
}

/** Opens the longer list of questions, at the first one. */
function moreQuestions() {
  const more = document.querySelector<HTMLDetailsElement>("details.more")!;
  more.open = true;
  more.scrollIntoView?.({ block: "start" });
  more.querySelector<HTMLElement>(".more-body button")!.focus({ preventScroll: true });
}

/** Ends every answer with one thing to do next, so nobody has to go back up the page. */
function renderNext(): HTMLElement {
  const at = PATH.findIndex((ex) => ex.question === state.question);
  const next = PATH[at + 1];
  return next
    ? el("div", { class: "nextq" }, el("p", {}, at < 0 ? "Try this one:" : "Now try this one:"), el("button", { class: "btn lead", type: "button", id: "next-question", onclick: () => ask(next.question) }, next.question))
    : el("div", { class: "nextq" }, el("p", {}, "You've asked all three."), el("div", { class: "ends" }, el("a", { class: "btn lead", href: `${PORTFOLIO}case-studies/queryforge/` }, "Read how I built this"), el("button", { class: "btn another", type: "button", id: "another", onclick: moreQuestions }, "Try another scenario")));
}

function renderResults() {
  resultsHost.replaceChildren();
  statusEl.textContent = "";
  const { plan, outcome, spec } = state;

  if (!plan) {
    resultsHost.append(el("div", { class: "card empty" }, "Press the yellow question. It's vague on purpose, so I'll ask what you mean before I answer."));
    return;
  }

  if (state.pending) {
    resultsHost.append(renderClarification(state.pending));
    return;
  }

  if (plan.status === "causal") {
    if (state.causal) {
      statusEl.textContent = "Causal question. This is what we know, what we don't, what would establish causality, and what we can examine now.";
      if (state.view === "exec") resultsHost.append(...renderCausalExecutive(state.causal), renderNext());
      else resultsHost.append(viewBar(), renderCausal(state.causal));
    } else {
      statusEl.textContent = "Not answered: " + plan.reason;
      if (state.view === "exec") resultsHost.append(...renderRefusedExec(plan.reason ?? "", [], "cause"), renderNext());
      else resultsHost.append(viewBar(), el("div", { class: "card" }, el("div", { class: "banner fail" }, el("span", { "aria-hidden": "true" }, "✕"), el("span", { class: "grow" }, "Not answered: " + (plan.reason ?? "")))));
    }
    return;
  }

  if (plan.status === "refused") {
    statusEl.textContent = "Not answered: " + plan.reason;
    if (state.view === "exec") {
      resultsHost.append(...renderRefusedExec(plan.reason, plan.suggestions, plan.why), renderNext());
      return;
    }
    resultsHost.append(
      el(
        "div",
        { class: "card" },
        el("div", { class: "banner fail" }, el("span", { "aria-hidden": "true" }, "✕"), el("span", { class: "grow" }, "Not answered: " + plan.reason)),
        el("p", { class: "hint" }, "QueryForge only answers with metrics that have a registry definition. Try one of these instead:"),
        list(plan.suggestions),
      ),
    );
    return;
  }

  if (plan.status !== "ok") return;
  if (!outcome || !spec) return;
  const exec = state.view === "exec" && (outcome.result ? !!state.brief : true);
  if (!exec) resultsHost.append(el("div", { class: "card" }, el("div", { class: "interp" }, el("strong", {}, "How I read your question"), list(plan.interpretation), el("div", { class: "assume" }, plan.assumptions.join(" ")))));

  const warns = outcome.checks.filter((c) => c.status === "warn").length;
  const fails = outcome.checks.filter((c) => c.status === "fail").length;
  const passes = outcome.checks.filter((c) => c.status === "pass").length;
  const level = fails ? "fail" : warns ? "warn" : "pass";
  const summary = fails
    ? `Blocked: ${fails} check${fails > 1 ? "s" : ""} failed. No result was produced.`
    : warns
      ? `Result with caution: ${passes} passed, ${warns} warning${warns > 1 ? "s" : ""}`
      : `Trusted result: all ${passes} checks passed`;

  statusEl.textContent = outcome.result ? `${summary}. ${outcome.result.rows.length} row${outcome.result.rows.length === 1 ? "" : "s"} returned.` : summary;
  if (exec) {
    resultsHost.append(...(outcome.result ? renderExecutive(plan, spec, outcome, state.brief!) : renderBlockedExec(spec, outcome)), renderNext());
    return;
  }
  const banner = el("div", { class: `banner ${level}` }, el("span", { "aria-hidden": "true" }, ICON[level]), el("span", { class: "grow" }, summary));
  const blockedOnlyByDraft = fails === 1 && outcome.checks.some((c) => c.code === "V007" && c.status === "fail");
  if (blockedOnlyByDraft) {
    banner.append(el("button", { class: "btn secondary small", onclick: () => { execute({ ...spec, allowDraft: true }); resultsHost.focus(); } }, "Run anyway with draft metric"));
  }

  const card = el("div", { class: "card" }, banner);
  if (outcome.result) {
    const r = outcome.result;
    card.append(el("h2", {}, "Result"), renderTable(r), ...[renderBars(r)].filter((n): n is HTMLElement => n !== null));
  } else {
    card.append(
      el("p", { class: "hint" }, "Nothing was calculated. Fix what failed below, or try a question the registry can support."),
      el("h3", {}, "Validation checks"),
      renderChecks(outcome.checks),
    );
  }
  resultsHost.append(card);
  if (outcome.result && state.brief) {
    const r = outcome.result;
    resultsHost.append(
      renderBrief(state.brief),
      el(
        "div",
        { class: "card" },
        el("h2", {}, "How this was checked and built"),
        el("h3", {}, "Validation checks"),
        renderChecks(outcome.checks),
        el("h3", {}, "Equivalent SQL (generated from registry definitions)"),
        el("pre", { class: "sql", tabindex: "0" }, r.sql),
        el("h3", {}, `Lineage · scanned ${r.rowsScanned.toLocaleString("en-US")} ${registry.dataset.rowLabel}, ${r.rowsMatched.toLocaleString("en-US")} matched`),
        renderLineage(r),
      ),
      auditCard(),
    );
    resultsHost.prepend(viewBar());
  }
}

/* ---------- sidebar: examples, manual builder, registry ---------- */
function exampleButton(ex: (typeof EXAMPLES)[number], chip: boolean): HTMLElement {
  return el("button", { class: chip ? "example chip" : "example", type: "button", onclick: () => ask(ex.question) }, el("span", { class: "q" }, ex.question), chip ? null : el("span", { class: "n" }, ex.note));
}
function buildChips(): HTMLElement {
  const [first, ...others] = PATH.map((ex) => exampleButton(ex, true));
  first!.classList.add("lead");
  return el("div", { class: "chips" }, el("span", { class: "chips-l" }, "Start here"), first!, el("span", { class: "chips-l" }, "or"), ...others);
}
function buildMore(): HTMLElement {
  return el(
    "details",
    { class: "more", ontoggle: (e) => { const d = e.currentTarget as HTMLDetailsElement; if (d.open) d.scrollIntoView?.({ block: "start" }); } },
    el("summary", {}, "More questions, and the definitions behind the answers"),
    el("div", { class: "more-body" }, el("ul", { class: "examples" }, ...EXAMPLES.map((ex) => el("li", {}, exampleButton(ex, false)))), buildManual(), buildRegistry()),
  );
}

function buildManual(): HTMLElement {
  const metricBoxes = registry.metrics
    .filter((m) => m.definition.kind === "ratio" || m.id === "players_signed_up")
    .map((m) => {
      const cb = el("input", { type: "checkbox", value: m.id, name: "metric" });
      return el("label", {}, cb, ` ${m.label}${m.status === "draft" ? " (draft)" : ""}`);
    });
  const dimOptions = (blank: string) => [el("option", { value: "" }, blank), ...Object.entries(registry.dimensions).map(([id, d]) => el("option", { value: id }, d.label))];
  const d1 = el("select", { id: "dim1", "aria-label": "Group by (first)" }, ...dimOptions("No grouping"));
  const d2 = el("select", { id: "dim2", "aria-label": "Group by (second)" }, ...dimOptions("No second grouping"));
  const fDim = el("select", { id: "fdim", "aria-label": "Filter dimension" }, ...dimOptions("No filter"));
  const fVal = el("select", { id: "fval", "aria-label": "Filter value" }, el("option", { value: "" }, "Choose a dimension first"));
  fDim.addEventListener("change", () => {
    const vals = registry.dimensions[fDim.value]?.values ?? [];
    fVal.replaceChildren(...(vals.length ? vals.map((v) => el("option", { value: v }, v)) : [el("option", { value: "" }, "Choose a dimension first")]));
  });
  const run = el(
    "button",
    {
      class: "btn",
      type: "button",
      onclick: () => {
        const metrics = metricBoxes.map((l) => l.querySelector("input") as HTMLInputElement).filter((c) => c.checked).map((c) => c.value);
        const dimensions = [d1.value, d2.value].filter(Boolean);
        const filters = fDim.value && fVal.value ? [{ dimension: fDim.value, values: [fVal.value] }] : [];
        state.question = "(manual query)";
        input.value = "";
        reset();
        state.plan = { status: "ok", spec: { metrics, dimensions, filters }, interpretation: ["Built manually with the query builder"], assumptions: ["Manual queries pass through the same validation as questions."] };
        execute({ metrics, dimensions, filters });
        reveal();
      },
    },
    "Run query",
  );
  return el(
    "div",
    { class: "card" },
    el(
      "details",
      { class: "panel" },
      el("summary", {}, "Build a query manually"),
      el("div", { class: "builder" }, el("fieldset", {}, el("legend", {}, "Metrics"), ...metricBoxes), el("fieldset", {}, el("legend", {}, "Group by"), d1, el("div", { style: "height:6px" }), d2), el("fieldset", {}, el("legend", {}, "Filter"), fDim, el("div", { style: "height:6px" }), fVal), run),
    ),
  );
}

function buildRegistry(): HTMLElement {
  return el(
    "div",
    { class: "card" },
    el(
      "details",
      { class: "panel" },
      el("summary", {}, `Metric registry (${registry.metrics.length})`),
      el("p", { class: "hint" }, "The single source of truth. Results, SQL and lineage all derive from these definitions."),
      ...registry.metrics.map((m) =>
        el(
          "div",
          { class: "metric" },
          el("div", { class: "metric-head" }, el("strong", {}, m.label), el("span", { class: `badge ${m.status}` }, m.status)),
          el("p", {}, m.description),
          el("p", {}, "Owner: " + m.owner),
          ...m.caveats.map((c) => el("p", {}, "Caveat: " + c)),
          el("code", {}, metricSql(m, registry)),
        ),
      ),
    ),
  );
}

/* ---------- the tour ---------- */
/** An empty page, the way a visitor first sees it. */
function blank() { reset(); state.plan = undefined; state.question = ""; input.value = ""; renderResults(); }
const intro = createIntro({
  stops: [
    { at: ".setup", title: "The problem", text: "Players come from a show, a movie and ads. Some stay, some leave in a week, and on the day they join you can't tell them apart.", before: blank },
    { at: "#clarify .choices button", title: "What you can change", text: "The question, and what you mean by it. \"Stick around\" could mean three things, so you pick one.", before: () => { blank(); askInner(PATH[0]!.question); } },
    { at: ".pp", title: "What changes when you do", text: "The answer. Each little person is 1 out of 10 players, and the dark ones stayed. Pick another meaning and the numbers move.", before: () => { blank(); askInner(PATH[0]!.question); choose("retention_d90"); } },
  ],
  save: () => {
    const was = { ...state }, typed = input.value;
    return () => { for (const k of Object.keys(state)) delete (state as Record<string, unknown>)[k]; Object.assign(state, was); input.value = typed; renderResults(); };
  },
});

/* ---------- boot ---------- */
function mount() {
  input = el("input", { type: "text", id: "q", placeholder: "e.g. Which channels bring us players who stick around?", "aria-label": "Ask a question about the data", autocomplete: "off", maxlength: "200" });
  const form = el("form", { class: "ask", onsubmit: (e) => { e.preventDefault(); ask(input.value.trim() || PATH[0]!.question); } }, input, el("button", { class: "btn", type: "submit" }, "Get an answer"));

  const header = el(
    "header",
    { class: "top" },
    el(
      "div",
      { class: "top-inner" },
      el("div", { class: "brand" }, el("h1", {}, "QueryForge"), el("p", {}, "Ask a business question. Get an answer you can trust.")),
      el("p", { class: "made-up" }, "Moosetail Media and its numbers are made up."), intro.replay, el("a", { href: PORTFOLIO }, "Back to Jesse's portfolio"),
    ),
  );

  const ask1 = el("div", { class: "askbox" }, el("h2", {}, `Which players stay?`), el("p", { class: "setup" }, "Moosetail Media makes a cartoon, a movie and a game about a space dog. The show, the movie and the ads all send players to the game. Some keep playing. Some are gone in a week. Find out where the ones who stay come from, so you don't pay for the ones who leave."), form, buildChips());
  const main = el("main", { id: "main", tabindex: "-1", class: "single" }, ask1, statusEl, resultsHost, buildMore());
  const footer = el("footer", {}, "Moosetail Media is fictional, and all data is synthetic, generated in your browser from a fixed seed. Nothing is sent anywhere. The planner is rule-based, not an LLM, so it understands a fixed set of phrasings. Portfolio project; no employer data or code.");

  app.replaceChildren(header, main, footer);
  renderResults();
}

const app = document.getElementById("app") as HTMLElement;
mount();
