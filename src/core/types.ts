import type { Ledger } from "./ledger";

/** What a column identifies. Ids single out one thing; the rest only describe a group. */
export type IdMeaning = "visitor" | "click" | "subscriber";
export type GroupMeaning = "day" | "store" | "campaign" | "channel" | "country" | "device" | "page" | "network";
export type Meaning = IdMeaning | GroupMeaning;

export interface Column { name: string; type: "TEXT" | "INTEGER"; means?: Meaning; about: string }
/** A cleanup rule every query on the table has to follow. */
export interface TableRule { pattern: RegExp; why: string }
/** A source that arrives as a file somebody sends, not from the database. */
export interface FileShape {
  name: string; format: "pdf" | "csv";
  /** The first line inside the file. It is known by this, never by its name. */
  title: string;
  /** The column headings as printed, in the order of the table's columns. */
  heads: string[];
  /** The columns its own total row adds up. */
  sums: string[];
  arrives: string;
}
export interface Table {
  name: string; label: string; /** What one row is. */ grain: string; from: string; columns: Column[]; rules: TableRule[];
  file?: FileShape;
  /** Why it stays inside the company. No number made from it may go in a partner's copy. */
  internal?: string;
  /** Ways of talking about it without a number. They can't go in a partner's copy either. */
  talk?: RegExp[];
  /** Only part of the run once this follow-up is added. */
  with?: string;
}

export type Cell = string | number | null;
export type Rows = Record<string, Cell[][]>;

export interface Query { id: string; purpose: string; columns: string[]; sql: string; /** Column that must reach the last day of the window. */ daily?: string }
/** Something a person asks for after seeing the report. It needs new queries, a file somebody sends, or both. */
export interface FollowUp { id: string; who: string; ask: string; definition: string; button: string; queries: Query[]; /** The tables that arrive as files. */ files?: string[]; /** The version it opens, if it makes one of its own. */ opens?: string }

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
  /** The outside company that gets its own copy, if there is one. */
  partner?: string;
  /** What a visitor can break: the source that loads late, a query for a column that isn't there, and a file somebody sends. */
  trials: { late: string; bad: { ask: string; hint: string; query: Query }; file?: string; /** One store's day to make strange: the total it should come to. */ odd?: { table: string; store: string; day: string; column: string; total: number } };
}

export interface Run { id: string; queries: Query[]; paste: string; window: { start: string; end: string } }
export interface Check { id: string; label: string; status: "pass" | "warn" | "fail"; detail: string }
/** One query's or file's rows, by column name. */
export type Results = Record<string, Record<string, string>[]>;

export interface Bars { title: string; bars: { label: string; entry: string }[] }
/** An empty entry prints as a blank. `few` marks a row too small to read a rate from. */
export interface Grid { title: string; columns: string[]; rows: { label: string; entries: string[]; few?: boolean }[]; note: string }
export interface Trend { title: string; points: { day: string; entry: string }[] }
/** One question, counted more than one way. Every way keeps the same names, so the picture shows who moves. */
export interface Way { id: string; label: string; bars: { label: string; entry: string }[]; /** Who leads, or that it's too close to call. */ verdict: string; /** What that would have you do. */ then: string }
export interface Compare { title: string; /** What the ways of counting add up to, in one line. */ finding: string; /** The name to follow from one way to the next. */ follow: string; ways: Way[]; note: string }
/** One thing the email can lead with. The person picks; the tool doesn't. */
export interface Lead { id: string; label: string; what: string; next: string }
export interface Report { /** A few words for the top of the screen, when the finding is too long to be one. The headline then goes under it. */ short?: string; /** A number has to be checked before the finding can be used. */ wait?: boolean; headline: string; /** What the finding could be mistaken for. */ might?: string; /** What would change a decision, and that this alone shouldn't. */ decide?: string; panels: Bars[]; /** Each panel gets its own scale, because they cover different lengths of time. */ ownScale?: boolean; panelNote: string; trend?: Trend; /** The first table with the columns that stay inside. Only our own copy prints it. */ inside?: Grid; /** One line in words that stays inside. An `entry` is a number people can press. */ ours?: (string | { entry: string })[]; compare?: Compare; grids: Grid[]; notCovered: string[]; leads: Lead[] }

/** Counted by our tracking, passed on by someone else, or a rate that hints without proving. */
export type Kind = "Counted" | "As reported" | "A hint";
export interface Card { label: string; kind: Kind; /** Missing when this cut can't have it. */ entry?: string; note: string }
export interface Choice { from: string; to: string; only: string; by: string }
export interface DrillPage { ledger: Ledger; /** A shorter headline, and the rest of it for the line under. */ short?: { title: string; rest: string }; headline: string; might: string; cards: Card[]; grids: Grid[] }
/** A version people can filter. Every choice makes its own ledger, so every number still has a receipt. */
export interface Drill { filter: string; only: string[]; by: string[]; start: Choice; note: string; make: (results: Results, choice: Choice) => DrillPage }
/** One version of the checked numbers, for one group of readers. */
export interface Output { id: string; label: string; who: string; /** The follow-up that has to be added first. */ with?: string; drill?: Drill }

/** Something nobody has decided yet: who should, and what they'd need to know. */
export interface Undecided { decides: string; note: string }
/** The product side of the build brief. A string is known. Anything else is still to be decided. */
export interface Plan { who: string; decision: string; refresh: string | Undecided; owner: string | Undecided; cost: string | Undecided; worked: string | Undecided }

/** Everything that belongs to one launch: its sources and queries, its made-up rows, its math, and its words. */
export interface Kit {
  launch: Launch;
  data: () => Rows;
  report: (results: Results) => { ledger: Ledger; checks: Check[]; report: Report };
  /** The first one is the report. */
  outputs: Output[];
  plan: Plan;
  words: { name: string; /** What the first screen is looking at, in a line. */ answer?: string; question: string; /** What a visitor is asked to do about it. */ problem?: string; /** What a file can pass every check with. Said beside the pass. */ limit?: string; connect: string; emailSubject: string; emailUnknown: string };
}
