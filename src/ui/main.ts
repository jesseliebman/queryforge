import "./styles.css";
import { build } from "../core/build";
import { buildBrief } from "../core/brief";
import { linkOf, table } from "../core/connect";
import { span } from "../core/dates";
import type { Sheet } from "../core/desk";
import { type FileIn, type FileTable, filesFor, makeFile, recognize, takeFile } from "../core/files";
import { type Intake, intake } from "../core/intake";
import { type Ledger, strays, whole } from "../core/ledger";
import { land, MISTAKES } from "../core/inbox";
import { isPrivate, privateIn, sourcesOf } from "../core/share";
import { badColumn, halfFile, lastWeek, lateSource, oddDay } from "../core/trials";
import type { Check, Choice, Compare, Kit, Launch, Meaning, Report, Results, Unanswerable } from "../core/types";
import { BLIND, causes, draftEmail } from "../core/email";
import { KITS } from "../launches";
import { type Child, el } from "./dom";
import { drillView, gridTable, type Num } from "./drill";
import { type Box, filesScreen, landedFiles, sendScreen, TASK } from "./partner";
import { button, checkList, download, openBox, peek, row, sheetTable, title, who } from "./parts";
import { type Asked, decodeRoute, encodeRoute, isFront, outputs, type Place, type Route, type Step, stepsOf } from "./route";
import { loadDesk, sideDesk } from "./sql";

const NAMES: Record<Place, string> = { answer: "The answer", sources: "By source", stay: "Who stays", ask: "Ask", connect: "Connect", copy: "Copy", run: "Run", check: "Check", report: "Report" };
/** A partner's report has two steps of its own. */
const nameOf = (s: Place) => (launch.partner ? (s === "check" ? "Files" : "Send") : NAMES[s]);
const ON: Record<Meaning, string> = { visitor: "visitor id", click: "click id", subscriber: "subscriber id", day: "day", store: "store", campaign: "campaign", channel: "channel", country: "country", device: "device", page: "page", network: "network" };

/** Everything after the copy step belongs to one run. A new run id clears it. Files somebody sent don't depend on the queries, so they last as long as the launch. */
const state = { kitId: "", runId: "", typed: "", sheet: null as Sheet | null, file: null as Intake | null, files: {} as Record<string, FileIn>, choices: {} as Record<string, Choice>, shortcut: false, lead: "", /** The way of counting on show, for each place the picture is drawn. */ ways: {} as Record<string, string>, /** The result came from the queries as written, not from something typed. */ asWritten: false, /** The bad file a visitor chose, if any. */ tried: "", /** The furthest step this run has reached, so people can go back and forth. */ far: 0, /** The follow-up that was just added. */ added: "", /** The files that landed for a partner's report. */ box: null as Box | null };
/** Reports a visitor has opened. Once it's all of them, the demo is over and says so. */
const seen = new Set<string>();
let route: Route = decodeRoute(location.hash, KITS);
let launch: Launch = route.kit.launch;
const run = () => build(launch, route.add);
const sent = () => filesFor(launch, route.add);
const fileText = (t: FileTable) => makeFile(t, route.kit.data()[t.name]!, launch.window);
const results = (): Results => ({ ...state.file?.results, ...Object.fromEntries(sent().map((t) => [t.name, state.files[t.name]?.rows ?? []])) });
/** Whether everything the report needs has been handed over and passed. */
const handed = () => { const all: (Intake | FileIn | null | undefined)[] = [state.file, ...sent().map((t) => state.files[t.name])]; return { failed: all.some((x) => x?.ok === false), ready: all.every((x) => x?.ok) }; };

const PORTFOLIO = "https://jesseliebman.github.io/jesse-liebman-portfolio/";
/** The other two apps, by the question each one answers. */
const APPS = [["What does our best ad say?", "ProductFoundry", "https://jesseliebman.github.io/productfoundry-ai/", "pf"], ["What does your team do?", "Capability Atlas", "https://jesseliebman.github.io/capability-atlas/", "ca"]] as const;
const app = document.getElementById("app")!;
const live = el("p", { role: "status", class: "sr", "aria-live": "polite" });
/* The frame, the same on every step and in every app: the header, the step list, and one bar with Back and Next. */
const CASE = `${PORTFOLIO}case-studies/queryforge/`;
const nav = el("ol", { class: "progress" });
/** On a phone the count and the step's name are here, beside the numbers. On a wide screen the name is on the step itself, and the count is in the bar. */
const now = el("p", { class: "now" }), count = el("p", { class: "count" }), hint = el("p", { class: "first-do" });
/** Whose demo this is, for somebody who came straight here. Only on the first screen, so it's read once. */
const by = el("p", { class: "by" }, "A demo by Jesse Liebman. It fits data together and says what can't be matched. ", el("a", { href: CASE }, "How I made it"));
const back = el("button", { type: "button", id: "back", class: "back", onclick: () => { if (route.asked) return go("stay", [], KITS[0]!); const steps = stepsOf(route.kit), at = steps.findIndex((s) => s === route.step); if (at > 0) go(steps[at - 1]!); else go("answer", [], KITS[0]!); } }, "Back");
const next = el("button", { type: "button", id: "next", class: "next", onclick: () => { const n = onward(); if (typeof n !== "string") n.go(); } });
const made = el("a", { id: "built", class: "back", href: CASE }, "How I made it");
const bar = el("nav", { class: "foot", "aria-label": "Back and next" }, back, el("div", { class: "where" }, count, hint), made, next);
const stage = el("section", { class: "stage", tabindex: "-1", "aria-label": "Current step" });
const say = (t: string) => { live.textContent = t; };
/** Whether there is a report to open: everything is in, and no check failed. */
const ready = () => handed().ready && !route.kit.report(results()).checks.some((c) => c.status === "fail");
const go = (step: Place, add = route.add, kit: Kit = route.kit, view = "", asked?: Asked) => {
  history.pushState(null, "", encodeRoute({ kit, step, add, view, ...(asked && { asked }) }, KITS) || location.pathname + location.search);
  void show();
};
/** A source a follow-up brings in stays out of sight until it's added. */
const shown = () => launch.tables.filter((t) => !t.with || route.add.includes(t.with));

