import "./styles.css";
import { build } from "../core/build";
import { linkOf, table } from "../core/connect";
import type { Sheet } from "../core/desk";
import { type Intake, intake } from "../core/intake";
import { type Ledger, strays, whole } from "../core/ledger";
import { badColumn, halfFile, lastWeek, lateSource } from "../core/trials";
import type { Check, Compare, Kit, Launch, Meaning, Report } from "../core/types";
import { draftEmail } from "../core/email";
import { KITS } from "../launches";
import { type Child, el, scroller } from "./dom";
import { decodeRoute, encodeRoute, type Route, type Step, STEPS } from "./route";
import { loadDesk, sideDesk } from "./sql";

const NAMES: Record<Step, string> = { ask: "Ask", connect: "Connect", copy: "Copy", run: "Run", check: "Check", report: "Report" };
const ON: Record<Meaning, string> = { visitor: "visitor id", click: "click id", subscriber: "subscriber id", day: "day", store: "store", campaign: "campaign", channel: "channel", country: "country", device: "device", trailer: "trailer", seller: "seller", region: "region" };

/** Everything after the copy step belongs to one run. A new run id clears it. */
const state = { runId: "", typed: "", sheet: null as Sheet | null, file: null as Intake | null, shortcut: false, lead: "", /** The way of counting on show. */ way: "", /** The bad file a visitor chose, if any. */ tried: "" };
let route: Route = decodeRoute(location.hash, KITS);
let launch: Launch = route.kit.launch;
const run = () => build(launch, route.add);

