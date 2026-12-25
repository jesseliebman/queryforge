import "./styles.css";
import { AuditRecord, auditToMarkdown, buildCausalAudit, buildResultAudit } from "../../../src/players/audit";
import type { DecisionBrief } from "../../../src/players/brief";
import { buildBrief } from "../../../src/players/brief";
import { analyzeCausal, monthlyPicture, type CausalResponse, type MonthPoint } from "../../../src/players/causal";
import { buildExecutive, cohortComposition, plainName, type ContextItem, type ExecutiveSummary, type Frame } from "../../../src/players/executive";
import { blockedReason } from "../../../src/players/frame";
import { bothMeasures, compareMeanings, PAYING, PLAYING, withoutPasses, type MeaningCell, type MeaningComparison, type PassFreeComparison } from "../../../src/players/compare";
import { generatePlayers } from "../../../src/players/data";
import { runQuery } from "../../../src/players/execute";
import { fmt, fmtRange } from "../../../src/players/format";
import { RuleBasedPlanner, type Clarification, type Draft, type Planner, type PlanResult } from "../../../src/players/planner";
import { isEffectivelyDraft, registry } from "../../../src/players/registry";
import { nearestCauseQuestions } from "../../../src/players/nearest";
import { metricSql } from "../../../src/players/sql";
import { MIN_SAMPLE } from "../../../src/players/validate";
import type { Check, ExecutionOutcome, QueryResult, QuerySpec } from "../../../src/players/types";
import { EXAMPLES, PAYING_WITHOUT_PASSES, STILL_PAYING, STILL_PLAYING } from "./examples";
import { el, scroller, type Child } from "./dom";
import { costPerKept } from "../../../src/players/cost";
import { costPicture, monthsPicture, playPayPicture } from "./pictures";
import { decodeRoute, encodeRoute, MAX_QUESTION, type Route } from "./route";

const rows = generatePlayers();
const planner: Planner = RuleBasedPlanner;

/** One short sentence to a line, so nothing has to be read as a block. */
const lines = (...t: string[]) => t.map((x) => el("span", { class: "line" }, `${x} `));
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
  /** All 12 months, for the picture on a "why" answer. */
  months?: MonthPoint[];
  /** Both meanings of "stick around", when the question on screen is one half of that pair. */
  comparison?: MeaningComparison;
  /** The paying result with the prepaid passes taken out, when that is the question on screen. */
  passFree?: PassFreeComparison;
  /** Set while the visitor is choosing a definition. */
  pending?: { draft: Draft; clarification: Clarification };
  /** Whether "See the evidence" and the evidence section are open, kept across re-renders. */
  digOpen: boolean;
  /** The parts of the working somebody has opened, by id. */
  opened: Set<string>;
} = { digOpen: false, opened: new Set(), question: "" };

const resultsHost = el("section", { "aria-label": "Results", tabindex: "-1" });
const statusEl = el("div", { class: "sr", role: "status", "aria-live": "polite" });
let input: HTMLInputElement;

function execute(spec: QuerySpec) {
  state.spec = spec;
  state.outcome = runQuery(spec, rows, registry);
  state.brief = state.outcome.result ? buildBrief(spec, state.outcome.result, registry) : undefined;
}

function reset() {
  state.digOpen = false;
  state.opened.clear();
  state.question = "";
  state.plan = undefined;
  state.spec = undefined;
  state.outcome = undefined;
  state.brief = undefined;
  state.causal = undefined;
  state.months = undefined;
  state.comparison = undefined;
  state.passFree = undefined;
  state.pending = undefined;
}

/* ---------- addresses: what is on screen is what the address says ---------- */
let route: Route = { kind: "start" };

