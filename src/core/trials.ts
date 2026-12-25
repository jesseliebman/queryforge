import { build, BuildError } from "./build";
import { table } from "./connect";
import type { Launch, Rows, Run } from "./types";

/** Ways to break the process on purpose. Each makes a real bad input; the ordinary checks have to catch it. */

/** The same queries, stamped for the week before. */
export function lastWeek(launch: Launch, add: string[]): Run {
  const back = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
  return build({ ...launch, window: { start: back(launch.window.start), end: back(launch.window.end) } }, add);
}

/** The data as it looks when one source hasn't loaded its last day yet. */
export function lateSource(launch: Launch, data: Rows): Rows {
  const t = table(launch, launch.trials.late);
  const day = t.columns.findIndex((c) => c.means === "day");
  return { ...data, [t.name]: (data[t.name] ?? []).filter((r) => r[day] !== launch.window.end) };
}

/** A download that stopped partway. */
export const halfFile = (csv: string) => csv.slice(0, Math.floor(csv.length * 0.6));

/** Adds the query that asks for something the table doesn't have, and returns why it was stopped. */
export function badColumn(launch: Launch, add: string[]): string[] {
  try { build({ ...launch, queries: [...launch.queries, launch.trials.bad.query] }, add); return []; }
  catch (e) { if (e instanceof BuildError) return e.problems; throw e; }
}
