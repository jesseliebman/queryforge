import "./styles.css";
import "./look.css";
import { build } from "../core/build";
import { buildBrief } from "../core/brief";
import { linkOf, table } from "../core/connect";
import { span } from "../core/dates";
import type { Sheet } from "../core/desk";
import { type FileIn, type FileTable, filesFor, makeFile, recognize, takeFile } from "../core/files";
import { type Intake, intake } from "../core/intake";
import { type Ledger, strays, whole } from "../core/ledger";
import { land, MISTAKES } from "../core/inbox";
import { isPrivate, privateIn, privateTalk, sourcesOf } from "../core/share";
import { badColumn, halfFile, lastWeek, lateSource, oddDay } from "../core/trials";
import type { Check, Choice, Compare, Kit, Launch, Meaning, Output, Report, Results } from "../core/types";
import { BLIND, blindTo, causes, draftEmail } from "../core/email";
import { KITS } from "../launches";
import { type Child, el, mini } from "./dom";
import { drillView, gridTable, type Num } from "./drill";
import { type Box, filesScreen, sendScreen, TASK } from "./partner";
import { button, checkList, download, openBox, peek, row, sheetTable, title, unbroken, who } from "./parts";
import { type Asked, decodeRoute, encodeRoute, isSide, outputs, type Place, type Route, type Step, stepsOf } from "./route";
import { loadDesk, sideDesk } from "./sql";

const NAMES: Record<Place, string> = { answer: "Answer", sources: "By source", stay: "Who stays", connect: "Connect", run: "Run", check: "Files", report: "Report" };
/** A partner's report has two steps of its own. */
const nameOf = (s: Place) => (launch.partner && s === "report" ? "Send" : NAMES[s]);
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
/** The other two apps, each on one line. */
const APPS = [["ProductFoundry", "https://jesseliebman.github.io/productfoundry-ai/", "pf"], ["Capability Atlas", "https://jesseliebman.github.io/capability-atlas/", "ca"]] as const;
const app = document.getElementById("app")!;
const live = el("p", { role: "status", class: "sr", "aria-live": "polite" });
/* The frame, the same on every step and in every app: the header, the step list, and one bar with Back and Next. */
const CASE = `${PORTFOLIO}case-studies/queryforge/`;
const nav = el("ol", { class: "progress" });
const count = el("p", { class: "count" }), hint = el("p", { class: "first-do" });
/** Whose demo this is, for somebody who came straight here. Only on the first screen, so it's read once. */
const by = el("p", { class: "by" }, "A demo by Jesse Liebman. It fits data together and says what can't be matched. ", el("a", { href: CASE }, "How I made it"));
const back = el("button", { type: "button", id: "back", class: "back", onclick: () => { if (route.asked) return go("stay", [], KITS[0]!); if (route.step === "report" && !launch.partner && route.view && route.view !== mainId()) return go("report"); const steps = stepsOf(route.kit), at = steps.findIndex((s) => s === route.step); if (at > 0) go(steps[at - 1]!); else go("answer", [], KITS[0]!); } }, "Back");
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
/** A new run, with nothing handed over yet. */
function startOver(step: Step): void {
  Object.assign(state, { typed: "", sheet: null, file: null, asWritten: false, shortcut: false, tried: "", far: 0 });
  go(step, [], KITS[0]!);
}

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
  const [a, b] = report.panels, pair = [...new Set([...report.panels.map((p) => p.bars[0]!.label), a!.bars[1]!.label])].slice(0, 2);
  const max = Math.max(...[a!, b!].flatMap((p) => p.bars.map((x) => ledger.get(x.entry).value)));
  // Only the stores that lead, both of them in both pictures, and each keeps its color.
  const picture = (p: Report["panels"][number]) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.bars.filter((x) => pair.includes(x.label)).map((x) => {
    const bar = el("span", { class: "bar" });
    bar.style.width = `${(ledger.get(x.entry).value / max) * 100}%`;
    return el("li", { class: `store-${pair.indexOf(x.label)}` }, el("span", { class: "bar-name" }, x.label), el("span", { class: "track", "aria-hidden": "true" }, bar), num(ledger, x.entry));
  })));
  // One idea: two counts, two winners. The way on is in the bar.
  return [el("section", { class: "start", "aria-labelledby": "answer-h" },
    Object.assign(title(report.short ?? report.headline), { id: "answer-h" }),
    el("p", { class: "what" }, ...unbroken(route.kit.words.answer!)),
    loud.length ? checkList(loud) : null,
    el("div", { class: "panels" }, picture(a!), picture(b!)))];
}