const PORTFOLIO = "https://jesseliebman.github.io/jesse-liebman-portfolio/";
const app = document.getElementById("app")!;
const live = el("p", { role: "status", class: "sr", "aria-live": "polite" });
const nav = el("ol", { class: "steps" });
const stage = el("section", { class: "stage", tabindex: "-1", "aria-label": "Current step" });
const say = (t: string) => { live.textContent = t; };
/** A word with a hyphen stays on one line. */
const title = (text: string) => el("h2", { class: "finding" }, ...text.split(/(\w+-\w+)/).map((t, i) => (i % 2 ? el("span", { class: "whole" }, t) : t)));
const button = (text: string, onclick: () => void, cls = "btn") => el("button", { type: "button", class: cls, onclick }, text);
const go = (step: Step, add = route.add, kit: Kit = route.kit) => {
  history.pushState(null, "", encodeRoute({ kit, step, add }, KITS) || location.pathname + location.search);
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

/* ---------- the six steps ---------- */
function ask(): Child[] {
  const no = el("div", { "aria-live": "polite" });
  const refuse = launch.cannot[0]!;
  return [
    el("nav", { "aria-label": "Launches" }, el("ul", { class: "launches" }, ...KITS.map((k) => el("li", {}, k === route.kit ? el("span", { "aria-current": "true" }, k.words.name) : el("a", { href: encodeRoute({ kit: k, step: "ask", add: [] }, KITS) || "#", onclick: (e) => { e.preventDefault(); go("ask", [], k); } }, k.words.name))))),
    el("p", { class: "eyebrow" }, route.kit.words.eyebrow),
    title(route.kit.words.question),
    el("p", { class: "lede" }, route.kit.words.problem),
    el("p", { class: "body" }, route.kit === KITS[0] ? "QueryForge works out what can be matched, writes the queries, checks what comes back and drafts the report." : "It's the same six steps and the same checks as the game. The sources, queries, metrics and report are new."),
    row(button("See what connects", () => go("connect")), button(refuse.ask, () => no.replaceChildren(el("div", { class: "refusal" }, el("strong", {}, "This data can't answer that."), el("p", {}, `${refuse.say} QueryForge says so instead of guessing.`))), "btn secondary")),
    no,
    el("details", { class: "more" }, el("summary", {}, `The ${launch.tables.length} places the data comes from`),
      sheetTable(["Source", "What one row is", "Comes from"], launch.tables.map((t) => [t.label, t.grain, t.from]), "Data sources")),
  ];
}

function connect(): Child[] {
  const pairs = launch.pairs.map((p) => ({ p, l: linkOf(launch, p) }));
  const group = (kind: "joins" | "totals", heading: string, sub: string) =>
    el("section", { class: `link ${kind}` }, el("h3", {}, heading), el("p", { class: "hint" }, sub),
      el("ul", {}, ...pairs.filter((x) => x.l.kind === kind).map(({ p, l }) =>
        el("li", {}, el("strong", {}, `${table(launch, p.a).label} + ${table(launch, p.b).label}`), el("span", { class: "on" }, `Shared: ${l.on.map((m) => ON[m]).join(", ")}`), el("span", { class: "why" }, p.say)))));
  return [
    title(route.kit.words.connect),
    el("p", { class: "lede" }, "QueryForge compares the columns in each source to see how closely they can be tied together."),
    el("div", { class: "links" },
      group("joins", "Joins exactly", "Both sides carry the same id."),
      group("totals", "Only lines up in total", "Same day or place, but not the same person."),
      el("section", { class: "link none" }, el("h3", {}, "Can't be connected"), el("p", { class: "hint" }, "The report will say so."),
        el("ul", {}, ...launch.cannot.map((u) => el("li", {}, el("strong", {}, u.ask), el("span", { class: "why" }, u.say)))))),
    row(button("Write the queries", () => go("copy"))),
  ];
}

function copy(): Child[] {
  const r = run();
  const added = launch.followUps.filter((f) => route.add.includes(f.id));
  const note = el("p", { class: "hint", "aria-live": "polite" });
  const { ask: badAsk, query: bad } = launch.trials.bad;
  const stopped = el("div", { "aria-live": "polite" });
  const tryBad = () => stopped.replaceChildren(
    checkList(badColumn(launch, route.add).map((p, i) => ({ id: `bad${i}`, label: "Stopped before it got to you", status: "fail", detail: p.replace(`${bad.id}: `, "") }))),
    el("p", { class: "hint" }, "Nothing was written, so there's nothing to paste. The queries above are still ready."),
    el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The query that was stopped" }, bad.sql));
  const next = async () => {
    try { await navigator.clipboard.writeText(r.paste); go("run"); say("Copied. Now paste it into the SQL tool."); }
    catch { note.textContent = "Your browser didn't allow copying. You can still go on: the next step can paste it for you."; note.append(" ", button("Go on", () => go("run"), "btn small")); }
  };
  return [
    title(added.length ? "One more query, and a new run." : `${r.queries.length} queries, one paste.`),
    el("p", { class: "lede" }, added.length ? "The new question is in. The run has a new stamp, so the last file can't be used by mistake." : "You don't write any SQL. Each query was checked first: real tables, real columns, read only."),
    el("ul", { class: "queries" }, ...r.queries.map((q) => el("li", {}, el("span", { class: "tick", "aria-hidden": "true" }, "✓"), q.purpose, added.some((f) => f.query.id === q.id) ? el("span", { class: "badge" }, "New") : null))),
    row(button("Copy the queries", () => void next())), note,
    el("details", { class: "more" }, el("summary", {}, "See the SQL"), el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The SQL" }, r.paste)),
    el("section", { class: "trials" }, el("h3", {}, "Try to break it"), el("p", { class: "hint" }, launch.trials.bad.hint), row(button(badAsk, tryBad, "btn secondary")), stopped),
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
    row(button("Download the CSV", () => { download(s.csv); go("check"); }), button("Skip the download", () => go("check"), "btn secondary")));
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
    el("p", { class: "lede" }, "This is the part a person does. QueryForge has no login to the database."),
    el("div", { class: "desk" }, el("label", { for: "sql" }, "SQL tool"), box,
      row(button("Run", () => void start()), button("Paste it for me", () => { box.value = state.typed = r.paste; say("Pasted."); }, "btn secondary"))),
    out,
  ];
}

function download(csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = el("a", { href: url, download: "results.csv" });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function check(): Child[] {
  const r = run();
  const out = el("div", {});
  const render = (f: Intake) => {
    const math = f.ok ? route.kit.report(f.results).checks : [];
    const all = [...f.checks, ...math].sort((a, b) => Number(b.status === "fail") - Number(a.status === "fail")), stopped = all[0]?.status === "fail";
    out.replaceChildren(...(state.tried ? [el("p", { class: "tried" }, el("strong", {}, `You tried: ${state.tried}. `), "Here's what the checks said.")] : []), checkList(all), stopped ? el("div", {}, el("p", { class: "problem" }, "No report until this is fixed. A failed check is the answer, not something to work around."), state.sheet ? row(button("Use the right file", () => take(state.sheet!.csv))) : null) : row(button("See the report", () => go("report"))));
    say(stopped ? "A check stopped the report." : `${all.length} checks done. The report is ready.`);
  };
  const take = (text: string, tried = "") => { const f = intake(text, r); Object.assign(state, { file: f, shortcut: false, tried }); render(f); };
  // Each bad file is made for real, from the same queries and a real database.
  const trial = (label: string, make: () => Promise<string>) => button(label, () => {
    const mine = turn;
    make().then((csv) => { if (mine === turn) { take(csv, label.toLowerCase()); out.scrollIntoView({ block: "nearest" }); } },
      (e: unknown) => { if (mine === turn) out.replaceChildren(el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e))); });
  }, "btn secondary");
  const input = el("input", { type: "file", id: "file", accept: ".csv,text/csv", class: "sr" });
  input.addEventListener("change", () => { const f = input.files?.[0]; if (f) void f.text().then(take); input.value = ""; });
  const zone = el("div", { class: "drop" }, el("p", {}, el("strong", {}, "Drop the file here")), row(...(state.sheet ? [button("Use the file you just made", () => take(state.sheet!.csv))] : [button("Go back and run the queries", () => go("run"))]), el("label", { for: "file", class: "btn secondary" }, "Choose a file")), input);
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) void f.text().then(take); });
  if (state.file) render(state.file);
  return [
    title("Bring the file back."),
    el("p", { class: "lede" }, "QueryForge knows its own file by the stamp inside. On a real computer it watches the Downloads folder. A web page can't, so hand it over here."),
    zone, out,
    el("section", { class: "trials" }, el("h3", {}, "Try to break it"), el("p", { class: "hint" }, "Hand it a bad file and see if it notices."), row(
      trial("Last week's file", async () => (await loadDesk(launch, route.kit.data))(lastWeek(launch, route.add).paste).csv),
      trial("Data that stops a day early", async () => (await sideDesk(launch, lateSource(launch, route.kit.data())))(r.paste).csv),
      trial("A download that stopped partway", async () => halfFile((await loadDesk(launch, route.kit.data))(r.paste).csv)))),
  ];
}

