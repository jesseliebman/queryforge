import { build, BuildError } from "./build";
import { table } from "./connect";
import { type FileTable, sheetOf, write } from "./files";
import { shift } from "./dates";
import type { Launch, Rows, Run } from "./types";

/** Ways to break the process on purpose. Each makes a real bad input; the ordinary checks have to catch it. */

/** The same queries, stamped for the week before. */
export function lastWeek(launch: Launch, add: string[]): Run {
  return build({ ...launch, window: { start: shift(launch.window.start, -7), end: shift(launch.window.end, -7) } }, add);
}

/** The data as it looks when one source hasn't loaded its last day yet. */
export function lateSource(launch: Launch, data: Rows): Rows {
  const t = table(launch, launch.trials.late);
  const day = t.columns.findIndex((c) => c.means === "day");
  return { ...data, [t.name]: (data[t.name] ?? []).filter((r) => r[day] !== launch.window.end) };
}

/** The data with one store's day far out of line, as if somebody typed two extra zeros. */
export function oddDay(launch: Launch, data: Rows): Rows {
  const { table: name, store, day, column, total } = launch.trials.odd!, t = table(launch, name), at = (c: string) => t.columns.findIndex((x) => x.name === c || x.means === c);
  const mine = data[name]!.filter((r) => r[at("day")] === day && r[at("store")] === store), units = at(column);
  const rest = mine.reduce((s, r) => s + r.reduce<number>((n, c, i) => n + (t.columns[i]!.type === "INTEGER" ? Number(c) : 0), 0), 0) - Number(mine[0]![units]);
  return { ...data, [name]: data[name]!.map((r) => (r === mine[0] ? r.map((c, i) => (i === units ? total - rest : c)) : r)) };
}

/** A download that stopped partway. */
export const halfFile = (csv: string) => csv.slice(0, Math.floor(csv.length * 0.6));

/** Three ways a file somebody sends goes wrong: it's a day behind, its total is off, or a column got a new name. */
export function badFile(launch: Launch, data: Rows, kind: "late" | "total" | "layout"): string {
  const t = table(launch, launch.trials.file!) as FileTable, rows = data[t.name]!;
  const day = t.columns.findIndex((c) => c.means === "day");
  const sheet = sheetOf(t, kind === "late" ? rows.filter((r) => r[day] !== launch.window.end) : rows, launch.window);
  const i = t.columns.findIndex((c) => c.name === t.file.sums[0]);
  if (kind === "total") sheet.at(-1)![i] = String(Number(sheet.at(-1)![i]) + 40);
  if (kind === "layout") sheet[2] = sheet[2]!.map((h, k) => (k === i ? "Engagements" : h));
  return write(t, sheet);
}

/** Adds the query that asks for something the table doesn't have, and returns why it was stopped. */
export function badColumn(launch: Launch, add: string[]): string[] {
  try { build({ ...launch, queries: [...launch.queries, launch.trials.bad.query] }, add); return []; }
  catch (e) { if (e instanceof BuildError) return e.problems; throw e; }
}
