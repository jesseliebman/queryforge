import "./styles.css";
import { build } from "../core/build";
import { buildBrief } from "../core/brief";
import { linkOf, table } from "../core/connect";
import { short, span } from "../core/dates";
import type { Sheet } from "../core/desk";
import { type FileIn, type FileTable, filesFor, makeFile, recognize, takeFile } from "../core/files";
import { type Intake, intake } from "../core/intake";
import { type Ledger, strays, whole } from "../core/ledger";
import { leaks, privateIn, printed, sourcesOf } from "../core/share";
import { badColumn, badFile, halfFile, lastWeek, lateSource } from "../core/trials";
import type { Check, Choice, Compare, Grid, Kit, Launch, Meaning, Report, Results } from "../core/types";
import { draftEmail } from "../core/email";
import { KITS } from "../launches";
import { type Child, el, scroller } from "./dom";
import { drillView, gridTable, type Num } from "./drill";
import { decodeRoute, encodeRoute, outputs, type Route, type Step, STEPS } from "./route";
import { loadDesk, sideDesk } from "./sql";

const NAMES: Record<Step, string> = { ask: "Ask", connect: "Connect", copy: "Copy", run: "Run", check: "Check", report: "Report" };
const ON: Record<Meaning, string> = { visitor: "visitor id", click: "click id", subscriber: "subscriber id", day: "day", store: "store", campaign: "campaign", channel: "channel", country: "country", device: "device", page: "page", network: "network" };

/** Everything after the copy step belongs to one run. A new run id clears it. Files somebody sent don't depend on the queries, so they last as long as the launch. */
const state = { kitId: "", runId: "", typed: "", sheet: null as Sheet | null, file: null as Intake | null, files: {} as Record<string, FileIn>, choices: {} as Record<string, Choice>, shortcut: false, lead: "", /** The way of counting on show. */ way: "", /** The bad file a visitor chose, if any. */ tried: "", /** The furthest step this run has reached, so people can go back and forth. */ far: 0, /** The follow-up that was just added. */ added: "" };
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
const APPS = [["Why do people quit early?", "ProductFoundry", "https://jesseliebman.github.io/productfoundry-ai/"], ["Who knows the answer?", "Capability Atlas", "https://jesseliebman.github.io/capability-atlas/"]] as const;
const app = document.getElementById("app")!;
const live = el("p", { role: "status", class: "sr", "aria-live": "polite" });
const nav = el("ol", { class: "steps" });
const stage = el("section", { class: "stage", tabindex: "-1", "aria-label": "Current step" });
const say = (t: string) => { live.textContent = t; };
/** A word with a hyphen stays on one line. */
const title = (text: string) => el("h2", { class: "finding" }, ...text.split(/(\w+-\w+)/).map((t, i) => (i % 2 ? el("span", { class: "whole" }, t) : t)));
const button = (text: string, onclick: () => void, cls = "btn") => el("button", { type: "button", class: cls, onclick }, text);
const go = (step: Step, add = route.add, kit: Kit = route.kit, view = "") => {
  history.pushState(null, "", encodeRoute({ kit, step, add, view }, KITS) || location.pathname + location.search);
  void show();
};
const row = (...kids: Child[]) => el("div", { class: "actions" }, ...kids);

function sheetTable(columns: string[], rows: Child[][], label: string): HTMLElement {
  return el("div", scroller(label), el("table", {}, el("thead", {}, el("tr", {}, ...columns.map((c) => el("th", { scope: "col" }, c)))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c) => el("td", {}, c)))))));
}
function checkList(checks: Check[]): HTMLElement {
  const word = { pass: "Passed", warn: "Careful", fail: "Stopped" };
  return el("ul", { class: "checks" }, ...checks.map((c) => el("li", { class: `check ${c.status}` }, el("span", { class: "icon", "aria-hidden": "true" }, { pass: "✓", warn: "!", fail: "×" }[c.status]), el("div", {}, el("strong", {}, el("span", { class: "sr" }, `${word[c.status]}: `), c.label), el("span", { class: "detail" }, c.detail)))));
}

/** A source a follow-up brings in stays out of sight until it's added. */
const shown = () => launch.tables.filter((t) => !t.with || route.add.includes(t.with));