/* ---------- the first screen ---------- */
/** The answer on the first screen comes from its own clean run, so nothing a visitor does to their file changes it, and it never touches theirs. */
let clean: Promise<{ ledger: Ledger; report: Report; checks: Check[] }> | null = null;
const cleanRun = () => (clean ??= (async () => {
  const kit = KITS[0]!, r = build(kit.launch, []), file = intake((await loadDesk(kit.launch, kit.data))(r.paste).csv, r);
  if (!file.ok) throw new Error(`A check stopped the report. ${file.checks.filter((c) => c.status === "fail").map((c) => c.label).join(". ")}.`);
  const made = kit.report(file.results);
  return { ...made, checks: [...file.checks, ...made.checks] };
})().catch((e: unknown) => { clean = null; throw e; }));
/** The players' screen brings its own data, so it only loads when somebody opens it. */
const stay = async () => (await import("./stay")).stayScreen({ asked: route.asked, ask: (a) => go("stay", [], KITS[0]!, "", a) });
/** A way to a place on the page that's a link, so it can be opened in a new tab. */
const link = (r: Route, text: string, cls: string) => el("a", { class: cls, href: encodeRoute(r, KITS), onclick: (e) => { e.preventDefault(); go(r.step, r.add, r.kit); } }, text);
/** The six steps from the start, with nothing handed over yet. */
function startOver(): void {
  Object.assign(state, { typed: "", sheet: null, file: null, asWritten: false, shortcut: false, tried: "", far: 0 });
  go("ask", [], KITS[0]!);
}
const refusal = (u: Unanswerable) => el("div", { class: "refusal" }, el("strong", {}, "This data can't answer that."), el("p", {}, u.say));

async function front(): Promise<Child[]> {
  const { ledger, report, checks } = await cleanRun();
  const loud = checks.filter((c) => c.status !== "pass");
  if (checks.some((c) => c.status === "fail")) return [title("No report until this is fixed."), checkList(loud)];
  const c = report.compare!;
  if (route.step === "sources") return [
    title(c.finding),
    // It opens on the count that turns the order over. The other two are one press away.
    el("div", { class: "turned" }, compareWays(c, ledger, num, c.ways.at(-1)!.id, true)),
    who(["rule", "worked out every number"]),
  ];
  const [a, b] = report.panels, pair = [...new Set([...report.panels.map((p) => p.bars[0]!.label), a!.bars[1]!.label])].slice(0, 2), no = el("div", { "aria-live": "polite" }), refuse = launch.cannot[0]!;
  const max = Math.max(...[a!, b!].flatMap((p) => p.bars.map((x) => ledger.get(x.entry).value)));
  // Only the stores that lead, both of them in both pictures, and each keeps its color.
  const picture = (p: Report["panels"][number]) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.bars.filter((x) => pair.includes(x.label)).map((x) => {
    const bar = el("span", { class: "bar" });
    bar.style.width = `${(ledger.get(x.entry).value / max) * 100}%`;
    return el("li", { class: `store-${pair.indexOf(x.label)}` }, el("span", { class: "bar-name" }, x.label), el("span", { class: "track", "aria-hidden": "true" }, bar), num(ledger, x.entry));
  })));
  const pilot = KITS.find((k) => k.launch.partner)!;
  return [el("div", { class: "two" },
    el("section", { class: "answer", "aria-labelledby": "answer-h" },
      el("p", { class: "label" }, route.kit.words.question),
      Object.assign(title(report.headline), { id: "answer-h" }),
      el("p", { class: "what" }, route.kit.words.answer!),
      loud.length ? checkList(loud) : null,
      picture(a!), picture(b!),
      el("p", { class: "voice" }, report.might),
      el("div", { class: "asking" },
        button(refuse.ask, () => no.replaceChildren(refusal(refuse)), "btn secondary"), no,
        link({ kit: route.kit, step: "sources", add: [] }, c.title, "btn secondary")),
      who(["ai", "wrote the queries ahead of time"], ["rule", "checked them and did the math"]),
      el("p", {}, link({ kit: route.kit, step: "report", add: [] }, "Read the full report, with every store", "plain-link"))),
    el("div", { class: "beside" }, el("section", { class: "task", "aria-labelledby": "task-h" },
      el("p", { class: "label" }, `Your turn: ${pilot.words.name.charAt(0).toLowerCase()}${pilot.words.name.slice(1)}`),
      Object.assign(title(TASK), { id: "task-h" }),
      el("p", { class: "what" }, pilot.words.problem),
      el("ul", { class: "pages" }, ...landedFiles(filesFor(pilot.launch, [])).map((f) => el("li", {}, el("span", { class: "chip" }, f.format), " ", f.label))),
      link({ kit: pilot, step: stepsOf(pilot)[0]!, add: [] }, "Find the wrong file", "btn")),
    el("section", { class: "third", "aria-labelledby": "players-h" },
      el("p", { class: "label" }, "Another question, another game"),
      Object.assign(title("Which players stay?"), { id: "players-h" }),
      el("p", { class: "what" }, "The winner changes with what “stay” means. You can type your own question too."),
      link({ kit: KITS[0]!, step: "stay", add: [] }, "See who stays", "btn"))))];
}

/* ---------- the six steps ---------- */
function ask(): Child[] {
  const no = el("div", { "aria-live": "polite" });
  const refuse = launch.cannot[0]!;
  return [
    title(route.kit.words.question),
    el("p", { class: "lede" }, route.kit.words.problem),
    who(["ai", "wrote the queries ahead of time"], ["rule", "checks them"], ["person", "runs them and decides what to send"]),
    row(button(refuse.ask, () => no.replaceChildren(refusal(refuse)), "btn secondary")),
    no,
  ];
}

function connect(): Child[] {
  const names = shown().map((t) => t.name);
  const pairs = launch.pairs.filter((p) => names.includes(p.a) && names.includes(p.b)).map((p) => ({ p, l: linkOf(launch, p) }));
  const group = (kind: "joins" | "totals", heading: string) =>
    el("section", { class: `link ${kind}` }, el("h3", {}, heading),
      el("ul", {}, ...pairs.filter((x) => x.l.kind === kind).map(({ p, l }) =>
        el("li", {}, el("strong", {}, `${table(launch, p.a).label} + ${table(launch, p.b).label}`), el("span", { class: "on" }, `Shared: ${l.on.map((m) => ON[m]).join(", ")}`)))));
  return [
    title(route.kit.words.connect),
    who(["rule", "sorts these by the columns they share"]),
    el("div", { class: "links" },
      group("joins", "Joins exactly"),
      group("totals", "Only lines up in total"),
      el("section", { class: "link none" }, el("h3", {}, "Can't be connected"),
        el("ul", {}, ...launch.cannot.map((u) => el("li", {}, el("strong", {}, u.ask), el("span", { class: "why" }, u.say)))))),
    el("details", { class: "more" }, el("summary", {}, `The ${shown().length} places the data comes from`),
      sheetTable(["Source", "What one row is", "Comes from"], shown().map((t) => [t.label, t.grain, t.file ? `${t.from} (${t.file.format.toUpperCase()} file)` : t.from]), "Data sources")),
  ];
}