/* ---------- how the report is made ---------- */
function connect(): Child[] {
  const names = shown().map((t) => t.name);
  const pairs = launch.pairs.filter((p) => names.includes(p.a) && names.includes(p.b)).map((p) => ({ p, l: linkOf(launch, p) }));
  const group = (kind: "joins" | "totals", heading: string) =>
    el("section", { class: `link ${kind}` }, el("h3", {}, heading),
      el("ul", {}, ...pairs.filter((x) => x.l.kind === kind).map(({ p, l }) =>
        el("li", {}, el("strong", {}, `${table(launch, p.a).label} + ${table(launch, p.b).label}`), el("span", { class: "on" }, `Shared: ${l.on.map((m) => ON[m]).join(", ")}`)))));
  // Each kind of link says only which sources it holds. How each pair lines up is one press away.
  const held = (kind: "joins" | "totals") => [...new Set(pairs.filter((x) => x.l.kind === kind).flatMap(({ p }) => [p.a, p.b]))];
  const exact = held("joins"), total = held("totals").filter((n) => !exact.includes(n));
  /** Two dots and a line, two dots and a dashed one, and two dots with nothing between them. */
  const LINK = { joins: "M4 16h24", totals: "M12 16h1M19 16h1", none: "M12 12l8 8M20 12l-8 8" };
  const kindRow = (cls: keyof typeof LINK, heading: string, says: string) => el("li", { class: cls }, mini(LINK[cls], [[4, 16], [28, 16]]), el("h3", {}, heading), el("p", {}, says));
  const labels = (list: string[]) => list.map((n, i) => { const l = table(launch, n).label; return i ? l.charAt(0).toLowerCase() + l.slice(1) : l; }).join(", ");
  return [
    title(route.kit.words.connect),
    el("ul", { class: "kinds" },
      kindRow("joins", "Joins exactly", labels(exact)),
      kindRow("totals", "Only lines up in total", labels(total)),
      kindRow("none", "Can't be connected", launch.cannot[0]!.ask)),
    el("details", { class: "more" }, el("summary", {}, "How each pair connects"),
      who(["rule", "sorts these by the columns they share"]),
      el("div", { class: "links" },
        group("joins", "Joins exactly"),
        group("totals", "Only lines up in total"),
        el("section", { class: "link none" }, el("h3", {}, "Can't be connected"),
          el("ul", {}, ...launch.cannot.map((u) => el("li", {}, el("strong", {}, u.ask), el("span", { class: "why" }, u.say)))))),
      el("h3", { class: "places" }, `The ${shown().length} places the data comes from`),
      el("ul", { class: "sources" }, ...shown().map((t) => el("li", {}, el("strong", {}, t.label), " ", el("span", {}, `${t.grain}. From ${t.from.replace(/^(The|Our|A) /, (w) => w.toLowerCase())}${t.file ? ` (${t.file.format.toUpperCase()} file)` : ""}.`))))),
  ];
}

/** What a person does by hand. One press does all of it here, one after the other, so each can be read before the next. */
const CHORES = 5;
let busy = false;
const pause = () => new Promise<void>((done) => { setTimeout(done, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900); });