/** Works out everything a route needs. Returns false when it asks for something the app would never have offered. */
function load(r: Route): boolean {
  reset();
  if (r.kind === "start") return true;
  let plan: PlanResult;
  if (r.kind === "manual") {
    if (r.metrics.some((id) => !registry.byId.has(id)) || r.by.some((d) => !registry.dimensions[d]) || (r.only && !registry.dimensions[r.only.dimension]?.values.includes(r.only.value))) return false;
    state.question = "(manual query)";
    plan = { status: "ok", spec: { metrics: r.metrics, dimensions: r.by, filters: r.only ? [{ dimension: r.only.dimension, values: [r.only.value] }] : [] }, interpretation: ["Built manually with the query builder"], assumptions: ["Manual queries pass through the same validation as questions."] };
  } else {
    state.question = r.question;
    plan = planner.plan(r.question, registry);
    if (plan.status === "clarify") {
      if (!r.meaning) {
        state.plan = plan;
        state.pending = { draft: plan.draft, clarification: plan.clarification };
        return !r.without && !r.draft && !r.freeOnly;
      }
      if (!plan.clarification.options.some((o) => o.metricId === r.meaning)) return false;
      plan = planner.resolve(plan.draft, plan.clarification, r.meaning, registry);
    } else if (r.meaning) return false;
  }
  if (plan.status !== "ok") {
    if (r.without || r.draft || (r.kind === "question" && r.freeOnly)) return false;
    state.plan = plan;
    if (plan.status === "causal" && plan.event) {
      state.causal = analyzeCausal({ metricId: plan.metricId, event: plan.event, filters: plan.filters }, rows, registry);
      state.months = monthlyPicture(plan, rows, registry);
    }
    return true;
  }
  const metric = registry.byId.get(plan.spec.metrics[0]!);
  if (r.without) {
    // Only a cut the registry blocks can be left out this way, so an address can't quietly widen an answer.
    const without = r.without;
    if (!without.every((d) => plan.status === "ok" && plan.spec.dimensions.includes(d) && metric?.blockedDimensions?.[d])) return false;
    const dimensions = plan.spec.dimensions.filter((d) => !without.includes(d));
    const names = without.map((d) => registry.dimensions[d]!.label.toLowerCase()).join(" and ");
    plan = { ...plan, spec: { ...plan.spec, dimensions }, interpretation: [...plan.interpretation.filter((t) => !t.startsWith("Grouped by")), dimensions.length ? `Grouped by: ${dimensions.map((d) => registry.dimensions[d]!.label).join(", ")}` : "No grouping (single total)"], assumptions: [...plan.assumptions, `You chose to run it without ${names}.`] };
  }
  if (r.draft) {
    if (!plan.spec.metrics.some((id) => isEffectivelyDraft(registry, id))) return false;
    plan = { ...plan, spec: { ...plan.spec, allowDraft: true } };
  }
  state.plan = plan;
  execute(plan.spec);
  if (state.question === STILL_PLAYING || state.question === STILL_PAYING) state.comparison = compareMeanings(rows, registry);
  if (state.question === PAYING_WITHOUT_PASSES) state.passFree = withoutPasses(rows, registry);
  // The switch only exists under the comparison.
  return r.kind !== "question" || !r.freeOnly || !!state.comparison;
}

/** Draws whatever the address says. A damaged address becomes the start screen, and is tidied so it can't be shared on. */
function show(r: Route) {
  route = r;
  if (load(r)) return renderResults();
  reset();
  route = { kind: "start" };
  history.replaceState(null, "", location.pathname + location.search);
  renderResults();
}

/** Every press that changes the screen comes through here: new address, new content, and focus on it. */
function go(r: Route) {
  const url = location.pathname + location.search + encodeRoute(r);
  if (url !== location.pathname + location.search + location.hash) history.pushState(null, "", url);
  show(r);
  land();
}

/** Puts focus on what just appeared, and brings it into view when it would be off screen. */
function land() {
  const target = route.kind === "start" ? opening.querySelector<HTMLElement>("h2")! : resultsHost;
  target.focus({ preventScroll: true });
  if (route.kind === "start") return window.scrollTo({ top: 0 });
  const top = target.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight * 0.6) target.scrollIntoView?.({ block: "start" });
}

const ask = (question: string) => go({ kind: "question", question: question.slice(0, MAX_QUESTION) });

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

/** The evidence and the audit record cover one result. On the comparison, these say which half that is and where the other one is. */
const thisHalf = () => `one result: who is still ${state.spec?.metrics[0] === PAYING ? "paying" : "playing"} after 90 days.`;
const otherHalf = () => `For the other one, ask "${state.spec?.metrics[0] === PAYING ? STILL_PLAYING : STILL_PAYING}"`;

function auditCard(): HTMLElement {
  const save = (kind: "json" | "md") => () => {
    const rec = currentAudit();
    if (!rec) return;
    if (kind === "json") download("queryforge-audit.json", "application/json", JSON.stringify(rec, null, 2));
    else download("queryforge-audit.md", "text/markdown", auditToMarkdown(rec));
    statusEl.textContent = `Audit record downloaded as ${kind === "json" ? "JSON" : "Markdown"}.`;
  };
  return part("part-record", "Save the full record", "",
    el("p", {}, "The question, the SQL, the numbers, the checks and the limits."),
    state.comparison && el("p", { class: "hint", id: "audit-scope" }, `This record covers ${thisHalf()} ${otherHalf()}`),
    el("div", { class: "actions" }, el("button", { class: "btn secondary", type: "button", id: "dl-md", onclick: save("md") }, "Save to read"), el("button", { class: "btn secondary", type: "button", id: "dl-json", onclick: save("json") }, "Save as JSON")),
  );
}

/* ---------- rendering pieces ---------- */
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

/* ---------- executive-first layout ---------- */
const LEVEL_WORD: Record<string, string> = { good: "OK", caution: "Caution", open: "Open" };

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

/** The opening questions. Between them the path adds the other meaning of "stick around", and then the same result without the prepaid passes. */
const FIRST = EXAMPLES[0]!;
const CAUSE = EXAMPLES[4]!;
const PORTFOLIO = "https://jesseliebman.github.io/jesse-liebman-portfolio/";
const CASE_STUDY = `${PORTFOLIO}case-studies/queryforge/`;

