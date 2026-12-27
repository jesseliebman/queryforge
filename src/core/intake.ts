import { END, WORDS } from "./build";
import { parseCsv } from "./csv";
import { ROW_LIMIT } from "./desk";
import type { Check, Results, Run } from "./types";

export interface Intake { ok: boolean; checks: Check[]; results: Results }
/** Fewer people than this and a rate is mostly luck. */
export const SMALL_GROUP = 30;

/** Recognizes a file by the stamp inside it, never its name, then splits and checks it. A failed check means no report. */
export function intake(text: string, run: Run): Intake {
  const checks: Check[] = [];
  const add = (id: string, label: string, status: Check["status"], detail: string) => void checks.push({ id, label, status, detail });
  const stop = (label: string, detail: string): Intake => { add("stamp", label, "fail", detail); return { ok: false, checks, results: {} }; };

  const [head, ...body] = parseCsv(text);
  if (head?.[0] !== "run_id" || head[1] !== "query_id" || head[2] !== "row_no") return stop("This isn't one of ours", "It has no run stamp, so it was left alone.");
  // A download can stop in the middle of a stamp. That is a cut-off file, not another run's.
  const end = body.at(-1);
  if (body.length > 1 && end?.length === 1 && run.id.startsWith(end[0]!)) body.pop();
  const stamps = [...new Set(body.map((r) => r[0] ?? ""))];
  if (stamps.length !== 1 || stamps[0] !== run.id) return stop("This file is from a different run", `The stamp inside says ${stamps.join(", ") || "nothing"}. This report needs ${run.id}.`);
  add("stamp", "It's the right file", "pass", `Recognized by the stamp inside it, ${run.id}. The file name doesn't matter.`);

  const full = body.length >= ROW_LIMIT;
  add("limit", full ? "The SQL tool may have cut this off" : "Nothing was cut off", full ? "fail" : "pass", `${body.length.toLocaleString("en-US")} rows. The SQL tool stops at ${ROW_LIMIT.toLocaleString("en-US")}.`);

  const results: Results = {};
  const broken: string[] = [], garbled: string[] = [], changed: string[] = [];
  for (const q of run.queries) {
    const mine = body.filter((r) => r[1] === q.id);
    const names = mine.find((r) => r[2] === "0")?.slice(3);
    const end = mine.find((r) => r[3] === END);
    const rows = mine.filter((r) => r[2] !== "0" && r !== end);
    if (!names || !end || Number(end[4]) !== rows.length || q.columns.some((c, i) => names[i] !== c)) { broken.push(q.id); continue; }
    results[q.id] = rows.map((r) => Object.fromEntries(q.columns.map((c, i) => [c, (r[i + 3] ?? "").replace(/^'(?=-\d)/, "")])));
    const counts = q.columns.filter((c) => !WORDS.has(c)), before = garbled.length;
    results[q.id]!.forEach((row, i) => { for (const c of counts) if (!/^-?\d+$/.test(row[c]!)) garbled.push(`${q.id}, row ${rows[i]![2]}: ${c} ${row[c] ? `says "${row[c]}"` : "is empty"}`); });
    if (garbled.length > before) continue;
    const says = Number((end[5] || "none").replace(/^'(?=-\d)/, "")), adds = results[q.id]!.reduce((t, row) => counts.reduce((n, c) => n + Number(row[c]), t), 0);
    if (says !== adds) changed.push(`${q.id} adds up to ${adds.toLocaleString("en-US")}, but the database counted ${Number.isNaN(says) ? "nothing" : says.toLocaleString("en-US")}`);
  }
  const n = run.queries.length;
  const more = garbled.length > 3 ? `, and ${garbled.length - 3} more` : "";
  if (garbled.length) add("numbers", "Something that should be a number isn't", "fail", `${garbled.slice(0, 3).join("; ")}${more}. Run the paste again.`);
  if (changed.length) add("totals", "A number changed after the download", "fail", `${changed.join("; ")}. Run the paste again.`);
  add("whole", broken.length ? "Part of the file is missing" : `All ${n} queries came back whole`, broken.length ? "fail" : "pass", broken.length ? `Incomplete: ${broken.join(", ")}. Run the paste again.` : "Each one's row count and total match what the database gave.");

  const late: string[] = [];
  for (const q of run.queries) {
    if (!q.daily || !results[q.id]) continue;
    const last = results[q.id]!.map((r) => r[q.daily!]!).sort().at(-1) ?? "nothing";
    if (last !== run.window.end) late.push(`${q.id} stops at ${last}`);
  }
  add("fresh", late.length ? "The data stops early" : "The data is up to date", late.length ? "fail" : "pass", late.length ? `${late.join("; ")}. The report runs to ${run.window.end}.` : `Every daily source reaches ${run.window.end}.`);
  return { ok: checks.every((c) => c.status !== "fail"), checks, results };
}
