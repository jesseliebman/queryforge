import "./styles.css";
import { generateOrders } from "../core/data";
import { runQuery } from "../core/execute";
import { RuleBasedPlanner, type Planner, type PlanResult } from "../core/planner";
import { registry } from "../core/registry";
import { metricSql } from "../core/sql";
import type { Check, ExecutionOutcome, MetricFormat, QueryResult, QuerySpec } from "../core/types";
import { EXAMPLES } from "./examples";

const rows = generateOrders();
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

function fmt(v: number | null, f: MetricFormat | undefined): string {
  if (v === null) return "n/a";
  if (f === "percent") return `${(v * 100).toFixed(1)}%`;
  if (f === "currency") return v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : 2 });
  return Math.round(v).toLocaleString("en-US");
}

const ICON: Record<Check["status"], string> = { pass: "✓", warn: "!", fail: "✕" };
const STATUS_WORD: Record<Check["status"], string> = { pass: "Passed", warn: "Warning", fail: "Failed" };

/* ---------- state ---------- */
const state: {
  question: string;
  plan?: PlanResult;
  spec?: QuerySpec;
  outcome?: ExecutionOutcome;
} = { question: "" };

const app = document.getElementById("app") as HTMLElement;
// Results are a labelled region. A short, separate status message is announced instead of making the whole
// results card a live region (which would read every row and check aloud on each query).
const resultsHost = el("section", { "aria-label": "Results", tabindex: "-1" });
const statusEl = el("div", { class: "sr", role: "status", "aria-live": "polite" });
let input: HTMLInputElement;

function execute(spec: QuerySpec) {
  state.spec = spec;
  state.outcome = runQuery(spec, rows, registry);
  renderResults();
}

function ask(question: string) {
  state.question = question;
  input.value = question;
  const plan = planner.plan(question, registry);
  state.plan = plan;
  if (plan.status === "ok") execute(plan.spec);
  else {
    state.spec = undefined;
    state.outcome = undefined;
    renderResults();
  }
}

/* ---------- results rendering ---------- */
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
  const head = el("tr", {}, ...r.columns.map((c) => el("th", { scope: "col", class: c.kind === "metric" ? "num" : "" }, c.label)));
  const body = r.rows.map((row) =>
    el(
      "tr",
      {},
      ...r.columns.map((c) => {
        if (c.kind === "dimension") return el("td", {}, row.dims[c.id] ?? "");
        const thin = row.n < 30 && c === r.columns.find((x) => x.kind === "metric");
        return el("td", { class: "num" }, fmt(row.values[c.id] ?? null, c.format), thin && el("span", { class: "thin", title: `Only ${row.n} orders` }, `(n=${row.n})`));
      }),
    ),
  );
  return el("div", { class: "table-wrap" }, el("table", {}, el("caption", { class: "sr" }, "Query result"), el("thead", {}, head), el("tbody", {}, ...body)));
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
    { class: "table-wrap" },
    el(
      "table",
      { class: "lineage" },
      el("thead", {}, el("tr", {}, ...["Metric", "Role", "Status", "Owner", "Definition"].map((h) => el("th", { scope: "col" }, h)))),
      el(
        "tbody",
        {},
        ...r.lineage.map((l) =>
          el("tr", {}, el("td", {}, l.label), el("td", {}, l.role), el("td", {}, el("span", { class: `badge ${l.status}` }, l.status)), el("td", {}, l.owner), el("td", {}, el("code", {}, l.definition))),
        ),
      ),
    ),
  );
}