/** A disclosure whose open state survives re-rendering. */
function remembered(id: string, props: Record<string, string>, ...kids: Child[]): HTMLDetailsElement {
  const d = el("details", { ...props, id, open: id === "dig" ? state.digOpen : state.opened.has(id) }, ...kids);
  d.addEventListener("toggle", () => { if (id === "dig") state.digOpen = d.open; else if (d.open) state.opened.add(id); else state.opened.delete(id); });
  return d;
}
/** The working is a short list of rows. Each says what's behind it, and opens on its own. */
const part = (id: string, title: string, sub: string, ...kids: Child[]) => remembered(id, { class: "part" }, el("summary", {}, el("span", { class: "part-t" }, title), sub && el("span", { class: "sum-sub" }, " ", sub)), el("div", { class: "part-body" }, ...kids));
const sqlBox = (sql: string) => el("pre", { class: "sql", tabindex: "0" }, sql);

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
  return el("span", { class: `pill-status ${x.statusLevel}` }, el("span", { "aria-hidden": "true" }, x.statusLevel === "warn" ? "!" : "✓"), el("span", {}, x.statusLabel, x.statusReason && `. ${x.statusReason}`));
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
function storyLine(f: Pick<Frame, "and" | "but" | "so">): HTMLElement {
  return el("p", { class: "abt" }, el("span", {}, `And ${sentence(f.and)}`), el("span", {}, `But ${sentence(f.but)}`), el("span", {}, `So ${sentence(f.so)}`.trim()));
}

/** The one card every result uses: label and status, the finding, a visual that fits the question, then the story or the reason. */
function answerCard(cls: string, eyebrow: string, pill: HTMLElement, headline: string, visual: Child[], ending: HTMLElement): HTMLElement {
  return el("article", { class: `answer ${cls}`, id: "answer", "aria-labelledby": "answer-h" }, el("p", { class: "eyebrow" }, eyebrow, pill), el("h2", { class: "finding", id: "answer-h" }, headline), ...visual, ending);
}

const NUMBER_WORD = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
/** The picture shows two groups. This says how many it leaves out, and where they are. */
function othersLine(x: ExecutiveSummary, spec: QuerySpec): HTMLElement | null {
  if (x.others < 1) return null;
  const noun = spec.dimensions.length === 1 ? registry.dimensions[spec.dimensions[0]!]!.label.toLowerCase() : "group";
  return el("p", { class: "pp-key", id: "others" }, `${NUMBER_WORD[x.others] ?? x.others} more ${noun}${x.others > 1 ? "s are" : " is"} in the evidence.`);
}

/** The same two channels under both meanings. Every number comes from the engine. */
function comparisonTable(c: MeaningComparison): HTMLElement {
  const cell = (m: MeaningCell) => el("td", { class: m.leads ? "wins" : "" }, el("div", { class: "vs-cell" }, el("b", {}, m.percent), el("small", {}, m.range), m.leads && el("span", { class: "wins-tag" }, "Leads")));
  return el(
    "table",
    { class: "versus", id: "versus" },
    el("caption", {}, "90 days after joining"),
    el("thead", {}, el("tr", {}, el("td", {}), el("th", { scope: "col" }, "Still playing"), el("th", { scope: "col" }, "Still paying"))),
    el("tbody", {}, ...c.groups.map((g) => el("tr", {}, el("th", { scope: "row" }, g.label), cell(g.playing), cell(g.paying)))),
  );
}

function renderComparison(x: ExecutiveSummary, c: MeaningComparison): HTMLElement {
  return answerCard(
    "kind-versus",
    "Two meanings of “staying”",
    statusPill(x),
    "Same players, opposite winner.",
    [el("p", { class: "pp-sub" }, "The winner depends on the meaning."), comparisonTable(c), el("p", { class: "pp-key" }, "The small numbers are likely ranges."), el("p", { class: "pp-key", id: "others" }, "Every channel is in the picture below.")],
    storyLine({ and: "both count the same players", but: "Season Pass players pay up front", so: "pick the meaning first" }),
  );
}

/** Every channel, before and after the prepaid passes are taken out. The two compared before are picked out. */
function renderPassFree(x: ExecutiveSummary, p: PassFreeComparison): HTMLElement {
  const [first, second] = p.pair;
  const few = el("span", { class: "few" }, "Too few");
  const table = el(
    "table",
    { class: "versus passfree", id: "passfree" },
    el("caption", {}, "Still paying after 90 days"),
    el("thead", {}, el("tr", {}, el("td", {}), el("th", { scope: "col" }, "Everyone"), el("th", { scope: "col" }, "Free only"))),
    el("tbody", {}, ...p.rows.map((r) => el("tr", { class: p.pair.includes(r.label) ? "pair" : "" },
      el("th", { scope: "row" }, el("span", { class: "line" }, r.label), el("small", {}, `${r.n.toLocaleString("en-US")} free`)),
      el("td", {}, r.everyone ? el("b", {}, r.everyone) : few.cloneNode(true)),
      el("td", {}, r.free ? el("b", {}, r.free.percent) : few, r.free && el("small", {}, r.free.range))))),
  );
  return answerCard(
    "kind-versus",
    "Prepaid passes taken out",
    statusPill(x),
    `Now ${first} beats ${second}.`,
    [el("p", { class: "pp-sub" }, `${p.passShare} of ${second} players bought a pass.`), table, el("p", { class: "pp-key" }, "The small numbers are likely ranges."), el("p", { class: "pp-key" }, "Where they overlap, it's too close to call.")],
    storyLine({ and: "a prepaid pass counts as paying", but: "it counts even if they've quit", so: "check how they paid, then pick" }),
  );
}