function copy(): Child[] {
  const r = run();
  const added = launch.followUps.filter((f) => route.add.includes(f.id));
  const more = added.reduce((n, f) => n + f.queries.length, 0);
  const note = el("p", { class: "hint", "aria-live": "polite" });
  const { ask: badAsk, query: bad } = launch.trials.bad;
  const stopped = el("div", { "aria-live": "polite" });
  const tryBad = () => stopped.replaceChildren(
    checkList(badColumn(launch, route.add).map((p, i) => ({ id: `bad${i}`, label: "Stopped before it got to you", status: "fail", detail: p.replace(`${bad.id}: `, "") }))),
    el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The query that was stopped" }, bad.sql));
  const byHand = () => navigator.clipboard.writeText(r.paste).then(() => { note.textContent = "Copied. You can paste it into the SQL tool on the next step."; }, () => { note.textContent = "Your browser didn't allow copying. You can still go on: the next step does it for you."; });
  return [
    title(more ? `${more === 1 ? "One more query" : `${more} more queries`}, and a new run.` : `${r.queries.length} queries, one paste.`),
    who(["ai", "wrote these ahead of time"], ["rule", "checked each one"]),
    more ? el("p", { class: "lede" }, "The run has a new stamp, so the last file can't be used by mistake.") : null,
    el("ul", { class: "queries" }, ...r.queries.map((q) => el("li", {}, el("span", { class: "tick", "aria-hidden": "true" }, "✓"), q.purpose, added.some((f) => f.queries.some((x) => x.id === q.id)) ? el("span", { class: "badge" }, "New") : null))),
    sent().length ? el("p", { class: "hint" }, `The rest arrives as ${sent().length === 1 ? "a file" : `${sent().length} files`}.`) : null,
    el("details", { class: "more" }, el("summary", {}, "See the SQL"), el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The SQL" }, r.paste), row(button("Copy the queries", () => void byHand(), "btn small secondary")), note),
    el("details", { class: "trials" }, el("summary", {}, el("h3", {}, "Try to break it")), el("p", { class: "hint" }, launch.trials.bad.hint), row(button(badAsk, tryBad, "btn secondary")), stopped),
  ];
}

/** The four things a person does by hand. One press does them here, one after the other, so each can be seen. */
const CHORES = ["Copies the queries", "Pastes them into the SQL tool", "Presses Run", "Downloads the result"];
let busy = false;
const pause = () => new Promise<void>((done) => { setTimeout(done, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 350); });
/** Set by the button on the step before, so the run starts as this step opens. */
let begin = false;
let startRun: () => Promise<void> = async () => {};
function runStep(): Child[] {
  const r = run();
  const box = el("textarea", { id: "sql", class: "sql", rows: "8", spellcheck: "false", placeholder: "Paste the queries here" });
  box.value = state.typed;
  box.addEventListener("input", () => { state.typed = box.value; });
  const out = el("div", { class: "desk-out" }), typed = el("div", { class: "desk-out" }), list = el("ol", { class: "chores" });
  const table = (s: Sheet): Child[] => [
    el("p", { class: "hint" }, `${s.rows.length.toLocaleString("en-US")} rows. Here are the first few.`),
    sheetTable(s.columns, s.rows.slice(0, 5).map((x) => x.map((c) => (c === null ? "" : String(c)))), "Query result"),
    row(button("Save a copy of the file", () => download("results.csv", s.csv, "text/csv"), "btn small secondary"))];
  const problem = (e: unknown) => el("p", { class: "problem", role: "alert" }, `The database said: ${e instanceof Error ? e.message : String(e)}`);
  const draw = (done: number) => {
    const got = [`${r.queries.length} queries, stamped ${r.id}.`, "All of them, in one go.", `${state.sheet?.rows.length.toLocaleString("en-US") ?? ""} rows came back.`, "results.csv is ready to hand back."];
    list.replaceChildren(...CHORES.map((c, i) => el("li", { class: i < done ? "done" : i === done && busy ? "doing" : "" }, el("span", { class: "mark", "aria-hidden": "true" }, i < done ? "✓" : String(i + 1)), el("div", {}, el("span", { class: "doers" }, el("span", {}, el("b", { class: "person" }, "A person"), ` ${c.charAt(0).toLowerCase()}${c.slice(1)}`)), i < done ? el("span", { class: "got" }, got[i]!) : null))));
  };
  startRun = async () => {
    const mine = turn;
    Object.assign(state, { sheet: null, file: null, asWritten: false, tried: "", typed: r.paste });
    busy = true; box.value = r.paste; out.replaceChildren(); typed.replaceChildren(); draw(0); paintFrame(); say("Running the queries for you.");
    try {
      const desk = await loadDesk(launch, route.kit.data);
      for (let i = 1; i <= CHORES.length; i++) {
        await pause();
        if (mine !== turn) return;
        if (i === 3) state.sheet = desk(r.paste);
        draw(i);
      }
      state.asWritten = true; busy = false;
      out.replaceChildren(...table(state.sheet!).filter((k): k is Node => !!k));
      paintFrame();
      say(`Copied, pasted, run and downloaded. ${state.sheet!.rows.length} rows came back.`);
      document.getElementById("next")!.focus({ preventScroll: true });
    } catch (e) {
      if (mine !== turn) return;
      busy = false; state.sheet = null; draw(0); out.replaceChildren(problem(e)); paintFrame();
    }
  };
  const own = async () => {
    if (busy) return;
    if (!box.value.trim()) { typed.replaceChildren(el("p", { class: "problem", role: "alert" }, "Paste the queries first.")); box.focus(); return; }
    typed.replaceChildren(el("p", { class: "hint" }, "Running…"));
    const mine = turn;
    Object.assign(state, { sheet: null, file: null, asWritten: false }); out.replaceChildren(); draw(0); paintFrame();
    try {
      const s = (await loadDesk(launch, route.kit.data))(box.value);
      if (mine !== turn) return;
      state.sheet = s;
      typed.replaceChildren(...table(s).filter((k): k is Node => !!k));
      say(`${s.rows.length} rows came back.`);
    } catch (e) { if (mine === turn) typed.replaceChildren(problem(e)); }
    paintFrame();
  };
  draw(state.asWritten ? CHORES.length : 0);
  if (state.sheet) (state.asWritten ? out : typed).replaceChildren(...table(state.sheet).filter((k): k is Node => !!k));
  return [
    title("Copy, paste, run, download."),
    el("p", { class: "lede" }, "One press does all four here. In real use a person does them, because QueryForge has no login to the database."),
    list, out,
    el("details", { class: "trials", open: !!state.sheet && !state.asWritten }, el("summary", {}, el("h3", {}, "Use the SQL tool yourself")),
      el("div", { class: "desk" }, el("label", { for: "sql" }, "SQL tool"), box,
        row(button("Run", () => void own()), button("Paste it for me", () => { box.value = state.typed = r.paste; say("Pasted."); }, "btn secondary"))),
      typed),
  ];
}

function check(): Child[] {
  const r = run(), files = sent();
  const out = el("div", {}), needs = el("ul", { class: "needs" });
  const render = () => {
    // Pressing a button in a row replaces that row, so the keyboard would lose its place.
    const lost = needs.contains(document.activeElement) || out.contains(document.activeElement);
    const h = handed(), mine = [state.file, ...files.map((t) => state.files[t.name])].flatMap((x) => x?.checks ?? []);
    const all = [...mine, ...(h.ready ? route.kit.report(results()).checks : [])], stopped = all.some((c) => c.status === "fail");
    const waiting = [...(state.file ? [] : ["the query result"]), ...files.filter((t) => !state.files[t.name]).map((t) => t.label)];
    const sheet = state.sheet;
    needs.replaceChildren(
      need("The query result", "CSV", state.file, sheet ? button("Use the file you just made", () => take(sheet.csv), "btn small") : button("Go back and run the queries", () => go("run"), "btn small"),
        () => { state.file = null; }, sheet ? () => peek("The query result", sheet.columns, sheet.rows.map((x) => x.map((c) => (c === null ? "" : String(c)))), () => download("results.csv", sheet.csv, "text/csv")) : null),
      ...files.map((t) => need(t.label, t.file.format.toUpperCase(), state.files[t.name], button(`Use ${t.file.name}`, () => take(fileText(t)), "btn small"),
        () => { delete state.files[t.name]; }, () => peek(t.label, t.file.heads, (state.files[t.name]?.rows.length ? state.files[t.name]! : takeFile(t, fileText(t), launch.window)).rows.map((x) => t.columns.map((c) => x[c.name]!)), () => download(t.file.name, fileText(t), t.file.format === "pdf" ? "application/pdf" : "text/csv")))));
    const fix = () => { if (state.file && state.sheet && (!state.file.ok || state.tried)) state.file = intake(state.sheet.csv, r); for (const t of files) if (state.files[t.name]?.ok === false) state.files[t.name] = takeFile(t, fileText(t), launch.window); state.tried = ""; render(); };
    const fixable = files.some((t) => state.files[t.name]?.ok === false) || !!state.sheet;
    const passed = all.filter((c) => c.status === "pass"), loud = all.filter((c) => c.status !== "pass").sort((a, b) => Number(b.status === "fail") - Number(a.status === "fail"));
    out.replaceChildren(...(state.tried ? [el("p", { class: "tried" }, el("strong", {}, `You tried: ${state.tried}.`))] : []),
      loud.length ? checkList(loud) : "",
      stopped ? el("div", {}, el("p", { class: "problem" }, "No report until this is fixed."), fixable ? row(button("Use the right file", fix)) : null)
        : h.ready ? (state.tried && state.sheet ? row(button("Use the right file", fix, "btn secondary")) : "")
        : all.length ? el("p", { class: "hint" }, `Still waiting for ${waiting.join(" and ")}.`) : "",
      passed.length ? el("details", { class: "more" }, el("summary", {}, `${passed.length} ${passed.length === 1 ? "check" : "checks"} passed`), checkList(passed)) : "");
    paintFrame();
    if (lost) (h.ready && !stopped ? document.getElementById("next") : out.querySelector<HTMLElement>(".btn") ?? needs.querySelector<HTMLElement>("li:not(.ok) .btn") ?? needs.querySelector<HTMLElement>(".btn"))?.focus({ preventScroll: h.ready && !stopped });
    if (all.length) say(stopped ? "A check stopped the report." : h.ready ? `${all.length} checks done. The report is ready.${loud.length ? ` Careful: ${loud.map((c) => c.label).join(". ")}.` : ""}` : `Still waiting for ${waiting.join(" and ")}.`);
  };
  /** One file. Whatever state it's in, it can be looked at, and once it's in it can be taken out again. */
  const need = (label: string, format: string, got: Intake | FileIn | null | undefined, use: HTMLElement, remove: () => void, look: (() => void) | null) =>
    el("li", { class: `need ${got ? (got.ok ? "ok" : "bad") : ""}` }, el("div", {}, el("strong", {}, label), " ", el("span", { class: "chip" }, format), got ? el("span", { class: "in" }, got.ok ? "✓ In" : "× Stopped") : null),
      row(got ? null : use, look ? el("button", { type: "button", class: "btn small secondary", "aria-label": `Look inside: ${label}`, onclick: look }, "Look inside") : null,
        got ? el("button", { type: "button", class: "btn small secondary", "aria-label": `Take it out: ${label}`, onclick: () => { remove(); state.tried = ""; render(); } }, "Take it out") : null));
  /** Any file, in any order. What's inside says which one it is. */
  const take = (text: string, tried = "") => {
    const t = recognize(files, text);
    if (t) state.files[t.name] = takeFile(t, text, launch.window); else state.file = intake(text, r);
    Object.assign(state, { shortcut: false, tried }); render();
  };
  const open = async (list: FileList | null | undefined) => { for (const f of list ?? []) { const b = await f.arrayBuffer(); take(new TextDecoder(f.name.endsWith(".pdf") || f.type === "application/pdf" ? "latin1" : "utf-8").decode(b)); } };
  // Each bad file is made for real, from the same queries and a real database.
  const trial = (label: string, make: () => Promise<string>) => button(label, () => {
    const mine = turn;
    make().then((text) => { if (mine === turn) { take(text, label.toLowerCase()); needs.scrollIntoView({ block: "nearest" }); } },
      (e: unknown) => { if (mine === turn) out.replaceChildren(el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e))); });
  }, "btn small secondary");
  const input = el("input", { type: "file", id: "file", accept: files.length ? ".csv,.pdf,text/csv,application/pdf" : ".csv,text/csv", multiple: files.length > 0, class: "sr" });
  input.addEventListener("change", () => { void open(input.files).then(() => { input.value = ""; }); });
  const zone = el("div", { class: "drop" }, el("p", {}, files.length ? "Or drop the files here, in any order." : "Or drop the file here."), el("label", { for: "file", class: "btn small secondary" }, files.length ? "Choose files" : "Choose a file"), input);
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); void open(e.dataTransfer?.files); });
  render();
  return [
    title(files.length ? "Bring everything back." : "Bring the file back."),
    who(["person", "hands it over"], ["rule", "checks it"]),
    el("p", { class: "lede" }, "The real tool watches for the download. A web page can't, so you hand it over."),
    needs, out, zone,
    el("details", { class: "trials", open: !!state.tried }, el("summary", {}, el("h3", {}, "Try to break it")), el("p", { class: "hint" }, "Hand it a bad file and see if it notices."), row(
      trial("Last week's file", async () => (await loadDesk(launch, route.kit.data))(lastWeek(launch, route.add).paste).csv),
      trial("Data that stops a day early", async () => (await sideDesk(launch, lateSource(launch, route.kit.data())))(r.paste).csv),
      trial("A download that stopped partway", async () => halfFile((await loadDesk(launch, route.kit.data))(r.paste).csv)),
      launch.trials.odd ? trial("A day with two extra zeros", async () => (await sideDesk(launch, oddDay(launch, route.kit.data())))(r.paste).csv) : null)),
  ];
}

