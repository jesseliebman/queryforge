/**
 * Whether one day is far from a store's own other days. The range comes from the middle day, so one strange day, or a few, can't stretch it to fit themselves.
 * Three times is wide on purpose: opening days run high, and a strange day can be true. It catches extra zeros, not a small slip.
 */
export const TIMES = 3;
export function usualRange(values: number[]): { low: number; high: number } {
  const s = [...values].sort((a, b) => a - b), half = Math.floor(s.length / 2), middle = s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2;
  return { low: Math.ceil(middle / TIMES), high: Math.floor(middle * TIMES) };
}