const rangeText = (range: string, who: string) => `Likely range for ${who}: ${range}.`;

function renderAnswer(x: ExecutiveSummary, spec: QuerySpec): HTMLElement {
  let visual: Child[];
  const ranged = x.people.find((p) => p.range);
  if ((x.kind === "compare" || x.kind === "single") && x.people.length) visual = [el("p", { class: "pp-sub" }, x.perTen), peopleRows(x), ranged && el("p", { class: "pp-key" }, x.kind === "single" ? `Likely range: ${ranged.range}.` : rangeText(ranged.range, ranged.label)), othersLine(x, spec)];
  else if (x.kind === "early") visual = [earlyVisual(x)];
  else visual = [el("div", { class: "facts" }, ...x.facts.map((f) => el("div", { class: "fact" }, el("span", { class: "fact-v" }, f.value), el("span", { class: "fact-l" }, f.label), el("span", { class: "fact-n" }, f.note)))), rankChart(x)];
  return answerCard(`kind-${x.kind}`, x.definition, statusPill(x), x.headline, visual, storyLine(x.frame));
}

/** The first two parts of the evidence, what holds up and what's unknown, then what to do about it. The same for every answer. */
function renderFrame(left: { title: string; body: Child[] }, right: { title: string; body: Child[] }, steps: Frame["steps"]): HTMLElement[] {
  const part = (c: { title: string; body: Child[] }, cls: string) => el("section", { class: `band ${cls}`, "aria-label": c.title }, el("h3", {}, c.title), ...c.body);
  return [
    el("div", { class: "bands" }, part(left, "keep"), part(right, "test")),
    el("div", { class: "steps-wrap" }, el("h3", { class: "steps-h" }, "What to do next"), el("ol", { class: "steps3" }, ...steps.map((s) => el("li", { class: "stepc" }, el("details", { class: "mini" }, el("summary", {}, s.title), el("p", {}, s.detail)))))),
  ];
}
const cardBody = (c: Frame["left"], withNote = true): Child[] => [
  el("p", { class: "band-lead" }, c.lead),
  c.proofs?.length ? el("div", { class: "proof" }, ...c.proofs.map((p) => el("div", {}, el("b", {}, p.value), p.label))) : null,
  withNote && c.note ? el("p", { class: "band-note" }, c.note) : null,
];

function renderIndicators(x: ExecutiveSummary): Child[] {
  return [
    el(
      "ul",
      { class: "indicators" },
      ...x.indicators.map((i) => el("li", { class: `ind ${i.level}` }, el("span", { class: "ind-t" }, i.title), el("span", { class: "ind-v" }, i.value), el("span", { class: "ind-d" }, i.detail), el("span", { class: "sr" }, ` (${LEVEL_WORD[i.level]})`))),
    ),
    el("p", { class: "next" }, el("strong", {}, "Next decision. "), x.nextDecision),
  ];
}

/** Every caution as a visible line. Only the reason it matters is folded. */
function renderContext(x: ExecutiveSummary): HTMLElement | null {
  if (!x.context.length) return null;
  const item = (c: ContextItem) =>
    el("li", { class: `ctx ${c.level}` }, el("span", { class: "ctx-s" }, c.statement), el("details", { class: "mini" }, el("summary", {}, "Why this matters", el("span", { class: "sr" }, `: ${c.title}`)), el("p", {}, c.why)));
  return el("details", { class: "mini cautions", id: "context" }, el("summary", {}, x.context.length === 1 ? "One caution" : `${x.context.length} cautions`), el("ul", { class: "ctx-list" }, ...x.context.map(item)));
}

const METHOD_NOTE =
  "Rates are ratios of counts: players active (or paying) at the day, divided by players at least that old on the data date, within the group and filters shown. Ranges are 95% Wilson score intervals from each row's own counts, treating players as independent. They are not a test of the difference between groups, are not corrected for comparing several groups at once, and do not adjust for who joined. They show sampling noise, not cause.";