/* ---------- the report ---------- */
function receipt(ledger: Ledger, id: string, when = `${launch.window.start} to ${launch.window.end}`): void {
  const e = ledger.get(id), files = launch.tables.filter((t) => t.file && e.from.includes(t.name)), inside = sourcesOf(launch, e).find((t) => t.internal);
  const queries = run().queries.filter((q) => e.from.includes(q.id));
  const box = el("dialog", { class: "receipt", "aria-labelledby": "receipt-h" },
    el("h2", { id: "receipt-h" }, `${e.label}: ${e.text}`),
    el("p", {}, e.formula, "."),
    e.working ? el("p", { class: "working" }, `${e.working} = ${e.text}`) : null,
    e.range ? el("p", {}, `Luck alone could put it anywhere from ${whole(e.range.low)} to ${whole(e.range.high)}, 19 times out of 20.`) : null,
    el("p", { class: "hint" }, `From ${[...files.map((t) => `${t.label} (${t.file!.name})`), ...queries.map((q) => q.purpose.charAt(0).toLowerCase() + q.purpose.slice(1))].join(" and ")}. Run ${state.runId}, ${when}. Every check on the file passed or is noted on the report.`),
    inside ? el("p", {}, el("strong", {}, "Stays inside. "), inside.internal!) : null,
    queries.length ? el("details", { class: "more" }, el("summary", {}, "See the SQL"), ...queries.map((q) => el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": q.purpose }, q.sql))) : null,
    row(button("Close", () => box.close())));
  openBox(box);
}

/** One question counted several ways. The same name keeps its color, so you can watch it move. */
function compareWays(c: Compare, ledger: Ledger, num: Num, /** The way to open on. */ first = c.ways[0]!.id, /** The heading above already says it, so this one is only read aloud. */ quiet = false): HTMLElement {
  const place = route.step;
  const picture = el("div", { class: "way" }), pick = el("div", { class: "ways", role: "group", "aria-label": "What to count" });
  const draw = (id: string, aloud = false) => {
    state.ways[place] = id;
    const w = c.ways.find((x) => x.id === id)!, bars = w.bars.map((b) => ({ ...b, e: ledger.get(b.entry) })), far = Math.max(...bars.map((b) => b.e.range?.high ?? b.e.value)), at = (v: number) => `${(v / far) * 100}%`;
    for (const b of pick.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.way === id));
    picture.replaceChildren(el("p", { class: "way-says" }, w.verdict), el("p", {}, w.then), el("ol", {}, ...bars.map((b) => {
      const bar = el("span", { class: "bar" }), luck = el("span", { class: "luck" });
      bar.style.width = at(b.e.value);
      if (b.e.range) { luck.style.left = at(b.e.range.low); luck.style.width = at(b.e.range.high - b.e.range.low); }
      return el("li", { class: b.label === c.follow ? "follow-me" : "" }, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar, b.e.range ? luck : null), num(ledger, b.entry));
    })));
    if (aloud) say(`${w.verdict} ${w.then}`);
  };
  pick.append(...c.ways.map((w) => el("button", { type: "button", class: "way-btn", "data-way": w.id, onclick: () => draw(w.id, true) }, w.label)));
  draw(c.ways.find((w) => w.id === state.ways[place])?.id ?? first);
  return el("section", { class: "compare", "aria-labelledby": "compare-h" }, el("h3", { id: "compare-h", class: quiet ? "sr" : "" }, c.title), pick, picture, el("p", { class: "hint" }, c.note));
}