function renderResults() {
  resultsHost.replaceChildren();
  statusEl.textContent = "";
  const { plan, outcome, spec } = state;

  if (!plan) {
    resultsHost.append(el("div", { class: "card empty" }, "Ask a question or pick an example to see a governed result."));
    return;
  }

  if (plan.status === "refused") {
    statusEl.textContent = "Not answered: " + plan.reason;
    resultsHost.append(
      el(
        "div",
        { class: "card" },
        el("div", { class: "banner fail" }, el("span", { "aria-hidden": "true" }, "✕"), el("span", { class: "grow" }, "Not answered: " + plan.reason)),
        el("p", { class: "hint" }, "QueryForge only answers with metrics that have a registry definition. Try one of these instead:"),
        el("ul", {}, ...plan.suggestions.map((s) => el("li", {}, s))),
      ),
    );
    return;
  }

  resultsHost.append(
    el(
      "div",
      { class: "card" },
      el("div", { class: "interp" }, el("strong", {}, "How I read your question"), el("ul", {}, ...plan.interpretation.map((i) => el("li", {}, i))), el("div", { class: "assume" }, plan.assumptions.join(" "))),
    ),
  );
  if (!outcome || !spec) return;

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
  const banner = el("div", { class: `banner ${level}` }, el("span", { "aria-hidden": "true" }, ICON[level === "fail" ? "fail" : level === "warn" ? "warn" : "pass"]), el("span", { class: "grow" }, summary));
  const blockedOnlyByDraft = fails === 1 && outcome.checks.some((c) => c.code === "V007" && c.status === "fail");
  if (blockedOnlyByDraft) {
    banner.append(
      el("button", { class: "btn secondary small", onclick: () => { execute({ ...spec, allowDraft: true }); resultsHost.focus(); } }, "Run anyway with draft metric"),
    );
  }

  const card = el("div", { class: "card" }, banner);
  if (outcome.result) {
    const r = outcome.result;
    card.append(
      el("h2", {}, "Result"),
      renderTable(r),
      ...[renderBars(r)].filter((n): n is HTMLElement => n !== null),
      el("h3", {}, "Equivalent SQL (generated from registry definitions)"),
      el("pre", { class: "sql", tabindex: "0" }, r.sql),
      el("h3", {}, `Lineage · scanned ${r.rowsScanned.toLocaleString("en-US")} orders, ${r.rowsMatched.toLocaleString("en-US")} matched`),
      renderLineage(r),
    );
  }
  card.append(el("h3", {}, "Validation checks"), renderChecks(outcome.checks));
  resultsHost.append(card);
}

/* ---------- sidebar: examples, manual builder, registry ---------- */
function buildExamples(): HTMLElement {
  return el(
    "div",
    { class: "card" },
    el("h2", {}, "Try a question"),
    el("p", { class: "hint" }, `Assistant: ${planner.name}. It maps words to registry metrics, then every query passes the same validation.`),
    el(
      "ul",
      { class: "examples" },
      ...EXAMPLES.map((ex) =>
        el("li", {}, el("button", { class: "example", type: "button", onclick: () => ask(ex.question) }, el("span", { class: "q" }, ex.question), el("span", { class: "n" }, ex.note))),
      ),
    ),
  );
}

function buildManual(): HTMLElement {
  const metricBoxes = registry.metrics.map((m) => {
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
        state.plan = { status: "ok", spec: { metrics, dimensions, filters }, interpretation: ["Built manually with the query builder"], assumptions: ["Manual queries pass through the same validation as questions."] };
        execute({ metrics, dimensions, filters });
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

/* ---------- boot ---------- */
function mount() {
  input = el("input", { type: "text", id: "q", placeholder: "e.g. Show monthly net revenue and orders for the West", "aria-label": "Ask a question about the data", autocomplete: "off", maxlength: "200" });
  const form = el("form", { class: "ask", onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) ask(input.value.trim()); } }, input, el("button", { class: "btn", type: "submit" }, "Ask"));

  const header = el(
    "header",
    { class: "top" },
    el(
      "div",
      { class: "top-inner" },
      el("div", { class: "brand" }, el("h1", {}, "QueryForge"), el("p", {}, "Governed analytics with checks you can see")),
      el("div", { class: "pills" }, el("span", { class: "pill" }, "Fictional company: Lumen Outfitters"), el("span", { class: "pill" }, "Synthetic data"), el("span", { class: "pill" }, "Rule-based assistant, no LLM")),
    ),
  );

  const side = el("div", {}, buildExamples(), buildManual(), buildRegistry());
  const mainCol = el("div", {}, el("div", { class: "card" }, el("h2", {}, "Ask about Lumen Outfitters' 2025 orders"), form), el("div", { style: "height:16px" }), statusEl, resultsHost);
  const main = el("main", { id: "main", tabindex: "-1" }, side, mainCol);
  const footer = el("footer", {}, "All data is synthetic and generated in your browser from a fixed seed. Nothing is sent anywhere. Portfolio project; no employer data or code.");

  app.replaceChildren(header, main, footer);
  renderResults();
}

mount();
