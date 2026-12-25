import { runQuery } from "./execute";
import type { Registry, ResultRow, Row } from "./types";
import { MIN_SAMPLE } from "./validate";

/** One group measured one way. Everything here comes from the engine. */
export interface MeaningCell {
  value: number;
  percent: string;
  /** The 95% range as whole percents, for example "57 to 63". */
  range: string;
  /** The same range unrounded, for drawing. */
  bounds: [number, number];
  n: number;
  leads: boolean;
}

export interface MeaningComparison {
  /** The leader when "stick around" means playing, then the leader when it means paying. */
  groups: { label: string; playing: MeaningCell; paying: MeaningCell }[];
}

export const PLAYING = "retention_d90";
export const PAYING = "paid_retention_d90";
/** Leaves out Season Pass players, who paid up front and so count as paying whether or not they still play. */
const FREE_ONLY = { dimension: "plan", values: ["Free"] };

const byChannel = (id: string, freeOnly: boolean, rows: Row[], reg: Registry): ResultRow[] =>
  runQuery({ metrics: [id], dimensions: ["channel"], filters: freeOnly ? [FREE_ONLY] : [] }, rows, reg).result?.rows ?? [];

/** One channel in the third result: everyone, then free players only. */
export interface PassFreeRow {
  label: string;
  /** Missing when there are too few players to give a rate. */
  everyone?: string;
  /** Free players old enough to measure. */
  n: number;
  /** Missing when there are too few free players to give a rate. */
  free?: { value: number; percent: string; range: string };
}

export interface PassFreeComparison {
  /** The leader on playing and the leader on paying, in that order, as on the comparison before. */
  pair: [string, string];
  /** Share of the paying leader's players who bought a pass. */
  passShare: string;
  /** Every channel, highest rate among free players first. Channels with too few are last. */
  rows: PassFreeRow[];
}

/**
 * Who still pays once the prepaid passes are taken out. Returns nothing unless that really turns the result round, with
 * the two ranges clear of each other, because the page says it does.
 */
export function withoutPasses(rows: Row[], reg: Registry): PassFreeComparison | undefined {
  const both = compareMeanings(rows, reg);
  if (!both) return undefined;
  const everyone = byChannel(PAYING, false, rows, reg);
  const free = byChannel(PAYING, true, rows, reg);
  const at = (label: string) => free.find((r) => r.dims.channel === label && r.n >= MIN_SAMPLE);
  const pair: [string, string] = [both.groups[0]!.label, both.groups[1]!.label];
  const [first, second] = pair.map(at);
  if (!first || !second || first.ranges[PAYING]![0] <= second.ranges[PAYING]![1]) return undefined;
  const table = everyone.map((r): PassFreeRow => {
    const f = free.find((x) => x.dims.channel === r.dims.channel);
    const cell = f && f.n >= MIN_SAMPLE ? asCell(f, PAYING, false) : undefined;
    return { label: r.dims.channel!, ...(r.n >= MIN_SAMPLE && { everyone: asCell(r, PAYING, false).percent }), n: f?.n ?? 0, ...(cell && { free: { value: cell.value, percent: cell.percent, range: cell.range } }) };
  });
  const total = everyone.find((r) => r.dims.channel === pair[1])!.n;
  return { pair, passShare: `${Math.round((1 - second.n / total) * 100)}%`, rows: table.sort((a, b) => (b.free?.value ?? -1) - (a.free?.value ?? -1)) };
}

const asCell = (r: ResultRow, id: string, leads: boolean): MeaningCell => {
  const [lo, hi] = r.ranges[id]!;
  const value = r.values[id] as number;
  return { value, percent: `${Math.round(value * 100)}%`, range: `${Math.round(lo * 100)} to ${Math.round(hi * 100)}`, bounds: [lo, hi], n: r.n, leads };
};

/**
 * The same channels under two meanings of "stick around". The two shown are whoever leads under each meaning, so the
 * pair is found, not chosen. Returns nothing unless the leader really changes and each lead is clear of the other
 * group's range, because "it depends on the meaning" would then not be true of this data.
 */
export function compareMeanings(rows: Row[], reg: Registry): MeaningComparison | undefined {
  const measure = (id: string) =>
    byChannel(id, false, rows, reg)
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
  return {
    groups: [
      { label: first, playing: asCell(playA, PLAYING, true), paying: asCell(payA, PAYING, false) },
      { label: second, playing: asCell(playB, PLAYING, false), paying: asCell(payB, PAYING, true) },
    ],
  };
}

/** One channel, measured both ways. */
export interface BothRow {
  label: string;
  /** Players old enough to measure. */
  n: number;
  /** Both missing when there are too few players to give a rate. */
  playing?: MeaningCell;
  paying?: MeaningCell;
}

export interface BothMeasures {
  /** Every channel, most still playing first among everyone. The order doesn't change when passes are left out. */
  rows: BothRow[];
  /** The channel clear of every other one on that measure. Missing when the ranges overlap. */
  mostPlaying?: string;
  mostPaying?: string;
}

/** Playing and paying for every channel, for everyone or for free players only. */
export function bothMeasures(rows: Row[], reg: Registry, freeOnly: boolean): BothMeasures {
  const play = byChannel(PLAYING, freeOnly, rows, reg);
  const pay = byChannel(PAYING, freeOnly, rows, reg);
  const clearLeader = (set: ResultRow[], id: string) => {
    const [top, ...others] = set.filter((r) => r.n >= MIN_SAMPLE && r.ranges[id]).sort((a, b) => (b.values[id] as number) - (a.values[id] as number));
    return top && others.length && others.every((o) => top.ranges[id]![0] > o.ranges[id]![1]) ? top.dims.channel : undefined;
  };
  const mostPlaying = clearLeader(play, PLAYING);
  const mostPaying = clearLeader(pay, PAYING);
  const order = byChannel(PLAYING, false, rows, reg);
  const enough = order.filter((r) => r.n >= MIN_SAMPLE);
  return {
    rows: [...enough, ...order.filter((r) => r.n < MIN_SAMPLE)].map((o): BothRow => {
      const label = o.dims.channel!;
      const [a, b] = [play, pay].map((set) => set.find((r) => r.dims.channel === label));
      if (!a || !b || Math.min(a.n, b.n) < MIN_SAMPLE) return { label, n: a?.n ?? 0 };
      return { label, n: a.n, playing: asCell(a, PLAYING, label === mostPlaying), paying: asCell(b, PAYING, label === mostPaying) };
    }),
    ...(mostPlaying && { mostPlaying }),
    ...(mostPaying && { mostPaying }),
  };
}