/** The whole of making it, on one page: the queries, the run, and the file that comes back. Each press replaces what the last one showed. */
function runStep(): Child[] {
  const r = run(), files = sent(), added = launch.followUps.filter((f) => route.add.includes(f.id)), more = added.reduce((n, f) => n + f.queries.length, 0);
  const head = el("div", {}), work = el("div", { class: "works" }), needs = el("ul", { class: "needs" }), out = el("div", { class: "out" }), typed = el("div", { class: "desk-out" });
  const cells = (s: Sheet) => s.rows.map((x) => x.map((c) => (c === null ? "" : String(c))));
  const problem = (e: unknown) => el("p", { class: "problem", role: "alert" }, `The database said: ${e instanceof Error ? e.message : String(e)}`);
  const goButton = () => button("Copy, paste and run", () => void startRun());

  const queries = () => el("ul", { class: "queries" }, ...r.queries.map((q) => el("li", {}, el("span", { class: "tick", "aria-hidden": "true" }, "✓"), q.purpose, added.some((f) => f.queries.some((x) => x.id === q.id)) ? el("span", { class: "badge" }, "New") : null)));
  const chores = (done: number) => {
    const rows = state.sheet?.rows.length.toLocaleString("en-US");
    const all = [`Copy ${r.queries.length} queries`, "Paste them into the SQL tool", "Press Run", rows ? `Download ${rows} rows` : "Download the result", "Hand the file back"];
    return el("ol", { class: "chores" }, ...all.map((c, i) => el("li", { class: i < done ? "done" : i === done ? "doing" : "" }, el("span", { class: "mark", "aria-hidden": "true" }, i < done ? "✓" : String(i + 1)), c)));
  };

  /** One file. Whatever state it's in, it can be looked at, and once it's in it can be taken out again. */
  const need = (label: string, format: string, got: Intake | FileIn | null | undefined, use: HTMLElement, remove: () => void, look: (() => void) | null) =>
    el("li", { class: `need ${got ? (got.ok ? "ok" : "bad") : ""}` }, el("div", {}, el("strong", {}, label), " ", el("span", { class: "chip" }, format), got ? el("span", { class: "in" }, got.ok ? "✓ In" : "× Stopped") : null),
      row(got ? null : use, look ? el("button", { type: "button", class: "btn small secondary", "aria-label": `Look inside: ${label}`, onclick: look }, "Look inside") : null,
        got ? el("button", { type: "button", class: "btn small secondary", "aria-label": `Take it out: ${label}`, onclick: () => { remove(); state.tried = ""; render(); } }, "Take it out") : null));

  const render = () => {
    // Pressing a button can replace it, so the keyboard would lose its place.
    const lost = [work, needs, out].some((x) => x.contains(document.activeElement));
    const h = handed(), any = !!state.file || files.some((t) => state.files[t.name]), sheet = state.sheet;
    const all = [...[state.file, ...files.map((t) => state.files[t.name])].flatMap((x) => x?.checks ?? []), ...(h.ready ? route.kit.report(results()).checks : [])], stopped = all.some((c) => c.status === "fail");
    const start = !sheet && !any, passes = h.ready && !stopped, many = files.length > 0;
    head.replaceChildren(
      title(start ? (more ? `${more === 1 ? "One more query" : `${more} more queries`}, and a new run.` : `${r.queries.length} queries, one paste.`)
        : stopped ? "No report until this is fixed." : passes ? (many ? "Every file passed." : "The file passed.") : many ? "Bring everything back." : "Bring the file back."),
      start ? who(["ai", "wrote these ahead of time"], ["rule", "checked each one"]) : who(["rule", "checks the file"]),
      ...(start && more ? [el("p", { class: "lede" }, "The run has a new stamp, so the last file can't be used by mistake.")] : []));
    work.replaceChildren(...(start ? [queries(), row(goButton())] : []));
    // One file needs no list of files. It can still be looked at, next to what the checks found.
    needs.hidden = start || (!many && !!state.file && stopped);
    needs.replaceChildren(
      need("The query result", "CSV", state.file, sheet ? button("Hand the file back", () => take(sheet.csv), "btn small") : goButton(),
        () => { state.file = null; }, sheet ? () => peek("The query result", sheet.columns, cells(sheet), () => download("results.csv", sheet.csv, "text/csv")) : null),
      ...files.map((t) => need(t.label, t.file.format.toUpperCase(), state.files[t.name], button(`Use ${t.file.name}`, () => take(fileText(t)), "btn small"),
        () => { delete state.files[t.name]; }, () => peek(t.label, t.file.heads, (state.files[t.name]?.rows.length ? state.files[t.name]! : takeFile(t, fileText(t), launch.window)).rows.map((x) => t.columns.map((c) => x[c.name]!)), () => download(t.file.name, fileText(t), t.file.format === "pdf" ? "application/pdf" : "text/csv")))));
    const fix = () => { if (state.file && state.sheet && (!state.file.ok || state.tried)) state.file = intake(state.sheet.csv, r); for (const t of files) if (state.files[t.name]?.ok === false) state.files[t.name] = takeFile(t, fileText(t), launch.window); state.tried = ""; render(); };
    // Without a run there is no right file to go back to, so the way out is to make one.
    const wayOut = (cls: string) => row(sheet || files.some((t) => state.files[t.name]?.ok === false) ? button("Use the right file", fix, cls) : goButton());
    const passed = all.filter((c) => c.status === "pass"), loud = all.filter((c) => c.status !== "pass").sort((a, b) => Number(b.status === "fail") - Number(a.status === "fail"));
    const waiting = [...(state.file ? [] : ["the query result"]), ...files.filter((t) => !state.files[t.name]).map((t) => t.label)];
    out.replaceChildren(...(state.tried ? [el("p", { class: "tried" }, el("strong", {}, `You tried: ${state.tried}.`))] : []),
      loud.length ? checkList(loud) : "",
      stopped ? wayOut("btn") : h.ready ? (state.tried ? wayOut("btn secondary") : "")
        : any ? el("p", { class: "hint" }, `Still waiting for ${waiting.join(" and ")}.`) : sheet ? el("p", { class: "hint" }, "The real tool watches for the download. A web page can't, so you hand it over.") : "",
      passes ? el("ul", { class: "queries passed" }, ...passed.map((c) => el("li", {}, el("span", { class: "tick", "aria-hidden": "true" }, "✓"), c.label))) : "",
      passes && route.kit.words.limit ? el("p", { class: "limit" }, route.kit.words.limit) : "",
      passed.length ? el("details", { class: "more" }, el("summary", {}, passes ? "What each check found" : `${passed.length} ${passed.length === 1 ? "check" : "checks"} passed`), checkList(passed), many ? null : needs) : "");
    if (many || !passed.length) out.before(needs);
    hand.hidden = !start && !!state.file && state.asWritten;
    breaking.hidden = start;
    paintFrame();
    if (lost) (passes ? document.getElementById("next") : out.querySelector<HTMLElement>(".btn") ?? needs.querySelector<HTMLElement>("li:not(.ok) .btn") ?? work.querySelector<HTMLElement>(".btn") ?? needs.querySelector<HTMLElement>(".btn"))?.focus({ preventScroll: passes });
    if (all.length) say(stopped ? "A check stopped the report." : h.ready ? `${all.length} checks done. The report is ready.${loud.length ? ` Careful: ${loud.map((c) => c.label).join(". ")}.` : ""}` : `Still waiting for ${waiting.join(" and ")}.`);
  };
  /** Any file, in any order. What's inside says which one it is. */
  const take = (text: string, tried = "") => {
    const t = recognize(files, text);
    if (t) state.files[t.name] = takeFile(t, text, launch.window); else state.file = intake(text, r);
    Object.assign(state, { shortcut: false, tried });
    // A file that can't be read never goes by without a word.
    try { render(); } catch (e) {
      state.file = { ok: false, results: {}, checks: [{ id: "read", label: "This file can't be read", status: "fail", detail: `${e instanceof Error ? e.message : String(e)}. Run the paste again.` }] };
      render();
    }
    // What it says is at the top, and the press may have come from further down.
    window.scrollTo(0, 0);
  };

  const startRun = async () => {
    if (busy) return;
    const mine = turn;
    Object.assign(state, { sheet: null, file: null, asWritten: false, tried: "", typed: r.paste });
    busy = true; box.value = r.paste; typed.replaceChildren(); out.replaceChildren(); needs.hidden = true;
    hand.hidden = breaking.hidden = true;
    head.replaceChildren(title("This part is done by hand."), who(["person", "does it, because QueryForge can't log in to the database"])); work.replaceChildren(chores(0));
    paintFrame(); window.scrollTo(0, 0); stage.focus({ preventScroll: true }); say("Running the queries for you.");
    try {
      const desk = await loadDesk(launch, route.kit.data);
      for (let i = 1; i <= CHORES; i++) {
        await pause();
        if (mine !== turn) return;
        if (i === 3) state.sheet = desk(r.paste);
        work.replaceChildren(chores(i));
      }
      await pause();
      if (mine !== turn) return;
      Object.assign(state, { asWritten: true }); busy = false;
      take(state.sheet!.csv);
      (ready() ? next : needs.querySelector<HTMLElement>("li:not(.ok) .btn") ?? out.querySelector<HTMLElement>(".btn"))?.focus({ preventScroll: true });
    } catch (e) {
      if (mine !== turn) return;
      busy = false; state.sheet = null; render(); out.replaceChildren(problem(e));
    }
  };

  /* By hand: the SQL, the SQL tool, and a file from anywhere. */
  const note = el("p", { class: "hint", "aria-live": "polite" });
  const byHand = () => navigator.clipboard.writeText(r.paste).then(() => { note.textContent = "Copied. Now paste it below."; }, () => { note.textContent = "Your browser didn't allow copying. You can still go on: one press does it for you."; });
  const box = el("textarea", { id: "sql", class: "sql", rows: "8", spellcheck: "false", placeholder: "Paste the queries here" });
  box.value = state.typed;
  box.addEventListener("input", () => { state.typed = box.value; });
  const table = (s: Sheet) => [el("p", { class: "hint" }, `${s.rows.length.toLocaleString("en-US")} rows. Here are the first few.`), sheetTable(s.columns, cells(s).slice(0, 5), "Query result"),
    row(button("Hand this one back", () => take(s.csv), "btn small"), button("Save a copy of the file", () => download("results.csv", s.csv, "text/csv"), "btn small secondary"))];
  const own = async () => {
    if (busy) return;
    if (!box.value.trim()) { typed.replaceChildren(el("p", { class: "problem", role: "alert" }, "Paste the queries first.")); box.focus(); return; }
    typed.replaceChildren(el("p", { class: "hint" }, "Running…"));
    const mine = turn;
    Object.assign(state, { sheet: null, file: null, asWritten: false, tried: "" });
    try {
      const s = (await loadDesk(launch, route.kit.data))(box.value);
      if (mine !== turn) return;
      state.sheet = s; render(); typed.replaceChildren(...table(s)); say(`${s.rows.length} rows came back.`);
      typed.scrollIntoView({ block: "nearest" });
    } catch (e) { if (mine === turn) { render(); typed.replaceChildren(problem(e)); } }
  };
  if (state.sheet && !state.asWritten) typed.replaceChildren(...table(state.sheet));
  const open = async (list: FileList | null | undefined) => { for (const f of list ?? []) { const b = await f.arrayBuffer(); take(new TextDecoder(f.name.endsWith(".pdf") || f.type === "application/pdf" ? "latin1" : "utf-8").decode(b)); } };
  const input = el("input", { type: "file", id: "file", accept: files.length ? ".csv,.pdf,text/csv,application/pdf" : ".csv,text/csv", multiple: files.length > 0, class: "sr" });
  input.addEventListener("change", () => { void open(input.files).then(() => { input.value = ""; }); });
  const zone = el("div", { class: "drop" }, el("p", {}, files.length ? "Or drop the files here, in any order. Nothing you add leaves this page." : "Or drop the file here. Nothing you add leaves this page."), el("label", { for: "file", class: "btn small secondary" }, files.length ? "Choose files" : "Choose a file"), input);
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); void open(e.dataTransfer?.files); });

  /* On purpose: a query for a column that isn't there, and bad files made for real from the same queries. */
  const { ask: badAsk, query: bad } = launch.trials.bad, refused = el("div", { "aria-live": "polite" });
  const tryBad = () => { refused.replaceChildren(
    checkList(badColumn(launch, route.add).map((p, i) => ({ id: `bad${i}`, label: "Stopped before it got to you", status: "fail", detail: p.replace(`${bad.id}: `, "") }))),
    el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The query that was stopped" }, bad.sql)); refused.scrollIntoView({ block: "nearest" }); };
  const trial = (label: string, make: () => Promise<string>) => button(label, () => {
    if (busy) return;
    const mine = turn;
    make().then((text) => { if (mine === turn && !busy) take(text, label.toLowerCase()); },
      (e: unknown) => { if (mine === turn) out.replaceChildren(el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e))); });
  }, "btn small secondary");
  const hand = el("details", { class: "trials", open: !!state.sheet && !state.asWritten }, el("summary", {}, el("h3", {}, "Do it by hand")),
    el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The SQL" }, r.paste), row(button("Copy the queries", () => void byHand(), "btn small secondary")), note,
    el("div", { class: "desk" }, el("label", { for: "sql" }, "SQL tool"), box,
      row(button("Run", () => void own()), button("Paste it for me", () => { box.value = state.typed = r.paste; say("Pasted."); }, "btn secondary"))),
    typed, zone);
  const breaking = el("details", { class: "trials", open: !!state.tried }, el("summary", {}, el("h3", {}, "Try to break it")), row(
    trial("Last week's file", async () => (await loadDesk(launch, route.kit.data))(lastWeek(launch, route.add).paste).csv),
    trial("Data that stops a day early", async () => (await sideDesk(launch, lateSource(launch, route.kit.data())))(r.paste).csv),
    trial("A download that stopped partway", async () => halfFile((await loadDesk(launch, route.kit.data))(r.paste).csv)),
    launch.trials.odd ? trial("A day with two extra zeros", async () => (await sideDesk(launch, oddDay(launch, route.kit.data())))(r.paste).csv) : null,
    button(badAsk, tryBad, "btn small secondary")), refused);
  const page = el("div", {}, head, work, needs, out, hand, breaking);
  render();
  return [page];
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

