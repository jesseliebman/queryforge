/**
 * How far luck alone could move a number, 19 times out of 20. One place, so a picture, a headline and an email can't disagree.
 * It treats people as independent, so it is the least wobble to expect. It says nothing about bias or cause.
 */
export const Z = 1.96;
export interface Range { low: number; high: number }

/** A count: its own square root is one standard error. */
export const countRange = (n: number): Range => ({ low: Math.max(0, n - Z * Math.sqrt(n)), high: n + Z * Math.sqrt(n) });
/** A share, 0 to 1, by Wilson's method, which behaves for small groups and never leaves 0 to 1. */
export function shareRange(part: number, all: number): Range {
  if (!(all > 0) || part < 0 || part > all) throw new Error(`${part} of ${all} isn't a share`);
  const p = part / all, d = 1 + Z ** 2 / all, mid = (p + Z ** 2 / (2 * all)) / d, half = (Z * Math.sqrt((p * (1 - p)) / all + Z ** 2 / (4 * all ** 2))) / d;
  return { low: Math.max(0, mid - half), high: Math.min(1, mid + half) };
}

/** Whether one count beats another by more than luck. */
export const countAhead = (a: number, b: number) => a > b && a - b > Z * Math.sqrt(a + b);
export interface Part { part: number; all: number }
/** Whether one share beats another by more than luck: the usual test for two shares, with both groups pooled. */
export function shareAhead(a: Part, b: Part): boolean {
  const pool = (a.part + b.part) / (a.all + b.all), gap = a.part / a.all - b.part / b.all;
  return gap > 0 && gap > Z * Math.sqrt(pool * (1 - pool) * (1 / a.all + 1 / b.all));
}
/** Whether one thing brings more people for each dollar than another, by more than luck. `all` is the dollars. */
export function perDollarAhead(a: Part, b: Part): boolean {
  const pool = (a.part + b.part) / (a.all + b.all), gap = a.part / a.all - b.part / b.all;
  return gap > 0 && gap > Z * Math.sqrt(pool * (1 / a.all + 1 / b.all));
}
/** Everything the front one doesn't clearly beat, itself included. More than one means it's too close to call. */
export const leaders = <T>(sorted: T[], ahead: (a: T, b: T) => boolean): T[] => sorted.filter((x, i) => i === 0 || !ahead(sorted[0]!, x));