function email(report: Report, ledger: Ledger): HTMLElement {
  if (!report.leads.some((l) => l.id === state.lead)) state.lead = "";
  const out = el("div", {});
  const [y0, m0, d0] = launch.window.start.split("-"), [, m1, d1] = launch.window.end.split("-");
  const allowed = ["100", y0!, m0!, d0!, m1!, d1!];
  const draft = () => {
    const { subject, body } = draftEmail(route.kit, report, state.lead);
    const text = el("textarea", { id: "email", rows: "13" });
    text.value = `Subject: ${subject}\n\n${body}`;
    const verdict = el("p", { class: "verdict", role: "status" });
    const test = () => {
      const bad = strays(text.value, ledger, allowed);
      const inside = launch.partner ? privateIn(launch, text.value, ledger) : [];
      const claims = causes(text.value), said = [inside.length ? `Not for ${launch.partner}: ${inside.map((e) => `${e.text} (${sourcesOf(launch, e).find((t) => t.internal)!.label.toLowerCase()})`).join(", ")}` : "", bad.length ? `Not in the report: ${bad.join(", ")}` : "", claims.length ? `The report can't show why something happened. Check: ${claims.join(", ")}` : ""].filter(Boolean);
      verdict.className = `verdict ${said.length ? "bad" : "good"}`;
      verdict.textContent = said.join(". ") || "Every number here is in the report.";
    };
    text.addEventListener("input", test);
    test();
    const copied = el("span", { class: "hint", role: "status" });
    out.replaceChildren(el("label", { for: "email" }, "Change anything you like."), text, verdict, el("p", { class: "hint" }, BLIND),
      row(button("Copy the email", () => void navigator.clipboard.writeText(text.value).then(() => { copied.textContent = "Copied."; }, () => { text.select(); copied.textContent = "Select and copy it yourself. Your browser didn't allow it."; }), "btn secondary"), copied),
      el("p", { class: "hint" }, "Nothing is sent from here."));
  };
  const options = report.leads.map((l) => {
    const input = el("input", { type: "radio", name: "lead", value: l.id });
    input.checked = l.id === state.lead;
    input.addEventListener("change", () => { state.lead = l.id; draft(); });
    return el("label", { class: "lead" }, input, l.label);
  });
  if (state.lead) draft();
  return el("section", { class: "email" }, el("h3", {}, "Draft the email"), who(["person", "picks what matters most and who gets it"], ["ai", "wrote the wording ahead of time"]), el("fieldset", {}, el("legend", { class: "sr" }, "What the email should lead with"), ...options), out);
}

