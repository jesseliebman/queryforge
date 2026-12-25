import type { Ledger } from "./ledger";

/** What a column identifies. Ids single out one thing; the rest only describe a group. */
export type IdMeaning = "visitor" | "click" | "subscriber";
export type GroupMeaning = "day" | "store" | "campaign" | "channel" | "country" | "device" | "trailer" | "seller" | "region";
export type Meaning = IdMeaning | GroupMeaning;

export interface Column { name: string; type: "TEXT" | "INTEGER"; means?: Meaning; about: string }
/** A cleanup rule every query on the table has to follow. */
export interface TableRule { pattern: RegExp; why: string }
export interface Table { name: string; label: string; /** What one row is. */ grain: string; from: string; columns: Column[]; rules: TableRule[] }

export type Cell = string | number | null;
export type Rows = Record<string, Cell[][]>;

export interface Query { id: string; purpose: string; columns: string[]; sql: string; /** Column that must reach the last day of the window. */ daily?: string }
export interface FollowUp { id: string; ask: string; definition: string; query: Query }

export interface Pair { a: string; b: string; say: string }
export interface Unanswerable { ask: string; /** The table that would have to carry it, and what it would need. */ table: string; needs: Meaning[]; say: string }

export interface Launch {
  id: string;
  window: { start: string; end: string };
  tables: Table[];
  pairs: Pair[];
  cannot: Unanswerable[];
  queries: Query[];
  followUps: FollowUp[];
  /** What a visitor can break: the source that loads late, and a query for a column that isn't there. */
  trials: { late: string; bad: { ask: string; hint: string; query: Query } };
}

export interface Run { id: string; queries: Query[]; paste: string; window: { start: string; end: string } }
export interface Check { id: string; label: string; status: "pass" | "warn" | "fail"; detail: string }
/** One query's rows, back from the file, by column name. */
export type Results = Record<string, Record<string, string>[]>;

export interface Bars { title: string; bars: { label: string; entry: string }[] }
export interface Grid { title: string; columns: string[]; rows: { label: string; entries: string[] }[]; note: string }
/** One question, counted more than one way. Every way keeps the same names, so the picture shows who moves. */
export interface Way { id: string; label: string; bars: { label: string; entry: string }[]; /** Who leads, or that it's too close to call. */ verdict: string; /** What that would have you do. */ then: string }
export interface Compare { title: string; ask: string; /** The name to follow from one way to the next. */ follow: string; ways: Way[]; note: string }
/** One thing the email can lead with. The person picks; the tool doesn't. */
export interface Lead { id: string; label: string; what: string; next: string }
export interface Report { headline: string; might: string; panels: Bars[]; panelNote: string; compare?: Compare; grids: Grid[]; notCovered: string[]; leads: Lead[] }

/** Everything that belongs to one launch: its sources and queries, its made-up rows, its math, and its words. */
export interface Kit {
  launch: Launch;
  data: () => Rows;
  report: (results: Results) => { ledger: Ledger; checks: Check[]; report: Report };
  words: { name: string; eyebrow: string; question: string; problem: string; connect: string; emailSubject: string; emailUnknown: string };
}
