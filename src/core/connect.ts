import type { Launch, Meaning, Pair, Table, Unanswerable } from "./types";

const IDS: Meaning[] = ["visitor", "click", "subscriber"];
export type Link = { kind: "joins" | "totals" | "none"; on: Meaning[] };

const meanings = (t: Table) => new Set(t.columns.flatMap((c) => (c.means ? [c.means] : [])));
export function table(launch: Launch, name: string): Table {
  const t = launch.tables.find((x) => x.name === name);
  if (!t) throw new Error(`No table called ${name}`);
  return t;
}

/** Works out from the columns how closely two sources can be tied together. A shared id joins; a shared group only lines up in total. */
export function link(a: Table, b: Table): Link {
  const other = meanings(b);
  const shared = [...meanings(a)].filter((m) => other.has(m));
  const ids = shared.filter((m) => IDS.includes(m));
  if (ids.length) return { kind: "joins", on: ids };
  return shared.length ? { kind: "totals", on: shared } : { kind: "none", on: [] };
}
export const linkOf = (launch: Launch, p: Pair) => link(table(launch, p.a), table(launch, p.b));

/** The fields a question needs and its table doesn't have. Empty means it could be answered. */
export function missing(launch: Launch, u: Unanswerable): Meaning[] {
  const has = meanings(table(launch, u.table));
  return u.needs.filter((m) => !has.has(m));
}