const num: Num = (ledger, id, when) => { const e = ledger.get(id); return el("button", { type: "button", class: "number", "aria-label": `${e.label}: ${e.text}. See where it comes from`, onclick: () => receipt(ledger, id, when) }, e.text); };

type FollowUp = Launch["followUps"][number];
const withAdded = (f: FollowUp) => launch.followUps.map((x) => x.id).filter((x) => x === f.id || route.add.includes(x));
/** Adding a follow-up runs it and lands on its answer. */
function addIt(f: FollowUp): void {
  const next = withAdded(f);
  // A sent file doesn't need a new run, so what's already in stays in.
  for (const t of filesFor(launch, next)) state.files[t.name] ??= takeFile(t, fileText(t), launch.window);
  state.added = f.id;
  go("report", next, route.kit, f.opens ?? "");
}
/** What somebody might ask next, each on one line. Adding one runs it and comes straight back here. */
function more(ledger: Ledger, ...first: Child[]): HTMLElement {
  const n = sent().length;
  const line = (heading: string, ...kids: Child[]) => el("details", { class: "finding-row" }, el("summary", {}, el("h4", {}, heading)), ...kids);
  // One that opens its own version is a tab at the top instead.
  const asks = launch.followUps.filter((f) => !f.opens && !route.add.includes(f.id));
  // The report ends at what it can't say and its findings. What to do with it next is behind one line.
  return el("details", { class: "after" }, el("summary", {}, el("h3", {}, "More from this run")), ...first,
    asks.length ? el("section", { class: "asks" }, el("h3", {}, "If people ask for more"), ...asks.map((f) => line(f.ask, el("p", {}, f.definition), row(button(f.button, () => addIt(f), "btn small"))))) : null,
    // Done by hand first, so a team only builds what people turn out to need.
    el("section", { class: "asks" }, el("h3", {}, "Could this run by itself?"), el("p", {}, `It took one paste${n ? ` and ${n === 1 ? "one file" : `${n} files`} by hand` : ""}. This is what a team would need to build it.`),
      row(button("Download the build brief", () => download(`${launch.id}-build-brief.md`, buildBrief(route.kit, run(), route.add, ledger), "text/markdown"), "btn secondary"))));
}

/** The demo stops here. The other launch is offered until it's been seen, and then only the ways out are left. */
function ending(): HTMLElement {
  const left = KITS.find((k) => !seen.has(k.launch.id));
  return el("section", { class: "end" }, el("h3", {}, left ? "That's the whole run." : "That's the whole demo."),
    left ? row(button(`See ${left.words.name.toLowerCase()}`, () => (left.launch.partner ? go(stepsOf(left)[0]!, [], left) : startOver()))) : null,
    el("p", {}, left ? "Or try another app:" : "Try another app:"),
    el("ul", {}, ...APPS.map(([ask, name, href, mark]) => el("li", {}, el("a", { class: `onward ${mark}`, href }, el("strong", {}, ask), " ", el("span", {}, name))))),
    el("p", { class: "no-print" }, "Or ask another question here: ", link({ kit: KITS[0]!, step: "stay", add: [] }, "Which players stay?", "")));
}