/* ---------- the report ---------- */
function receipt(ledger: Ledger, id: string): void {
  const e = ledger.get(id), queries = run().queries.filter((q) => e.from.includes(q.id));
  const box = el("dialog", { class: "receipt", "aria-labelledby": "receipt-h" },
    el("h2", { id: "receipt-h" }, `${e.label}: ${e.text}`),
    el("p", {}, e.formula, "."),
    e.working ? el("p", { class: "working" }, `${e.working} = ${e.text}`) : null,
    e.range ? el("p", {}, `Luck alone could put it anywhere from ${whole(e.range.low)} to ${whole(e.range.high)}, 19 times out of 20.`) : null,
    el("p", { class: "hint" }, `From ${queries.map((q) => q.purpose.charAt(0).toLowerCase() + q.purpose.slice(1)).join(" and ")}. Run ${state.runId}, ${launch.window.start} to ${launch.window.end}. Every check on the file passed or is noted on the report.`),
    el("details", { class: "more" }, el("summary", {}, "See the SQL"), ...queries.map((q) => el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": q.purpose }, q.sql))),
    row(button("Close", () => box.close())));
  box.addEventListener("close", () => box.remove());
  box.addEventListener("click", (ev) => { if (ev.target === box) box.close(); });
  document.body.append(box);
  box.showModal();
}

/** One question counted several ways. The same name keeps its color, so you can watch it move. */
function compareWays(c: Compare, ledger: Ledger, num: (id: string) => HTMLElement): HTMLElement {
  const picture = el("div", { class: "way" }), pick = el("div", { class: "ways", role: "group", "aria-label": "What to count" });
  const draw = (id: string, aloud = false) => {
    state.way = id;
    const w = c.ways.find((x) => x.id === id)!, bars = w.bars.map((b) => ({ ...b, e: ledger.get(b.entry) })), far = Math.max(...bars.map((b) => b.e.range?.high ?? b.e.value)), at = (v: number) => `${(v / far) * 100}%`;
    for (const b of pick.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.way === id));
    picture.replaceChildren(el("p", { class: "way-says" }, w.verdict), el("p", {}, w.then), el("ol", {}, ...bars.map((b) => {
      const bar = el("span", { class: "bar" }), luck = el("span", { class: "luck" });
      bar.style.width = at(b.e.value);
      if (b.e.range) { luck.style.left = at(b.e.range.low); luck.style.width = at(b.e.range.high - b.e.range.low); }
      return el("li", { class: b.label === c.follow ? "follow-me" : "" }, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar, b.e.range ? luck : null), num(b.entry));
    })));
    if (aloud) say(`${w.verdict} ${w.then}`);
  };
  pick.append(...c.ways.map((w) => el("button", { type: "button", class: "way-btn", "data-way": w.id, onclick: () => draw(w.id, true) }, w.label)));
  draw(c.ways.some((w) => w.id === state.way) ? state.way : c.ways[0]!.id);
  return el("section", { class: "compare", "aria-labelledby": "compare-h" }, el("h3", { id: "compare-h" }, c.title), el("p", { class: "label" }, c.ask), pick, picture, el("p", { class: "hint" }, c.note));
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
      verdict.className = `verdict ${bad.length ? "bad" : "good"}`;
      verdict.textContent = bad.length ? `Not in the report: ${bad.join(", ")}` : "Every number here is in the report.";
    };
    text.addEventListener("input", test);
    test();
    const copied = el("span", { class: "hint", role: "status" });
    out.replaceChildren(el("label", { for: "email" }, "Draft email. Change anything you like."), text, verdict,
      row(button("Copy the email", () => void navigator.clipboard.writeText(text.value).then(() => { copied.textContent = "Copied."; }, () => { text.select(); copied.textContent = "Select and copy it yourself. Your browser didn't allow it."; }), "btn secondary"), copied),
      el("p", { class: "hint" }, "Nothing is sent from here. A person always sends it."));
  };
  const options = report.leads.map((l) => {
    const input = el("input", { type: "radio", name: "lead", value: l.id });
    input.checked = l.id === state.lead;
    input.addEventListener("change", () => { state.lead = l.id; draft(); });
    return el("label", { class: "lead" }, input, l.label);
  });
  if (state.lead) draft();
  return el("section", { class: "email" }, el("h3", {}, "What matters most?"), el("p", { class: "hint" }, "You decide. The draft follows."), el("fieldset", {}, el("legend", { class: "sr" }, "What the email should lead with"), ...options), out);
}