function renderEvidence(plan: Extract<PlanResult, { status: "ok" }>, spec: QuerySpec, r: QueryResult, outcome: ExecutionOutcome, x: ExecutiveSummary): HTMLElement {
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
  const warnings = outcome.checks.filter((c) => c.status !== "pass").length;
  return el(
    "div",
    { id: "evidence", class: "parts" },
    part("part-sql", "See the SQL", "", sqlBox(r.sql)),
    part("part-table", "See the full table", `${r.rows.length} ${r.rows.length === 1 ? "row" : "rows"}`, renderTable(r)),
    part("part-checks", "What was checked", warnings ? `${outcome.checks.length} checks, ${warnings} ${warnings === 1 ? "warning" : "warnings"}` : `${outcome.checks.length} checks`, renderChecks(outcome.checks)),
    part("part-weight", "How far to trust it", "", ...renderIndicators(x), ...(x.strengthen.length ? [el("h3", {}, "To act on this, you would also want"), list(x.strengthen)] : [])),
    compTables.length > 0 && part("part-mix", "Who is in each group", "", ...compTables),
    part("part-method", "How it was worked out", "",
      el("h3", {}, "How I read your question"),
      list(plan.interpretation),
      el("p", { class: "assume" }, plan.assumptions.join(" ")),
      el("h3", {}, "Governed definitions"),
      renderLineage(r),
      el("h3", {}, `Method · scanned ${r.rowsScanned.toLocaleString("en-US")} ${registry.dataset.rowLabel}, ${r.rowsMatched.toLocaleString("en-US")} matched`),
      el("p", {}, METHOD_NOTE)),
    auditCard(),
  );
}

/** Every channel, both ways, under the comparison. The switch goes in the address without adding a step to Back. */
function everyChannel(): HTMLElement {
  const flip = (freeOnly: boolean, summary: string) => {
    statusEl.textContent = summary;
    if (route.kind !== "question") return;
    const { freeOnly: _, ...rest } = route;
    route = { ...rest, ...(freeOnly && { freeOnly }) };
    history.replaceState(null, "", location.pathname + location.search + encodeRoute(route));
  };
  return playPayPicture((freeOnly) => bothMeasures(rows, registry, freeOnly), route.kind === "question" && !!route.freeOnly, flip);
}

/** Who stays or who pays, for every channel and every player: the answers that end with "find the cost". */
const asksForCost = (spec: QuerySpec) => spec.metrics.length === 1 && [PLAYING, PAYING, "retention_d30"].includes(spec.metrics[0]!) && spec.dimensions.join() === "channel" && !spec.filters.length;

/** Uses the rates in the result on screen, so the evidence below covers them. */
function whatItCosts(spec: QuerySpec, r: QueryResult): HTMLElement {
  const metric = spec.metrics[0]!;
  return costPicture(plainName(registry.byId.get(metric)!).toLowerCase(), (costs) => costPerKept(r.rows, metric, costs), (summary) => { statusEl.textContent = summary; });
}

const DIG_LABEL = "See the evidence";

function renderExecutive(plan: Extract<PlanResult, { status: "ok" }>, spec: QuerySpec, outcome: ExecutionOutcome, brief: DecisionBrief): HTMLElement[] {
  const r = outcome.result!;
  const x = buildExecutive(spec, r, brief, registry, rows);
  const context = renderContext(x);
  const dig = remembered(
    "dig",
    { class: "dig" },
    el("summary", { class: "dig-btn" }, DIG_LABEL),
    el(
      "div",
      { class: "dig-body" },
      state.comparison && el("p", { class: "scope-note" }, `This evidence covers ${thisHalf()}`),
      state.passFree && el("p", { class: "scope-note" }, "This evidence covers free players only."),
      ...renderFrame({ title: x.frame.left.title, body: cardBody(x.frame.left) }, { title: x.frame.right.title, body: [...cardBody(x.frame.right, !x.openNoteRepeats), context] }, x.frame.steps),
      renderEvidence(plan, spec, r, outcome, x),
    ),
  );
  const answer = state.passFree ? renderPassFree(x, state.passFree) : state.comparison ? renderComparison(x, state.comparison) : renderAnswer(x, spec);
  if (state.comparison) return [answer, everyChannel(), dig];
  return asksForCost(spec) ? [answer, whatItCosts(spec, r), dig] : [answer, dig];
}

/** The three limits in the record (`dontKnow`), said short. */
const UNKNOWN = [["What caused it.", "Nothing here says who saw an offer."], ["What would have happened anyway.", "Nobody was held back to compare."], ["Whether it paid off.", "Cost and revenue aren't in this data."]] as const;