function reportStep(): Child[] {
  const data = results(), { ledger, report, checks } = route.kit.report(data);
  if (launch.partner) {
    seen.add(launch.id);
    const inside = route.kit.outputs.find((o) => o.drill)!;
    return sendScreen({ launch, report, ledger, num, inside: route.view === inside.id, outputs: route.kit.outputs, href: (id) => encodeRoute({ ...route, view: id }, KITS), flip: (id) => go("report", [], route.kit, id),
      email: () => email(report, ledger), drill: () => drillView(inside.drill!, launch.window, data, (state.choices[inside.id] ??= { ...inside.drill!.start }), num, (t) => el("h4", { class: "drill-title" }, t), say, (e) => isPrivate(launch, e)), ending, say });
  }
  const versions = outputs(route.kit, route.add), here = versions.find((o) => o.id === route.view) ?? versions[0]!;
  const careful = [...state.file!.checks, ...checks].filter((c) => c.status === "warn");
  // Panels in the same unit share one scale, so their bars can be compared. Different units or lengths of time each get their own.
  const values = report.panels.map((p) => p.bars.map((b) => ledger.get(b.entry)));
  const same = !report.ownScale && new Set(values.flat().map((e) => e.text.endsWith("%"))).size === 1;
  const max = values.map((v) => Math.max(...(same ? values.flat() : v).map((e) => e.value)));
  const bar = (v: number, max: number) => { const b = el("span", { class: "bar" }); b.style.width = `${(v / max) * 100}%`; return b; };
  const fresh = route.add.length > 0;
  seen.add(launch.id);
  const top = [
    state.added ? el("p", { class: "note" }, "Added. It was run and checked for you.")
      : state.shortcut ? el("p", { class: "note" }, "The queries were run and checked for you. ", button("See how it was built", startOver, "btn small secondary")) : null,
    // Every version has a tab from the start. One that needs more queries runs them when it's opened.
    el("nav", { class: "versions", "aria-label": "Versions" }, el("ul", {}, ...route.kit.outputs.map((o) => {
      const f = versions.includes(o) ? undefined : launch.followUps.find((x) => x.id === o.with);
      return el("li", {}, el("a", { href: encodeRoute({ ...route, add: f ? withAdded(f) : route.add, view: o.id }, KITS), ...(o === here ? { "aria-current": "page" } : {}), onclick: (e) => { e.preventDefault(); if (f) addIt(f); else if (o !== here) go("report", route.add, route.kit, o.id); } }, o.label));
    })), el("p", { class: "hint" }, here.who)),
    who(["rule", "worked out every number"]),
  ];
  const stamp = el("p", { class: "print-only" }, `Moosetail Media · ${here.label} · ${span(launch.window.start, launch.window.end)} · ${state.runId} · Made-up company, made-up data`);
  if (here.drill) {
    const choice = (state.choices[here.id] ??= { ...here.drill.start });
    return [...top, el("div", { class: "sheet" }, stamp, ...drillView(here.drill, launch.window, data, choice, num, title, say)), more(ledger), ending()];
  }
  return [
    ...top,
    el("div", { class: "sheet" }, stamp,
      title(report.headline),
      el("p", { class: "voice" }, report.might),
      careful.length ? checkList(careful) : null,
      report.decide ? el("p", { class: "decide" }, report.decide) : null,
      el("div", { class: "panels" }, ...report.panels.map((p, i) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.bars.map((b) => el("li", {}, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar(ledger.get(b.entry).value, max[i]!)), num(ledger, b.entry))))))),
      el("p", { class: "hint" }, report.panelNote, el("span", { class: "no-print" }, " Press any number to see where it comes from.")),
      el("section", { class: "cannot" }, el("h3", {}, "What this report can't tell you"), el("ul", { class: "plain" }, ...report.notCovered.map((n) => el("li", {}, n)))),
      // Each finding is a heading. Its table is one press away, except the one somebody just asked for.
      el("section", { class: "findings" }, el("p", { class: "label" }, "Also in the report"),
        report.compare ? el("details", { class: "finding-row" }, el("summary", {}, el("h3", {}, report.compare.finding)), compareWays(report.compare, ledger, num)) : null,
        ...report.grids.map((g, i) => el("details", { class: "finding-row", open: i === 0 && fresh && report.grids.length > 1 }, el("summary", {}, el("h3", {}, g.title)), gridTable(g, ledger, num), el("p", { class: "hint" }, g.note))))),
    more(ledger, email(report, ledger)),
    ending(),
  ];
}

/* ---------- the partner's report ---------- */
/** Lands the files, with one of the mistakes or none, and lets the ordinary checks see every one. */
async function landFiles(n = -1): Promise<void> {
  const r = run(), mine = turn, desk = await loadDesk(launch, route.kit.data), sheet = desk(r.paste);
  const texts = land(launch, sent(), route.kit.data(), sheet.csv, desk(lastWeek(launch, []).paste).csv, MISTAKES[n]);
  if (mine !== turn) return;
  Object.assign(state, { sheet, box: { n, next: n < 0 ? state.box?.next ?? 0 : n + 1, texts, picked: "", caught: n < 0 } satisfies Box });
  takeAll();
}
function takeAll(): void {
  const { texts } = state.box!;
  state.file = intake(texts.query!, run());
  for (const t of sent()) state.files[t.name] = takeFile(t, texts[t.name]!, launch.window);
}
const partnerFiles = () => filesScreen({ launch, files: sent(), run: run(), box: state.box!, problem: route.kit.words.problem, say,
  land: async (n) => { const mine = turn; await landFiles(n); return mine === turn ? state.box : null; }, changed: paintFrame });