function reportStep(): Child[] {
  const { ledger, report, checks } = route.kit.report(state.file!.results);
  const careful = [...state.file!.checks, ...checks].filter((c) => c.status === "warn");
  const num = (id: string) => { const e = ledger.get(id); return el("button", { type: "button", class: "number", "aria-label": `${e.label}: ${e.text}. See where it comes from`, onclick: () => receipt(ledger, id) }, e.text); };
  const waiting = launch.followUps.filter((f) => !route.add.includes(f.id));
  // Panels in the same unit share one scale, so their bars can be compared. Different units each get their own.
  const values = report.panels.map((p) => p.bars.map((b) => ledger.get(b.entry)));
  const same = new Set(values.flat().map((e) => e.text.endsWith("%"))).size === 1;
  const max = values.map((v) => Math.max(...(same ? values.flat() : v).map((e) => e.value)));
  const others = KITS.filter((k) => k !== route.kit);
  const bar = (v: number, max: number) => { const b = el("span", { class: "bar" }); b.style.width = `${(v / max) * 100}%`; return b; };
  return [
    state.shortcut ? el("p", { class: "note" }, "You opened the report directly, so the queries were run and checked for you. ", button("Start from the question", () => go("ask", []), "link-btn")) : null,
    title(report.headline),
    el("p", { class: "voice" }, report.might),
    careful.length ? checkList(careful) : null,
    el("div", { class: "panels" }, ...report.panels.map((p, i) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.bars.map((b) => el("li", {}, el("span", { class: "bar-name" }, b.label), el("span", { class: "track", "aria-hidden": "true" }, bar(ledger.get(b.entry).value, max[i]!)), num(b.entry))))))),
    el("p", { class: "hint" }, report.panelNote, " Press any number to see where it comes from."),
    el("section", { class: "cannot" }, el("h3", {}, "What this report can't tell you"), el("ul", { class: "plain" }, ...report.notCovered.map((n) => el("li", {}, n)))),
    report.compare ? compareWays(report.compare, ledger, num) : null,
    // Each finding is a heading. Its table is one press away, except the one somebody just asked for.
    el("section", { class: "findings" }, el("p", { class: "label" }, "Also in the report"), ...report.grids.map((g, i) => el("details", { class: "finding-row", open: i === 0 && route.add.length > 0 }, el("summary", {}, el("h3", {}, g.title)), sheetTable(g.columns, g.rows.map((r) => [r.label, ...g.columns.slice(1).map((_, i) => (r.entries[i] ? num(r.entries[i]!) : ""))]), g.title), el("p", { class: "hint" }, g.note)))),
    ...waiting.map((f) => el("section", { class: "follow" }, el("h3", {}, f.ask), el("p", {}, "It isn't in the report yet, so it needs a new metric. Does this say what you mean?"), el("p", { class: "definition" }, f.definition), row(button("Yes, add it", () => go("copy", [...route.add, f.id]))))),
    email(report, ledger),
    ...others.map((k) => el("section", { class: "again" }, el("h3", {}, `Now run it for ${k.words.name.toLowerCase()}`), el("p", { class: "hint" }, "Same process. Different sources, metrics and report."), row(button(k.words.question, () => go("ask", [], k), "btn secondary")))),
  ];
}

