import type { ResultRow } from "./types";
import { MIN_SAMPLE } from "./validate";

/**
 * What a player would have to cost. The data has no cost, so every cost here was typed by the visitor. The only thing
 * taken from the data is the share of players kept, with its range, from the result already on screen.
 */
export const MOST = 1_000_000;

export type Typed = { kind: "blank" } | { kind: "cost"; value: number } | { kind: "problem"; message: string };

/** Reads what was typed. Anything it isn't sure of is a problem, never a guess: "4,50" could be 4.50 or 450. */
export function readCost(text: string): Typed {
  const t = text.trim().replace(/^\$\s*/, "");
  if (!text.trim()) return { kind: "blank" };
  if (!/^(\d+|\d{1,3}(,\d{3})+)?(\.\d{1,2})?$/.test(t) || !t) return { kind: "problem", message: "Type a number, like 4.50." };
  const value = Number(t.replace(/,/g, ""));
  return value > MOST ? { kind: "problem", message: "Use $1,000,000 or less." } : { kind: "cost", value };
}

export interface CostRow {
  label: string;
  n: number;
  /** Too few players to give a rate, so no cost can be worked out. */
  few: boolean;
  /** Typed by the visitor. */
  cost?: number;
  /** Cost divided by the share kept, and the same with each end of the share's likely range. */
  perKept?: number;
  range?: [number, number];
  /**
   * Below this cost a player, the channel clearly wins against every other typed cost. In whole cents, rounded down.
   * 0 means no cost would do it. Missing when no other cost is typed.
   */
  winsUnder?: number;
}

export interface CostAnswer {
  rows: CostRow[];
  /** How many usable costs were typed. */
  typed: number;
  /** The cheapest per player kept, when its range is clear of every other one. */
  winner?: string;
}

export function costPerKept(rates: ResultRow[], metric: string, costs: Record<string, number | undefined>): CostAnswer {
  const enough = (r: ResultRow) => r.n >= MIN_SAMPLE && !!r.ranges[metric] && r.ranges[metric]![0] > 0;
  const typedFor = (r: ResultRow) => (enough(r) ? costs[r.dims.channel!] : undefined);
  const typed = rates.filter((r) => typedFor(r) !== undefined);
  let winner: string | undefined;
  const rows = rates.map((r): CostRow => {
    const label = r.dims.channel!;
    if (!enough(r)) return { label, n: r.n, few: true };
    const [lo, hi] = r.ranges[metric]!;
    const cost = typedFor(r);
    const others = typed.filter((o) => o !== r).map((o) => typedFor(o)! / o.ranges[metric]![1]);
    const limit = others.length ? lo * Math.min(...others) : undefined;
    if (cost !== undefined && limit !== undefined && cost < limit) winner = label;
    return {
      label, n: r.n, few: false,
      ...(cost !== undefined && { cost, perKept: cost / r.values[metric]!, range: [cost / hi, cost / lo] as [number, number] }),
      ...(limit !== undefined && { winsUnder: Math.floor(limit * 100) / 100 }),
    };
  });
  return { rows: [...rows.filter((r) => !r.few), ...rows.filter((r) => r.few)], typed: typed.length, ...(winner && { winner }) };
}