/* ---------- moving between steps ---------- */
let turn = 0;
/** True while a step is loading or didn't load, so there is nothing to go on to. */
let waiting = false;
interface Next { label: string; go: () => void }
/** The one button that moves you on. A string instead says what has to happen first. */
function onward(): Next | string {
  if (waiting) return "";
  const s = route.step, partner = launch.partner;
  // The six steps are how the store report was made, not this, so it goes on to the pilot.
  if (s === "stay") { const pilot = KITS.find((k) => k.launch.partner)!; return { label: "Try the partner pilot", go: () => go(stepsOf(pilot)[0]!, [], pilot) }; }
  if (isFront(s)) return { label: "See how it was built", go: startOver };
  if (s === "ask") return { label: "See what connects", go: () => go("connect") };
  if (s === "connect") return { label: "Write the queries", go: () => go("copy") };
  if (s === "copy") return { label: "Copy, paste and run", go: () => { begin = !state.asWritten; go("run"); } };
  if (s === "run") return busy ? "Running…" : state.sheet ? { label: "Hand the file back", go: () => go("check") } : { label: "Copy, paste and run", go: () => void startRun() };
  if (s === "check") return ready() ? { label: partner ? `See what ${partner} gets` : "See the report", go: () => go("report", partner ? [] : route.add) }
    : partner ? (state.box?.caught ? "Get the right file first." : "Which one is wrong?") : handed().failed || handed().ready ? "Fix the file first." : "Hand the file over first.";
  return "";
}
/** The step list and the bottom bar. Every step this run has reached can be opened again, forward or back. The report waits until everything it needs is in. */
function paintFrame(): void {
  const steps = stepsOf(route.kit), at = steps.findIndex((s) => s === route.step), open = (i: number) => i !== at && i <= state.far && (steps[i] !== "report" || ready());
  nav.replaceChildren(...steps.map((s, i) => {
    const inside = [el("span", { class: "n", "aria-hidden": "true" }, String(i + 1)), el("span", { class: "sr" }, `Step ${i + 1}: `), el("span", { class: "name" }, nameOf(s))];
    return el("li", {}, open(i) ? el("a", { href: encodeRoute({ ...route, step: s }, KITS) || "#", onclick: (e) => { e.preventDefault(); go(s); } }, ...inside) : el("span", { class: "stop", ...(i === at ? { "aria-current": "step" } : {}) }, ...inside));
  }));
  const place = at < 0 ? (route.step === "answer" ? "Start here" : NAMES.answer) : `Step ${at + 1} of ${steps.length}`, name = nameOf(route.step);
  now.replaceChildren(el("span", { class: "nth" }, place), " ", el("span", {}, name));
  count.textContent = at < 0 ? name : `${place}: ${name}`;
  by.hidden = route.step !== "answer";
  back.hidden = route.step === "answer";
  const n = onward(), last = route.step === "report";
  next.hidden = typeof n === "string";
  if (typeof n !== "string") next.textContent = n.label;
  hint.textContent = typeof n === "string" ? n : "";
  made.hidden = !last;
  made.className = KITS.every((k) => seen.has(k.launch.id)) ? "next" : "back";
  bar.classList.toggle("last", last);
}
async function show(first = false): Promise<void> {
  const mine = ++turn;
  const last = route;
  route = decodeRoute(location.hash, KITS);
  launch = route.kit.launch;
  const r = run();
  if (state.kitId !== launch.id) Object.assign(state, { kitId: launch.id, files: {}, choices: {}, box: null });
  if (state.runId !== r.id) Object.assign(state, { runId: r.id, typed: "", sheet: null, file: null, shortcut: false, lead: "", ways: {}, asWritten: false, tried: "", far: 0 });
  const steps = stepsOf(route.kit), at = steps.findIndex((s) => s === route.step);
  // The two copies are one page, so switching keeps your place on it.
  const flipped = !!launch.partner && last.kit === route.kit && last.step === "report" && route.step === "report" && (last.view ?? "") !== route.view;
  state.far = Math.max(state.far, at);
  if (route.step !== "report") state.added = "";
  busy = false; waiting = true;
  // Coming back to the source question always opens on the count that turns it over.
  if (route.step === "sources") delete state.ways.sources;
  paintFrame();
  let kids: Child[];
  try {
    if (route.step === "report" && !ready()) {
      // A shared link, a reload or Back to an earlier run has no query result, so it's run again. A stopped or missing file has no report.
      if (state.file || handed().failed) { route.step = "check"; history.replaceState(null, "", encodeRoute(route, KITS)); return await show(); }
      stage.replaceChildren(el("p", { class: "hint" }, "Running the queries…"));
      const sheet = (await loadDesk(launch, route.kit.data))(r.paste);
      if (mine !== turn) return;
      Object.assign(state, { sheet, file: intake(sheet.csv, r), files: Object.fromEntries(sent().map((t) => [t.name, takeFile(t, fileText(t), launch.window)])), shortcut: true, asWritten: true, typed: r.paste, tried: "" });
    }
    if (launch.partner && route.step === "check" && !state.box) {
      stage.replaceChildren(el("p", { class: "hint" }, "Getting the files…"));
      // Somebody who came straight to the report has the right files already.
      await landFiles(state.file ? -1 : 0);
      if (mine !== turn) return;
    }
    if (route.step === "stay") {
      kids = await stay();
      if (mine !== turn) return;
    } else if (isFront(route.step)) {
      if (!stage.childElementCount) stage.replaceChildren(el("p", { class: "hint" }, "Running the queries…"));
      kids = await front();
      if (mine !== turn) return;
    } else kids = launch.partner && route.step === "check" ? partnerFiles() : { ask, connect, copy, run: runStep, check, report: reportStep }[route.step]();
    waiting = false;
  } catch (e) {
    if (mine !== turn) return;
    kids = [title("That didn't load."), el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e)), row(button("Try again", () => void show()), button("Start over", () => go("answer", [], KITS[0]!), "btn secondary"))];
  }
  document.body.classList.toggle("first", route.step === "answer");
  document.body.classList.toggle("partner", !!launch.partner);
  document.body.classList.toggle("wide", route.step === "report" && !launch.partner && !!outputs(route.kit, route.add).find((o) => o.id === route.view)?.drill);
  stage.replaceChildren(...kids.filter((k): k is Node | string => !!k));
  paintFrame();
  document.title = `QueryForge · ${route.step === "answer" ? "What connects, and what can't" : nameOf(route.step)}`;
  if (flipped) { stage.querySelector<HTMLElement>(".versions [aria-current]")?.focus({ preventScroll: true }); say(`Now showing: ${route.kit.outputs.find((o) => o.id === route.view)?.label ?? route.kit.outputs[0]!.label}`); return; }
  if (!first) { stage.focus({ preventScroll: true }); window.scrollTo(0, 0); if (state.added) stage.querySelector(".finding-row[open]")?.scrollIntoView({ block: "center" }); say(at < 0 ? (route.asked && stage.querySelector("h2")?.textContent) || nameOf(route.step) : `Step ${at + 1} of ${steps.length}: ${nameOf(route.step)}`); }
  if (begin) { begin = false; if (route.step === "run" && !waiting) void startRun(); }
}

app.replaceChildren(
  el("header", { class: "top" }, el("h1", { class: "brand" }, "QueryForge"), el("a", { href: PORTFOLIO }, "← Jesse's site"), el("p", { class: "made-up" }, "Moosetail Media is made up."), by),
  el("nav", { class: "path", "aria-label": "Steps" }, now, nav),
  live,
  el("main", { id: "main", tabindex: "-1" }, stage),
  el("footer", {}, "Made-up company and data, with the patterns put in on purpose. No live AI. Nothing you add leaves this page."),
  bar,
);
window.addEventListener("popstate", () => void show());
// On paper nothing can be opened, so every table prints open and goes back afterwards.
let shut: HTMLDetailsElement[] = [];
window.addEventListener("beforeprint", () => { shut = [...document.querySelectorAll<HTMLDetailsElement>(".sheet details:not([open])")]; for (const d of shut) d.open = true; });
window.addEventListener("afterprint", () => { for (const d of shut) d.open = false; shut = []; });
// The skip link would replace the step in the address with "#main", so it moves focus without touching it.
document.querySelector<HTMLAnchorElement>('a.skip[href="#main"]')?.addEventListener("click", (e) => { e.preventDefault(); document.getElementById("main")!.focus(); });
void show(true);