/* ---------- the six steps ---------- */
function ask(): Child[] {
  const no = el("div", { "aria-live": "polite" });
  const refuse = launch.cannot[0]!;
  return [
    el("nav", { "aria-label": "Launches" }, el("ul", { class: "launches" }, ...KITS.map((k) => el("li", {}, k === route.kit ? el("span", { "aria-current": "true" }, k.words.name) : el("a", { href: encodeRoute({ kit: k, step: "ask", add: [] }, KITS) || "#", onclick: (e) => { e.preventDefault(); go("ask", [], k); } }, k.words.name))))),
    title(route.kit.words.question),
    el("p", { class: "lede" }, route.kit.words.problem),
    row(button("See what connects", () => go("connect")), button(refuse.ask, () => no.replaceChildren(el("div", { class: "refusal" }, el("strong", {}, "This data can't answer that."), el("p", {}, refuse.say))), "btn secondary")),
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
    el("div", { class: "links" },
      group("joins", "Joins exactly"),
      group("totals", "Only lines up in total"),
      el("section", { class: "link none" }, el("h3", {}, "Can't be connected"),
        el("ul", {}, ...launch.cannot.map((u) => el("li", {}, el("strong", {}, u.ask), el("span", { class: "why" }, u.say)))))),
    row(button("Write the queries", () => go("copy"))),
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
  const next = async () => {
    try { await navigator.clipboard.writeText(r.paste); go("run"); say("Copied. Now paste it into the SQL tool."); }
    catch { note.textContent = "Your browser didn't allow copying. You can still go on: the next step can paste it for you."; note.append(" ", button("Go on", () => go("run"), "btn small")); }
  };
  return [
    title(more ? `${more === 1 ? "One more query" : `${more} more queries`}, and a new run.` : `${r.queries.length} queries, one paste.`),
    el("p", { class: "lede" }, more ? "The run has a new stamp, so the last file can't be used by mistake." : "You don't write any SQL. Each one was checked first."),
    el("ul", { class: "queries" }, ...r.queries.map((q) => el("li", {}, el("span", { class: "tick", "aria-hidden": "true" }, "✓"), q.purpose, added.some((f) => f.queries.some((x) => x.id === q.id)) ? el("span", { class: "badge" }, "New") : null))),
    row(button("Copy the queries", () => void next())), note,
    sent().length ? el("p", { class: "hint" }, `The rest arrives as ${sent().length === 1 ? "a file" : `${sent().length} files`}.`) : null,
    el("details", { class: "more" }, el("summary", {}, "See the SQL"), el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The SQL" }, r.paste)),
    el("details", { class: "trials" }, el("summary", {}, el("h3", {}, "Try to break it")), el("p", { class: "hint" }, launch.trials.bad.hint), row(button(badAsk, tryBad, "btn secondary")), stopped),
  ];
}

function runStep(): Child[] {
  const r = run();
  const box = el("textarea", { id: "sql", class: "sql", rows: "8", spellcheck: "false", placeholder: "Paste the queries here" });
  box.value = state.typed;
  box.addEventListener("input", () => { state.typed = box.value; });
  const out = el("div", { class: "desk-out" });
  const showSheet = (s: Sheet) => out.replaceChildren(
    el("p", { class: "hint" }, `${s.rows.length.toLocaleString("en-US")} rows. Here are the first few.`),
    sheetTable(s.columns, s.rows.slice(0, 5).map((x) => x.map((c) => (c === null ? "" : String(c)))), "Query result"),
    row(button("Download the CSV", () => { download("results.csv", s.csv, "text/csv"); go("check"); }), button("Skip the download", () => go("check"), "btn secondary")));
  const start = async () => {
    if (!box.value.trim()) { out.replaceChildren(el("p", { class: "problem", role: "alert" }, "Paste the queries first.")); box.focus(); return; }
    out.replaceChildren(el("p", { class: "hint" }, "Running…"));
    try {
      const s = (await loadDesk(launch, route.kit.data))(box.value);
      state.sheet = s; state.file = null;
      showSheet(s);
      say(`${s.rows.length} rows came back.`);
    } catch (e) {
      state.sheet = null;
      out.replaceChildren(el("p", { class: "problem", role: "alert" }, `The database said: ${e instanceof Error ? e.message : String(e)}`));
    }
  };
  if (state.sheet) showSheet(state.sheet);
  return [
    title("Paste, run, download."),
    el("p", { class: "lede" }, "A person does this part. QueryForge has no login to the database."),
    el("div", { class: "desk" }, el("label", { for: "sql" }, "SQL tool"), box,
      row(button("Run", () => void start()), button("Paste it for me", () => { box.value = state.typed = r.paste; say("Pasted."); }, "btn secondary"))),
    out,
  ];
}

function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function openBox(box: HTMLDialogElement): void {
  box.addEventListener("close", () => box.remove());
  box.addEventListener("click", (ev) => { if (ev.target === box) box.close(); });
  document.body.append(box);
  box.showModal();
}
/** What's inside a file, before or after it's handed over. */
function peek(label: string, columns: string[], rows: string[][], save: () => void): void {
  const some = rows.slice(0, 6);
  const box: HTMLDialogElement = el("dialog", { class: "receipt", "aria-labelledby": "peek-h" }, el("h2", { id: "peek-h" }, label),
    el("p", { class: "hint" }, `${rows.length.toLocaleString("en-US")} rows. Here are the first few.`),
    el("div", { class: "desk-out" }, sheetTable(columns, some, label)),
    row(button("Close", () => box.close()), button("Download it", save, "btn secondary")));
  openBox(box);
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
    const fix = () => { if (state.file && !state.file.ok && state.sheet) state.file = intake(state.sheet.csv, r); for (const t of files) if (state.files[t.name]?.ok === false) state.files[t.name] = takeFile(t, fileText(t), launch.window); state.tried = ""; render(); };
    const fixable = files.some((t) => state.files[t.name]?.ok === false) || !!state.sheet;
    const passed = all.filter((c) => c.status === "pass"), loud = all.filter((c) => c.status !== "pass").sort((a, b) => Number(b.status === "fail") - Number(a.status === "fail"));
    out.replaceChildren(...(state.tried ? [el("p", { class: "tried" }, el("strong", {}, `You tried: ${state.tried}.`))] : []),
      loud.length ? checkList(loud) : "",
      stopped ? el("div", {}, el("p", { class: "problem" }, "No report until this is fixed."), fixable ? row(button("Use the right file", fix)) : null)
        : h.ready ? row(button("See the report", () => go("report")))
        : all.length ? el("p", { class: "hint" }, `Still waiting for ${waiting.join(" and ")}.`) : "",
      passed.length ? el("details", { class: "more" }, el("summary", {}, `${passed.length} ${passed.length === 1 ? "check" : "checks"} passed`), checkList(passed)) : "");
    paintNav();
    if (lost) (out.querySelector<HTMLElement>(".btn") ?? needs.querySelector<HTMLElement>("li:not(.ok) .btn") ?? needs.querySelector<HTMLElement>(".btn"))?.focus();
    if (all.length) say(stopped ? "A check stopped the report." : h.ready ? `${all.length} checks done. The report is ready.` : `Still waiting for ${waiting.join(" and ")}.`);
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
  const bad = launch.trials.file ? table(launch, launch.trials.file) : null;
  return [
    title(files.length ? "Bring everything back." : "Bring the file back."),
    el("p", { class: "lede" }, files.length ? "Each file is known by what's inside it, not its name." : "QueryForge knows its own file by the stamp inside."),
    needs, out, zone,
    el("details", { class: "trials", open: !!state.tried }, el("summary", {}, el("h3", {}, "Try to break it")), el("p", { class: "hint" }, "Hand it a bad file and see if it notices."), row(
      ...(bad ? [trial(`${bad.label}, a day behind`, async () => badFile(launch, route.kit.data(), "late")), trial(`${bad.label}, with a wrong total`, async () => badFile(launch, route.kit.data(), "total")), trial(`${bad.label}, with a new column name`, async () => badFile(launch, route.kit.data(), "layout"))] : []),
      trial("Last week's file", async () => (await loadDesk(launch, route.kit.data))(lastWeek(launch, route.add).paste).csv),
      trial("Data that stops a day early", async () => (await sideDesk(launch, lateSource(launch, route.kit.data())))(r.paste).csv),
      trial("A download that stopped partway", async () => halfFile((await loadDesk(launch, route.kit.data))(r.paste).csv)))),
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
function compareWays(c: Compare, ledger: Ledger, num: Num): HTMLElement {
  const picture = el("div", { class: "way" }), pick = el("div", { class: "ways", role: "group", "aria-label": "What to count" });
  const draw = (id: string, aloud = false) => {
    state.way = id;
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
  draw(c.ways.some((w) => w.id === state.way) ? state.way : c.ways[0]!.id);
  return el("section", { class: "compare", "aria-labelledby": "compare-h" }, el("h3", { id: "compare-h" }, c.title), pick, picture, el("p", { class: "hint" }, c.note));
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
      verdict.className = `verdict ${bad.length || inside.length ? "bad" : "good"}`;
      verdict.textContent = inside.length ? `Not for ${launch.partner}: ${inside.map((e) => `${e.text} (${sourcesOf(launch, e).find((t) => t.internal)!.label.toLowerCase()})`).join(", ")}` : bad.length ? `Not in the report: ${bad.join(", ")}` : "Every number here is in the report.";
    };
    text.addEventListener("input", test);
    test();
    const copied = el("span", { class: "hint", role: "status" });
    out.replaceChildren(el("label", { for: "email" }, "Change anything you like."), text, verdict,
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
  return el("section", { class: "email" }, el("h3", {}, "Draft the email"), el("p", { class: "hint" }, "Pick what matters most."), el("fieldset", {}, el("legend", { class: "sr" }, "What the email should lead with"), ...options), out);
}

const num: Num = (ledger, id, when) => { const e = ledger.get(id); return el("button", { type: "button", class: "number", "aria-label": `${e.label}: ${e.text}. See where it comes from`, onclick: () => receipt(ledger, id, when) }, e.text); };

/** Columns by day. Only the highest and the newest are labeled; the rest are in the drilldown. */
function trend(t: NonNullable<Report["trend"]>, ledger: Ledger): HTMLElement {
  const points = t.points.map((p) => ({ ...p, v: ledger.get(p.entry).value })), top = points.reduce((a, b) => (b.v > a.v ? b : a)), last = points.at(-1)!;
  return el("section", { class: "trend" }, el("h3", {}, t.title),
    el("div", { class: "days", "aria-hidden": "true" }, ...points.map((p) => { const b = el("span", { class: p === top || p === last ? "day marked" : "day" }); b.style.height = `${(p.v / top.v) * 100}%`; return b; })),
    el("p", { class: "ends", "aria-hidden": "true" }, el("span", {}, short(points[0]!.day)), el("span", {}, short(last.day))),
    el("p", { class: "marks" }, "Highest: ", num(ledger, top.entry), ` on ${short(top.day)}.`, ...(top === last ? [] : [" Newest: ", num(ledger, last.entry), ` on ${short(last.day)}.`])));
}

/** The partner's copy is checked for inside numbers before it can go anywhere. A visitor can add one on purpose. */
function guard(report: Report, ledger: Ledger): HTMLElement {
  const out = el("div", { "aria-live": "polite" });
  const look = (r: Report) => {
    const bad = leaks(launch, r, ledger), n = printed(r).length;
    return checkList([bad.length
      ? { id: "share", label: `Stopped: this can't go to ${launch.partner}`, status: "fail", detail: `${bad.map((e) => `${e.label}, ${e.text}`).join("; ")}. ${sourcesOf(launch, bad[0]!).find((t) => t.internal)!.internal}` }
      : { id: "share", label: `Safe to send to ${launch.partner}`, status: "pass", detail: `None of the ${n} numbers on it come from a source we keep inside.` }]);
  };
  const inside = ledger.all().find((e) => sourcesOf(launch, e).some((t) => t.internal))!;
  const extra: Grid = { title: "What we spent", columns: ["", "Dollars"], rows: [{ label: inside.label, entries: [inside.id] }], note: "" };
  const flip = (add: boolean) => { out.replaceChildren(look(add ? { ...report, grids: [...report.grids, extra] } : report), row(add ? button("Take it out again", () => { flip(false); out.querySelector("button")?.focus(); }, "btn small secondary") : button("Try adding our ad spend", () => { flip(true); out.querySelector("button")?.focus(); }, "btn small secondary"))); };
  flip(false);
  return el("div", { class: "guard" }, out);
}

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
function more(ledger: Ledger): HTMLElement {
  const n = sent().length;
  const line = (heading: string, ...kids: Child[]) => el("details", { class: "finding-row" }, el("summary", {}, el("h4", {}, heading)), ...kids);
  // One that opens its own version is a tab at the top instead.
  const asks = launch.followUps.filter((f) => !f.opens && !route.add.includes(f.id));
  return el("div", {},
    asks.length ? el("section", { class: "asks" }, el("h3", {}, "If people ask for more"), ...asks.map((f) => line(f.ask, el("p", {}, f.definition), row(button(f.button, () => addIt(f), "btn small"))))) : null,
    // Done by hand first, so a team only builds what people turn out to need.
    el("section", { class: "asks" }, el("h3", {}, "Could this run by itself?"), el("p", {}, `It took one paste${n ? ` and ${n === 1 ? "one file" : `${n} files`} by hand` : ""}. This is what a team would need to build it.`),
      row(button("Download the build brief", () => download(`${launch.id}-build-brief.md`, buildBrief(route.kit, run(), route.add, ledger), "text/markdown"), "btn secondary"))));
}

/** The demo stops here. The other launch is offered until it's been seen, and then only the ways out are left. */
function ending(): HTMLElement {
  const left = KITS.find((k) => !seen.has(k.launch.id));
  return el("section", { class: "end" }, el("h3", {}, left ? "That's the whole run." : "That's the whole demo."),
    left ? row(button(`See ${left.words.name.toLowerCase()}`, () => go("ask", [], left))) : null,
    el("p", {}, left ? "Or try another app:" : "Try another app:"),
    el("ul", {}, ...APPS.map(([ask, name, href]) => el("li", {}, el("a", { href }, ask), ` ${name}`))),
    el("p", {}, el("a", { href: `${PORTFOLIO}case-studies/queryforge/` }, "How I made QueryForge")));
}

function reportStep(): Child[] {
  const data = results(), { ledger, report, checks } = route.kit.report(data);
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
      : state.shortcut ? el("p", { class: "note" }, "The queries were run and checked for you. ", button("Start from the question", () => go("ask", []), "link-btn")) : null,
    // Every version has a tab from the start. One that needs more queries runs them when it's opened.
    el("nav", { class: "versions", "aria-label": "Versions" }, el("ul", {}, ...route.kit.outputs.map((o) => {
      const f = versions.includes(o) ? undefined : launch.followUps.find((x) => x.id === o.with);
      return el("li", {}, el("a", { href: encodeRoute({ ...route, add: f ? withAdded(f) : route.add, view: o.id }, KITS), ...(o === here ? { "aria-current": "page" } : {}), onclick: (e) => { e.preventDefault(); if (f) addIt(f); else if (o !== here) go("report", route.add, route.kit, o.id); } }, o.label));
    })), el("p", { class: "hint" }, here.who)),
  ];
  const stamp = el("p", { class: "print-only" }, `Moosetail Media · ${here.label} · ${span(launch.window.start, launch.window.end)} · ${state.runId} · Made-up company, made-up data`);
  if (here.drill) {
    const choice = (state.choices[here.id] ??= { ...here.drill.start });
    return [...top, el("div", { class: "sheet" }, stamp, ...drillView(here.drill, launch.window, data, choice, num, title, say)), more(ledger), ending()];
  }
  return [
    ...top,
    launch.partner ? guard(report, ledger) : null,
    el("div", { class: "sheet" }, stamp,
      title(report.headline),
      el("p", { class: "voice" }, report.might),
      careful.length ? checkList(careful) : null,
      el("div", { class: "panels" }, ...report.panels.map((p, i) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.bars.map((b) => el("li", {}, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar(ledger.get(b.entry).value, max[i]!)), num(ledger, b.entry))))))),
      el("p", { class: "hint" }, report.panelNote, el("span", { class: "no-print" }, " Press any number to see where it comes from.")),
      report.trend ? trend(report.trend, ledger) : null,
      el("section", { class: "cannot" }, el("h3", {}, "What this report can't tell you"), el("ul", { class: "plain" }, ...report.notCovered.map((n) => el("li", {}, n)))),
      report.compare ? compareWays(report.compare, ledger, num) : null,
      // Each finding is a heading. Its table is one press away, except the one somebody just asked for.
      el("section", { class: "findings" }, el("p", { class: "label" }, "Also in the report"), ...report.grids.map((g, i) => el("details", { class: "finding-row", open: i === 0 && fresh && report.grids.length > 1 }, el("summary", {}, el("h3", {}, g.title)), gridTable(g, ledger, num), el("p", { class: "hint" }, g.note))))),
    email(report, ledger),
    more(ledger),
    ending(),
  ];
}

/* ---------- moving between steps ---------- */
let turn = 0;
/** Every step this run has reached can be opened again, forward or back. The report waits until everything it needs is in. */
function paintNav(): void {
  const at = STEPS.indexOf(route.step), open = (i: number) => i !== at && i <= state.far && (STEPS[i] !== "report" || (handed().ready && !route.kit.report(results()).checks.some((c) => c.status === "fail")));
  nav.replaceChildren(...STEPS.map((s, i) => el("li", { class: i === at ? "now" : "" }, open(i) ? el("a", { href: encodeRoute({ ...route, step: s }, KITS) || "#", onclick: (e) => { e.preventDefault(); go(s); } }, NAMES[s]) : el("span", i === at ? { "aria-current": "step" } : {}, NAMES[s]))));
}
async function show(first = false): Promise<void> {
  const mine = ++turn;
  route = decodeRoute(location.hash, KITS);
  launch = route.kit.launch;
  const r = run();
  if (state.kitId !== launch.id) Object.assign(state, { kitId: launch.id, files: {}, choices: {} });
  if (state.runId !== r.id) Object.assign(state, { runId: r.id, typed: "", sheet: null, file: null, shortcut: false, lead: "", way: "", tried: "", far: 0 });
  const at = STEPS.indexOf(route.step);
  state.far = Math.max(state.far, at);
  if (route.step !== "report") state.added = "";
  paintNav();
  let kids: Child[];
  try {
    if (route.step === "report" && !(handed().ready && !route.kit.report(results()).checks.some((c) => c.status === "fail"))) {
      // A shared link, a reload or Back to an earlier run has no query result, so it's run again. A stopped or missing file has no report.
      if (state.file || handed().failed) { route.step = "check"; history.replaceState(null, "", encodeRoute(route, KITS)); return await show(); }
      stage.replaceChildren(el("p", { class: "hint" }, "Running the queries…"));
      const sheet = (await loadDesk(launch, route.kit.data))(r.paste);
      if (mine !== turn) return;
      Object.assign(state, { sheet, file: intake(sheet.csv, r), files: Object.fromEntries(sent().map((t) => [t.name, takeFile(t, fileText(t), launch.window)])), shortcut: true, tried: "" });
    }
    kids = { ask, connect, copy, run: runStep, check, report: reportStep }[route.step]();
  } catch (e) {
    kids = [title("That didn't load."), el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e)), row(button("Try again", () => void show()), button("Start over", () => go("ask", []), "btn secondary"))];
  }
  document.body.classList.toggle("wide", route.step === "report" && !!outputs(route.kit, route.add).find((o) => o.id === route.view)?.drill);
  if (at > 0) kids.unshift(el("button", { type: "button", class: "back", onclick: () => go(STEPS[STEPS.indexOf(route.step) - 1]!) }, "← Back"));
  stage.replaceChildren(...kids.filter((k): k is Node | string => !!k));
  document.title = `QueryForge · ${route.step === "ask" ? "What connects, and what can't" : NAMES[route.step]}`;
  if (!first) { stage.focus({ preventScroll: true }); window.scrollTo(0, 0); if (state.added) stage.querySelector(".finding-row[open]")?.scrollIntoView({ block: "center" }); say(`Step ${at + 1} of ${STEPS.length}: ${NAMES[route.step]}`); }
}