/* ---------- moving between steps ---------- */
let turn = 0;
async function show(first = false): Promise<void> {
  const mine = ++turn;
  route = decodeRoute(location.hash, KITS);
  launch = route.kit.launch;
  const r = run();
  if (state.runId !== r.id) Object.assign(state, { runId: r.id, typed: "", sheet: null, file: null, shortcut: false, lead: "", way: "", tried: "" });
  const at = STEPS.indexOf(route.step);
  nav.replaceChildren(...STEPS.map((s, i) => el("li", { class: i === at ? "now" : i < at ? "done" : "" }, i < at ? el("a", { href: encodeRoute({ ...route, step: s }, KITS) || "#", onclick: (e) => { e.preventDefault(); go(s); } }, NAMES[s]) : el("span", i === at ? { "aria-current": "step" } : {}, NAMES[s]))));
  let kids: Child[];
  try {
    if (route.step === "report" && !(state.file?.ok && !route.kit.report(state.file.results).checks.some((c) => c.status === "fail"))) {
      // A shared link or a reload has no file, and a stopped file has no report. Only the first is run again.
      if (state.file) { route.step = "check"; history.replaceState(null, "", encodeRoute(route, KITS)); return await show(); }
      stage.replaceChildren(el("p", { class: "hint" }, "Running the queries…"));
      const sheet = (await loadDesk(launch, route.kit.data))(r.paste);
      if (mine !== turn) return;
      Object.assign(state, { sheet, file: intake(sheet.csv, r), shortcut: true, tried: "" });
    }
    kids = { ask, connect, copy, run: runStep, check, report: reportStep }[route.step]();
  } catch (e) {
    kids = [title("That didn't load."), el("p", { class: "problem", role: "alert" }, e instanceof Error ? e.message : String(e)), row(button("Try again", () => void show()), button("Start over", () => go("ask", []), "btn secondary"))];
  }
  stage.replaceChildren(...kids.filter((k): k is Node | string => !!k));
  document.title = `QueryForge · ${route.step === "ask" ? "What connects, and what can't" : NAMES[route.step]}`;
  if (!first) { stage.focus({ preventScroll: true }); window.scrollTo(0, 0); say(`Step ${at + 1} of ${STEPS.length}: ${NAMES[route.step]}`); }
}

app.replaceChildren(
  el("header", { class: "top" }, el("div", { class: "top-inner" }, el("div", { class: "brand" }, el("h1", {}, "QueryForge"), el("p", { class: "made-up" }, "Moosetail Media is made up.")), el("p", { class: "away" }, el("a", { href: `${PORTFOLIO}case-studies/queryforge/` }, "How I made it"), el("a", { href: PORTFOLIO }, "← Jesse's site")))),
  live,
  el("main", { id: "main", tabindex: "-1" }, el("nav", { "aria-label": "Steps" }, nav), stage),
  el("footer", {}, "Made-up company, made-up data, and the patterns in it were put there on purpose. The queries and the email are prepared ahead, with no live AI. The database is real and runs in your browser. Nothing you type or drop in leaves this page."),
);
window.addEventListener("popstate", () => void show());
// The skip link would replace the step in the address with "#main", so it moves focus without touching it.
document.querySelector<HTMLAnchorElement>('a.skip[href="#main"]')?.addEventListener("click", (e) => { e.preventDefault(); document.getElementById("main")!.focus(); });
void show(true);