function renderCausalExecutive(c: CausalResponse): HTMLElement[] {
  const s = c.summary;
  const numbers = [
    { v: s.event.value, l: s.event.label, n: "" },
    ...(s.previous ? [{ v: s.previous.value, l: s.previous.label, n: "" }] : []),
    ...(s.change ? [{ v: s.change, l: "Change", n: "" }] : []),
  ];
  const pill = el("span", { class: "pill-status warn" }, el("span", { "aria-hidden": "true" }, "?"), "Cause not established");
  const answer = answerCard("kind-causal", `Sign-ups from ${s.scope}`, pill, "We know what changed, not why.", [el("div", { class: "facts" }, ...numbers.map((f) => el("div", { class: "fact" }, el("span", { class: "fact-v" }, f.v), el("span", { class: "fact-l" }, f.l), f.n && el("span", { class: "fact-n" }, f.n)))), c.change && el("p", { class: "pp-key", id: "place" }, c.change.placeText), state.months && monthsPicture(state.months, c.event)], storyLine(c.frame));
  const dig = remembered(
    "dig",
    { class: "dig" },
    el("summary", { class: "dig-btn" }, DIG_LABEL),
    el(
      "div",
      { class: "dig-body", id: "causal" },
      el("h3", { class: "clues-h" }, "What we can check"),
      el("ul", { class: "clues" }, ...c.canExamine.map(({ clue }) => el("li", {}, el("h4", {}, clue.ask), el("p", { class: "clue-n" }, clue.from && el("span", {}, `${clue.from} `), clue.from && el("span", { "aria-hidden": "true" }, "→ "), clue.from && el("span", { class: "sr" }, "to "), el("b", {}, clue.to)), el("p", { class: "clue-of" }, clue.of), el("p", {}, clue.answer)))),
      el("section", { class: "settle", "aria-labelledby": "settle-h" }, el("h3", { id: "settle-h" }, "What would settle it"), el("p", {}, "Keep the next offer from some people."), el("p", {}, "Pick them at random, then compare.")),
      el(
        "div",
        { id: "evidence", class: "parts" },
        part("part-sql", "See the SQL", `${c.canExamine.length} ${c.canExamine.length === 1 ? "query" : "queries"}`, ...c.canExamine.flatMap((e) => [el("h3", {}, e.clue.ask), sqlBox(e.sql)])),
        part("part-unknown", "What we don't know", "", el("ul", { class: "short" }, ...UNKNOWN.map(([what, why]) => el("li", {}, el("strong", {}, what), el("span", { class: "line" }, why))))),
        auditCard(),
      ),
    ),
  );
  return [answer, dig];
}

/** A question that wasn't run: the reason in full, the nearest thing that can run, and the check that stopped it one press away. */
function renderBlocked(spec: QuerySpec, outcome: ExecutionOutcome): HTMLElement[] {
  const fails = outcome.checks.filter((c) => c.status === "fail");
  const draftOnly = fails.length === 1 && fails[0]!.code === "V007";
  const metric = registry.byId.get(spec.metrics[0]!);
  const blockedDims = spec.dimensions.filter((d) => metric?.blockedDimensions?.[d]);
  const { headline, reason } = blockedReason(spec, outcome.checks, registry);
  const actions: HTMLElement[] = [];
  const rerun = (change: { draft?: true; without?: string[] }) => () => { if (route.kind !== "start") go({ ...route, ...change }); };
  if (draftOnly) actions.push(el("button", { class: "btn secondary", type: "button", onclick: rerun({ draft: true }) }, "Run the draft anyway"));
  if (blockedDims.length) actions.push(el("button", { class: "btn secondary", type: "button", onclick: rerun({ without: blockedDims }) }, `Run it without ${blockedDims.map((d) => registry.dimensions[d]!.label.toLowerCase()).join(" and ")}`));
  const cut = `${metric ? plainName(metric) : "No number chosen"}${spec.dimensions.length ? " · by " + spec.dimensions.map((d) => registry.dimensions[d]?.label.toLowerCase()).join(" and ") : ""}`;
  const pill = el("span", { class: "pill-status warn" }, el("span", { "aria-hidden": "true" }, "✕"), "Not calculated");
  return [
    answerCard("kind-blocked", cut, pill, headline, [el("p", { class: "why-not" }, reason)], actions.length ? el("div", { class: "actions" }, ...actions) : el("span", {})),
    el("details", { class: "mini stopped" }, el("summary", {}, "See the check that stopped it"), renderChecks(fails)),
  ];
}

/** No answer, one plain sentence on why, and questions close to it that do work. */
function renderRefused(reason: string, questions: string[]): HTMLElement[] {
  const pill = el("span", { class: "pill-status warn" }, el("span", { "aria-hidden": "true" }, "✕"), "No guess made");
  const [first, ...others] = questions;
  return [
    answerCard("kind-refused", "Not answered", pill, "I can't answer that one.", [], el("p", { class: "why-not" }, reason)),
    el(
      "div",
      { class: "nextq" },
      el("p", {}, "These I can answer:"),
      el("div", { class: "ends stacked" }, el("button", { class: "btn lead", type: "button", id: "next-question", onclick: () => ask(first!) }, first!), ...others.map((q) => el("button", { class: "btn another", type: "button", onclick: () => ask(q) }, q))),
    ),
  ];
}

function renderClarification(p: { draft: Draft; clarification: Clarification }): HTMLElement {
  const c = p.clarification;
  const options = c.options.map((o) => {
    const [first = "", ...rest] = o.plain.split(/(?<=\.) /);
    return el("button", { class: "option", type: "button", "data-metric": o.metricId, onclick: () => { if (route.kind === "question") go({ ...route, meaning: o.metricId }); } }, el("strong", {}, first), el("span", { class: "plain-def" }, rest.join(" ")));
  });
  statusEl.textContent = `This question needs a definition. ${c.prompt}`;
  return el("div", { class: "card", id: "clarify" }, el("h2", { id: "clarify-h" }, c.prompt), el("p", { class: "do" }, "Pick one. It can change the winner."), el("div", { class: "choices", role: "group", "aria-labelledby": "clarify-h" }, ...options));
}

/** Opens the question box, ready to type in. */
function moreQuestions() {
  const more = document.querySelector<HTMLDetailsElement>("details.more")!;
  more.open = true;
  more.scrollIntoView?.({ block: "start" });
  input.focus({ preventScroll: true });
}

