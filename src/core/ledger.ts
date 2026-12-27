import type { Range } from "./chance";

export interface Entry { id: string; label: string; value: number; /** As printed. */ text: string; /** In words. */ formula: string; /** With the numbers in. */ working?: string; /** How far luck alone could move it, on the same scale as `value`. */ range?: Range; from: string[] }

export const whole = (n: number) => Math.round(n).toLocaleString("en-US");
export const percent = (n: number) => `${Math.round(n * 100)}%`;

/** Every number the report and email may use. Asking for one that isn't here is an error, not a blank. */
export class Ledger {
  private entries = new Map<string, Entry>();
  add(e: Entry): Entry {
    if (this.entries.has(e.id)) throw new Error(`${e.id} is already in the ledger`);
    if (!Number.isFinite(e.value)) throw new Error(`${e.id} isn't a number`);
    this.entries.set(e.id, e);
    return e;
  }
  get(id: string): Entry {
    const e = this.entries.get(id);
    if (!e) throw new Error(`${id} isn't in the ledger`);
    return e;
  }
  all(): Entry[] { return [...this.entries.values()]; }
}

const ONES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, million: 1_000_000 };
const WORD = `(?:${[...ONES].reverse().join("|")}|${TENS.join("|")}|${Object.keys(SCALES).join("|")})`;
const SPELLED = new RegExp(`\\b((?:(?:hundred|thousand|million) +and +|${WORD}\\b[ -]+)*${WORD})\\b( +(?:dollars?|bucks|percent|per cent)\\b)?`, "gi");
function valueOf(words: string): number {
  let done = 0, now = 0;
  for (const w of words.toLowerCase().split(/[ -]+/)) {
    if (w === "hundred") now = (now || 1) * 100;
    else if (SCALES[w]) { done += (now || 1) * SCALES[w]!; now = 0; }
    else if (w !== "and") now += ONES.includes(w) ? ONES.indexOf(w) + 1 : (TENS.indexOf(w) + 2) * 10;
  }
  return done + now;
}
/** Every number in a text, in digits or spelled out: how the ledger would print it, without its dollar sign, and how it was written. A bare word under ten is everyday English ("one day"), so it's left alone. */
export const amounts = (text: string): { is: string; said: string }[] => [
  ...(text.match(/\d[\d,]*(?:\.\d+)?%?/g) ?? []).map((s) => s.replace(/,$/, "")).map((s) => ({ is: s, said: s })),
  ...[...text.matchAll(SPELLED)].map((m) => ({ n: valueOf(m[1]!), unit: m[2] ?? "", said: m[0] })).filter((x) => x.n >= 10 || x.unit).map((x) => ({ is: `${whole(x.n)}${/per ?cent/i.test(x.unit) ? "%" : ""}`, said: x.said })),
];
export const tokens = (text: string) => amounts(text).map((a) => a.is);

/** Numbers in a draft that the report doesn't have. Dates from the window are allowed. */
export function strays(draft: string, ledger: Ledger, allowed: string[] = []): string[] {
  const ok = new Set([...ledger.all().map((e) => e.text.replace("$", "")), ...allowed]);
  return [...new Set(amounts(draft).filter((a) => !ok.has(a.is)).map((a) => a.said))];
}
