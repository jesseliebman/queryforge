const DAY = 86_400_000;
export const shift = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10);
export function days({ start, end }: { start: string; end: string }): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = shift(d, 1)) out.push(d);
  return out;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const short = (day: string) => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8))}`;
export const span = (from: string, to: string) => (from === to ? short(from) : `${short(from)} to ${from.slice(0, 7) === to.slice(0, 7) ? Number(to.slice(8)) : short(to)}`);
/** The chosen days, cut into the launch's own weeks. A week at the edge can be shorter. */
export const weeks = (window: { start: string; end: string }, from: string, to: string): string[][] =>
  days(window).reduce<string[][]>((w, d, i) => { (w[Math.floor(i / 7)] ??= []).push(d); return w; }, []).map((w) => w.filter((d) => d >= from && d <= to)).filter((w) => w.length);