/** The path steps already on screen this visit. Kept in memory only, so a reload simply offers the path again. */
const seen = new Set<"meanings" | "cause">();

/**
 * The next yellow button. After "who sticks around, by channel" it is always the other meaning of the same question,
 * because that is where the winner changes. After that, the same result without the prepaid passes, which is why it
 * changes, and then the cause question.
 */
function nextStep(): { lead: string; question: string; label?: string } | undefined {
  const { spec, comparison, causal, passFree } = state;
  if (comparison || passFree) seen.add("meanings");
  if (causal && state.question === CAUSE.question) seen.add("cause");
  const metric = spec?.metrics[0];
  const byChannel = state.outcome?.result && spec!.metrics.length === 1 && spec!.dimensions.join() === "channel" && !spec!.filters.length;
  if (!comparison && byChannel && registry.byId.get(metric!)?.maturity) return { lead: metric === "retention_d30" ? "Now ask who still pays:" : `Now ask who still ${metric === PLAYING ? "pays" : "plays"}:`, question: metric === PAYING ? STILL_PLAYING : STILL_PAYING };
  if (comparison && withoutPasses(rows, registry)) return { lead: "Now see why it changed:", question: PAYING_WITHOUT_PASSES, label: "Take out the prepaid passes" };
  if (!seen.has("meanings")) return { lead: "Try this one:", question: FIRST.question };
  if (!seen.has("cause")) return { lead: "Now try this one:", question: CAUSE.question };
  return undefined;
}

/** The end of the demo is never a dead end: the other two apps by the question each answers, then the way home. */
const OTHERS = [
  ["pf", "Why do people quit early?", "ProductFoundry", "https://jesseliebman.github.io/productfoundry-ai/"],
  ["ca", "Who knows the answer?", "Capability Atlas", "https://jesseliebman.github.io/capability-atlas/"],
] as const;
const onward = (): HTMLElement => el("section", { class: "onward", "aria-labelledby": "onward-h" }, el("h2", { id: "onward-h" }, "Try another app"),
  el("ul", {}, ...OTHERS.map(([c, ask, name, href]) => el("li", {}, el("a", { class: `go ${c}`, href }, el("strong", {}, ask), el("span", {}, name))))),
  el("p", {}, el("a", { id: "home", href: PORTFOLIO }, "Back to Jesse's site")));

/**
 * An answer and the one thing to do next. The next question comes straight after the answer, before the evidence, so a
 * phone shows it without scrolling. At the end of the path the evidence comes first and the ways on come last.
 */
function withNext([answer, ...evidence]: HTMLElement[]): HTMLElement[] {
  const next = nextStep();
  return next ? [answer!, renderNext(next), ...evidence] : [answer!, ...evidence, renderNext(next)];
}

function renderNext(next: ReturnType<typeof nextStep>): HTMLElement {
  return next
    ? el("div", { class: "nextq" }, el("p", {}, next.lead), el("button", { class: "btn lead", type: "button", id: "next-question", onclick: () => ask(next.question) }, next.label ?? next.question))
    : el("div", { class: "nextq" }, el("p", {}, "You've asked them all."), el("div", { class: "ends" }, el("a", { class: "btn lead", href: CASE_STUDY }, "How I built this"), el("button", { class: "btn another", type: "button", id: "another", onclick: moreQuestions }, "Try another")), onward());
}

function renderResults() {
  resultsHost.replaceChildren();
  statusEl.textContent = "";
  const { plan, outcome, spec } = state;
  // One thing at a time: the opening questions step aside once there is something to read.
  opening.hidden = !!plan;
  document.body.classList.toggle("start", !plan);
  if (!plan) return;
  resultsHost.append(el("div", { class: "asked" }, el("p", {}, state.question), el("button", { class: "btn secondary", type: "button", id: "over", onclick: () => go({ kind: "start" }) }, "Start over")));

  if (state.pending) {
    resultsHost.append(renderClarification(state.pending));
    return;
  }

  if (plan.status === "causal") {
    if (state.causal) {
      statusEl.textContent = "Causal question. This is what we know, what we don't, what would establish causality, and what we can examine now.";
      resultsHost.append(...withNext(renderCausalExecutive(state.causal)));
    } else {
      statusEl.textContent = "Not answered: " + plan.reason;
      resultsHost.append(...renderRefused(plan.reason ?? "", nearestCauseQuestions(plan.filters)));
    }
    return;
  }

  if (plan.status === "refused") {
    statusEl.textContent = "Not answered: " + plan.reason;
    resultsHost.append(...renderRefused(plan.reason, plan.suggestions));
    return;
  }

  if (plan.status !== "ok" || !outcome || !spec) return;
  const count = (s: Check["status"]) => outcome.checks.filter((c) => c.status === s).length;
  const warns = count("warn"), fails = count("fail"), passes = count("pass");
  const summary = fails
    ? `Blocked: ${fails} check${fails > 1 ? "s" : ""} failed. No result was produced.`
    : warns
      ? `Result with caution: ${passes} passed, ${warns} warning${warns > 1 ? "s" : ""}`
      : `Trusted result: all ${passes} checks passed`;
  statusEl.textContent = outcome.result ? `${summary}. ${outcome.result.rows.length} row${outcome.result.rows.length === 1 ? "" : "s"} returned.` : summary;
  resultsHost.append(...withNext(outcome.result ? renderExecutive(plan, spec, outcome, state.brief!) : renderBlocked(spec, outcome)));
}

