import { runQuery } from "./execute";
import type { Registry, ResultRow, Row } from "./types";
import { MIN_SAMPLE } from "./validate";

/** One group measured one way. Everything here comes from the engine. */
export interface MeaningCell {
  value: number;
  percent: string;
  /** The 95% range as whole percents, for example "57 to 63". */
  range: string;
  n: number;
  leads: boolean;
}

export interface MeaningComparison {
  /** The leader when "stick around" means playing, then the leader when it means paying. */
  groups: { label: string; playing: MeaningCell; paying: MeaningCell }[];
}

export const PLAYING = "retention_d90";
export const PAYING = "paid_retention_d90";

/**
 * The same channels under two meanings of "stick around". The two shown are whoever leads under each meaning, so the
 * pair is found, not chosen. Returns nothing unless the leader really changes and each lead is clear of the other
 * group's range, because "it depends on the meaning" would then not be true of this data.
 */
export function compareMeanings(rows: Row[], reg: Registry): MeaningComparison | undefined {
  const measure = (id: string) =>
    (runQuery({ metrics: [id], dimensions: ["channel"], filters: [] }, rows, reg).result?.rows ?? [])
      .filter((r) => r.n >= MIN_SAMPLE && r.values[id] != null && r.ranges[id])
      .sort((a, b) => (b.values[id] as number) - (a.values[id] as number));
  const play = measure(PLAYING);
  const pay = measure(PAYING);
  const first = play[0]?.dims.channel;
  const second = pay[0]?.dims.channel;
  if (!first || !second || first === second) return undefined;
  const at = (set: ResultRow[], label: string) => set.find((r) => r.dims.channel === label);
  const [playA, playB, payA, payB] = [at(play, first), at(play, second), at(pay, first), at(pay, second)];
  if (!playA || !playB || !payA || !payB) return undefined;
  if (playA.ranges[PLAYING]![0] <= playB.ranges[PLAYING]![1] || payB.ranges[PAYING]![0] <= payA.ranges[PAYING]![1]) return undefined;
  const cell = (r: ResultRow, id: string, leads: boolean): MeaningCell => {
    const [lo, hi] = r.ranges[id]!;
    const value = r.values[id] as number;
    return { value, percent: `${Math.round(value * 100)}%`, range: `${Math.round(lo * 100)} to ${Math.round(hi * 100)}`, n: r.n, leads };
  };
  return {
    groups: [
      { label: first, playing: cell(playA, PLAYING, true), paying: cell(payA, PAYING, false) },
      { label: second, playing: cell(playB, PLAYING, false), paying: cell(payB, PAYING, true) },
    ],
  };
}