app.replaceChildren(
  el("header", { class: "top" }, el("div", { class: "top-inner" }, el("div", { class: "brand" }, el("h1", {}, "QueryForge"), el("p", { class: "made-up" }, "Moosetail Media is made up.")), el("p", { class: "away" }, el("a", { href: `${PORTFOLIO}case-studies/queryforge/` }, "How I made it"), el("a", { href: PORTFOLIO }, "← Jesse's site")))),
  live,
  el("main", { id: "main", tabindex: "-1" }, el("nav", { "aria-label": "Steps" }, nav), stage),
  el("footer", {}, "Made-up company and data, with the patterns put in on purpose. No live AI. Nothing you add leaves this page."),
);
window.addEventListener("popstate", () => void show());
// On paper nothing can be opened, so every table prints open and goes back afterwards.
let shut: HTMLDetailsElement[] = [];
window.addEventListener("beforeprint", () => { shut = [...document.querySelectorAll<HTMLDetailsElement>(".sheet details:not([open])")]; for (const d of shut) d.open = true; });
window.addEventListener("afterprint", () => { for (const d of shut) d.open = false; shut = []; });
// The skip link would replace the step in the address with "#main", so it moves focus without touching it.
document.querySelector<HTMLAnchorElement>('a.skip[href="#main"]')?.addEventListener("click", (e) => { e.preventDefault(); document.getElementById("main")!.focus(); });
void show(true);