/* ---------- sidebar: examples, manual builder, registry ---------- */
function exampleButton(ex: (typeof EXAMPLES)[number], chip: boolean): HTMLElement {
  return el("button", { class: chip ? "example chip" : "example", type: "button", onclick: () => ask(ex.question) }, el("span", { class: "q" }, ex.question), chip ? null : el("span", { class: "n" }, ex.note));
}
function buildChips(): HTMLElement {
  const [first, ...others] = [FIRST, CAUSE].map((ex) => exampleButton(ex, true));
  first!.classList.add("lead");
  return el("div", { class: "chips", role: "group", "aria-label": "Questions to start with" }, first!, ...others);
}
function buildMore(form: HTMLElement): HTMLElement {
  return el(
    "details",
    { class: "more", ontoggle: (e) => { const d = e.currentTarget as HTMLDetailsElement; if (d.open) d.scrollIntoView?.({ block: "start" }); } },
    el("summary", {}, "Ask your own question"),
    el("div", { class: "more-body" }, form, el("ul", { class: "examples" }, ...EXAMPLES.map((ex) => el("li", {}, exampleButton(ex, false)))), el("details", { class: "panel card", id: "analysts" }, el("summary", {}, "For analysts"), buildManual(), buildRegistry())),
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
        go({ kind: "manual", metrics, by: [d1.value, d2.value].filter(Boolean), ...(fDim.value && fVal.value && { only: { dimension: fDim.value, value: fVal.value } }) });
      },
    },
    "Run query",
  );
  return el(
    "div",
    { class: "builder" },
    el("h3", {}, "Build a query manually"),
    el("fieldset", {}, el("legend", {}, "Metrics"), ...metricBoxes),
    el("fieldset", {}, el("legend", {}, "Group by"), d1, el("div", { style: "height:6px" }), d2),
    el("fieldset", {}, el("legend", {}, "Filter"), fDim, el("div", { style: "height:6px" }), fVal),
    run,
  );
}

function buildRegistry(): HTMLElement {
  return el(
    "details",
    { class: "panel registry" },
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
  );
}

/** The opening questions, the way a visitor first sees them. */
let opening: HTMLElement;

/* ---------- boot ---------- */
function mount() {
  input = el("input", { type: "text", id: "q", placeholder: "Type a question", "aria-label": "Ask a question about the data", autocomplete: "off", maxlength: String(MAX_QUESTION) });
  const form = el("form", { class: "ask", onsubmit: (e) => { e.preventDefault(); ask(input.value.trim() || FIRST.question); } }, input, el("button", { class: "btn", type: "submit" }, "Get an answer"));

  const header = el(
    "header",
    { class: "top" },
    el("p", { class: "earlier" }, "An earlier version. ", el("a", { href: "../#step=stay" }, "See the current one")),
    el(
      "div",
      { class: "top-inner" },
      el("div", { class: "brand" }, el("h1", {}, "QueryForge")),
      el("p", { class: "made-up" }, "Moosetail Media is made up."), el("a", { href: PORTFOLIO }, "← Jesse's site"),
      el("p", { class: "byline", id: "byline" }, "A demo by Jesse Liebman. It shows how the answer changes with what you mean. ", el("a", { href: CASE_STUDY }, "How I made it")),
    ),
  );

  opening = el("div", { class: "askbox" }, el("h2", { tabindex: "-1" }, "Which players ", el("mark", {}, "stay?")), el("p", { class: "setup" }, ...lines("Moosetail Media makes a space dog game.", "A cartoon, a movie and ads bring players.", "Some leave within a week.")), el("p", { class: "do" }, "Press one to start:"), buildChips());
  const main = el("main", { id: "main", tabindex: "-1", class: "single" }, opening, statusEl, resultsHost, buildMore(form));
  const footer = el("footer", {}, ...lines("All data is synthetic.", "No employer data or code.", "It's rule-based, not an LLM.", "Nothing you type is sent anywhere.", "But a link you share shows your question."));

  app.replaceChildren(header, main, footer);

  // The skip link would replace the question in the address with "#main", so it moves focus without touching it.
  document.querySelector<HTMLAnchorElement>('a.skip[href="#main"]')?.addEventListener("click", (e) => { e.preventDefault(); main.focus(); });
  // Back, Forward and an address edited by hand.
  window.addEventListener("popstate", () => { show(decodeRoute(location.hash)); land(); });
  history.scrollRestoration = "manual";
  const first = decodeRoute(location.hash);
  // Anything after "#" that isn't ours is dropped, so the address always matches the screen.
  if (first.kind === "start" && location.hash) history.replaceState(null, "", location.pathname + location.search);
  show(first);
}

const app = document.getElementById("app") as HTMLElement;
mount();