function email(report: Report, ledger: Ledger, /** Its line already names it. */ named = false): HTMLElement {
  if (!report.leads.some((l) => l.id === state.lead)) state.lead = "";
  const out = el("div", {});
  const [y0, m0, d0] = launch.window.start.split("-"), [, m1, d1] = launch.window.end.split("-");
  const allowed = ["100", y0!, m0!, d0!, m1!, d1!];
  const draft = () => {
    const { subject, body } = draftEmail(route.kit, report, state.lead);
    const text = el("textarea", { id: "email", rows: "13" });
    text.value = `Subject: ${subject}\n\n${body}`;
    const verdict = el("p", { class: "verdict", role: "status" });
    const inside = () => (launch.partner ? [
      ...privateIn(launch, text.value, ledger).map((e) => ({ said: e.text, source: sourcesOf(launch, e).find((t) => t.internal)! })),
      ...privateTalk(launch, text.value),
    ] : []);
    const test = () => {
      const bad = strays(text.value, ledger, allowed);
      const kept = inside();
      const claims = causes(text.value), said = [kept.length ? `Not for ${launch.partner}: ${kept.map((k) => `${k.said} (${k.source.label.toLowerCase()})`).join(", ")}` : "", bad.length ? `Not in the report: ${bad.join(", ")}` : "", claims.length ? `The report can't show why something happened. Check: ${claims.join(", ")}` : ""].filter(Boolean);
      verdict.className = `verdict ${said.length ? "bad" : "good"}`;
      verdict.textContent = said.join(". ") || "Every number here is in the report.";
    };
    const copied = el("span", { class: "hint", role: "status" });
    text.addEventListener("input", () => { copied.textContent = ""; test(); });
    test();
    // The same rule as the page: anything that stays inside stops it. Anything else is only a warning.
    const copy = () => {
      if (inside().length) { copied.textContent = `Not copied. Take out what isn't for ${launch.partner} first.`; return; }
      void navigator.clipboard.writeText(text.value).then(() => { copied.textContent = "Copied."; }, () => { text.select(); copied.textContent = "Select and copy it yourself. Your browser didn't allow it."; });
    };
    out.replaceChildren(el("label", { for: "email" }, "Change anything you like."), text, verdict, el("p", { class: "hint" }, [BLIND, ...(launch.partner ? launch.tables.filter((t) => t.talk).map((t) => blindTo(t.label.toLowerCase())) : [])].join(" ")),
      row(button("Copy the email", copy, "btn secondary"), copied),
      el("p", { class: "hint" }, "Nothing is sent from here."));
  };
  const options = report.leads.map((l) => {
    const input = el("input", { type: "radio", name: "lead", value: l.id });
    input.checked = l.id === state.lead;
    input.addEventListener("change", () => { state.lead = l.id; draft(); });
    return el("label", { class: "lead" }, input, l.label);
  });
  if (state.lead) draft();
  return el("section", { class: "email" }, named ? null : el("h3", {}, "Draft the email"), who(["person", "picks what matters most and who gets it"], ["ai", "wrote the wording ahead of time"]), el("fieldset", {}, el("legend", { class: "sr" }, "What the email should lead with"), ...options), out);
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
const mainId = () => route.kit.outputs[0]!.id;
/** The follow-up a version still needs, if it hasn't been added. */
const needed = (o: Output) => (outputs(route.kit, route.add).includes(o) ? undefined : launch.followUps.find((x) => x.id === o.with));
const openVersion = (o: Output) => { const f = needed(o); if (f) addIt(f); else go("report", route.add, route.kit, o.id); };
/** What somebody added to the main report, not a version of its own. */
const addedHere = () => launch.followUps.some((f) => !f.opens && route.add.includes(f.id));
/** Opens a version of the report. One that needs more queries runs them first. */
const versionLink = (o: Output, here: boolean) => {
  const f = needed(o);
  return el("a", { href: encodeRoute({ ...route, add: f ? withAdded(f) : route.add, view: o.id }, KITS), ...(here ? { "aria-current": "page" } : {}), onclick: (e) => { e.preventDefault(); if (!here) openVersion(o); } }, o.label);
};
/** The report ends at what it can't say. The rest of it, and what to do with it next, is behind this one line, with a line for each. Only the rest of the report is printed. */
function more(ledger: Ledger, report: Report, ...first: Child[]): HTMLElement {
  const n = sent().length;
  const line = (heading: string, ...kids: Child[]) => el("details", { class: "finding-row" }, el("summary", {}, el("h4", {}, heading)), ...kids);
  // One that opens its own version is a tab at the top instead.
  const asks = launch.followUps.filter((f) => !f.opens && !route.add.includes(f.id));
  return el("details", { class: "after", open: addedHere() }, el("summary", {}, el("h3", {}, "More from this run")), ...first, el("div", { class: "no-print" },
    line("Draft the email", email(report, ledger, true)),
    asks.length ? el("section", { class: "asks" }, el("h3", {}, "If people ask for more"), ...asks.map((f) => line(f.ask, el("p", {}, f.definition), row(button(f.button, () => addIt(f), "btn small"))))) : null,
    // Done by hand first, so a team only builds what people turn out to need.
    line("Could this run by itself?", el("p", {}, `It took one paste${n ? ` and ${n === 1 ? "one file" : `${n} files`} by hand` : ""}. This is what a team would need to build it.`),
      row(button("Download the build brief", () => download(`${launch.id}-build-brief.md`, buildBrief(route.kit, run(), route.add, ledger), "text/markdown"), "btn secondary"))),
    ...KITS.filter((k) => k.launch.partner).map((k) => el("p", {}, "Another job: ", link({ kit: k, step: stepsOf(k)[0]!, add: [] }, TASK, ""))),
    el("p", {}, "Another question: ", link({ kit: KITS[0]!, step: "stay", add: [] }, "Which players stay?", ""))));
}

/** The demo stops here. The other launch is offered until it's been seen, and then only the ways out are left. */
function ending(): HTMLElement {
  const left = KITS.find((k) => !seen.has(k.launch.id));
  return el("section", { class: "end" }, ...(left?.launch.partner ? [el("h3", {}, TASK), row(button("Find the wrong file", () => go(stepsOf(left)[0]!, [], left)))]
      : left ? [row(button(`See ${left.words.name.toLowerCase()}`, () => startOver("answer")))] : []),
    el("h3", {}, "Try another app"),
    el("ul", {}, ...APPS.map(([name, href, mark]) => el("li", {}, el("a", { class: `onward ${mark}`, href }, name)))));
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
  const fresh = addedHere();
  seen.add(launch.id);
  // The first sentence says what to do. The reasons are one press away, unless there's a number somebody has to check first.
  const [first, ...reasons] = (report.decide ?? "").split(report.wait ? /$^/ : /(?<=\.) /);
  const top = [
    here !== versions[0] && !state.shortcut ? null : state.added ? here === versions[0] ? el("p", { class: "note" }, "Added. It was run and checked for you.") : null
      : state.shortcut ? el("p", { class: "note" }, "The queries were run and checked for you. ", button("See how it was built", () => startOver("connect"), "btn small secondary")) : null,
    // The main report offers the others at its end, so it opens on what it says. The others have a way back at the top.
    here === versions[0] ? null : el("nav", { class: "versions", "aria-label": "Versions" }, el("ul", {}, ...route.kit.outputs.map((o) => el("li", {}, versionLink(o, o === here))))),
      ];
  const stamp = el("p", { class: "print-only" }, `Moosetail Media · ${here.label} · ${span(launch.window.start, launch.window.end)} · ${state.runId} · Made-up company, made-up data`);
  if (here.drill) {
    const choice = (state.choices[here.id] ??= { ...here.drill.start });
    return [...top, el("div", { class: "sheet" }, stamp, ...drillView(here.drill, launch.window, data, choice, num, title, say, undefined, true)), ending()];
  }
  return [
    ...top,
    el("div", { class: "sheet" }, stamp,
      title(report.short ?? report.headline),
      report.short ? el("p", { class: "says" }, ...unbroken(report.headline)) : null,
      careful.length ? checkList(careful) : null,
      report.decide ? el("p", { class: "decide" }, first!) : null,
      el("div", { class: "panels" }, ...report.panels.map((p, i) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.bars.map((b) => el("li", {}, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar(ledger.get(b.entry).value, max[i]!)), num(ledger, b.entry))))))),
      el("div", { class: "no-print" }, who(["rule", "did the math. Press any number."])),
      el("section", { class: "cannot" }, el("h3", {}, "What this report can't tell you"), el("ul", { class: "plain" }, ...report.notCovered.map((n) => el("li", {}, n)))),
      more(ledger, report, report.might ? el("p", { class: "voice" }, report.might) : null, reasons.length ? el("p", {}, reasons.join(" ")) : null, el("p", { class: "hint" }, report.panelNote), el("section", { class: "findings" },
        report.compare ? el("details", { class: "finding-row" }, el("summary", {}, el("h3", {}, report.compare.finding)), compareWays(report.compare, ledger, num)) : null,
        ...report.grids.map((g, i) => el("details", { class: "finding-row", open: i === 0 && fresh && report.grids.length > 1 }, el("summary", {}, el("h3", {}, g.title)), gridTable(g, ledger, num), el("p", { class: "hint" }, g.note)))))),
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
const partnerFiles = () => filesScreen({ launch, files: sent(), run: run(), box: state.box!, problem: route.kit.words.problem!, say,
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
  // This is another game's question, so it goes on to the pilot.
  if (s === "stay") { const pilot = KITS.find((k) => k.launch.partner)!; return { label: "Try the partner pilot", go: () => go(stepsOf(pilot)[0]!, [], pilot) }; }
  if (s === "answer" || s === "sources") return { label: "See what connects", go: () => go("connect") };
  if (s === "connect") return { label: "See the queries", go: () => go("run") };
  if (s === "run" || s === "check") {
    if (busy) return "Running…";
    if (ready()) return { label: partner ? `See what ${partner} gets` : "See the report", go: () => go("report", partner ? [] : route.add) };
    if (partner) return state.box?.caught ? "Get the right file first." : "Which one is wrong?";
    return handed().failed || handed().ready ? "Fix the file first." : state.sheet ? "Hand the file over first." : "Run the queries first.";
  }
  // The report leads to the version made for one team, and that one leads out.
  const then = route.kit.outputs[1];
  if (s === "report" && !partner && then && (!route.view || route.view === mainId())) return { label: then.label, go: () => openVersion(then) };
  return "";
}
/** The step list and the bottom bar. Every step this run has reached can be opened again, forward or back. The report waits until everything it needs is in. */
function paintFrame(): void {
  const steps = stepsOf(route.kit), at = steps.findIndex((s) => s === route.step), open = (i: number) => i !== at && i <= state.far && (steps[i] !== "report" || ready());
  nav.replaceChildren(...steps.map((s, i) => {
    const inside = [el("span", { class: "n", "aria-hidden": "true" }, String(i + 1)), el("span", { class: "sr" }, `Step ${i + 1}: `), el("span", { class: "name" }, nameOf(s))];
    return el("li", {}, open(i) ? el("a", { href: encodeRoute({ ...route, step: s }, KITS) || "#", onclick: (e) => { e.preventDefault(); go(s); } }, ...inside) : el("span", { class: "stop", ...(i === at ? { "aria-current": "step" } : {}) }, ...inside));
  }));
  const name = nameOf(route.step);
  count.textContent = at < 0 ? name : `Step ${at + 1} of ${steps.length}: ${name}`;
  by.hidden = route.step !== "answer";
  back.hidden = route.step === "answer";
  const n = onward(), last = route.step === "report" && typeof n === "string";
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
      if (state.file || handed().failed) { route.step = launch.partner ? "check" : "run"; history.replaceState(null, "", encodeRoute(route, KITS)); return await show(); }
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
    } else if (route.step === "answer" || isSide(route.step)) {
      if (!stage.childElementCount) stage.replaceChildren(el("p", { class: "hint" }, "Running the queries…"));
      kids = await front();
      if (mine !== turn) return;
    } else kids = { connect, run: runStep, check: partnerFiles, report: reportStep }[route.step]();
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
}

app.replaceChildren(
  el("header", { class: "top" }, el("h1", { class: "brand" }, "QueryForge"), el("a", { href: PORTFOLIO }, "← Jesse's site"), el("p", { class: "made-up" }, "Made-up company and data. No live AI.")),
  el("nav", { class: "path", "aria-label": "Steps" }, nav),
  live,
  el("main", { id: "main", tabindex: "-1" }, stage),
  el("footer", {}, by),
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
