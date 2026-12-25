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

/** Every number written in a text, without its dollar sign. */
export const tokens = (text: string) => (text.match(/\d[\d,]*(?:\.\d+)?%?/g) ?? []).map((s) => s.replace(/,$/, ""));

/** Numbers in a draft that the report doesn't have. Dates from the window are allowed. */
export function strays(draft: string, ledger: Ledger, allowed: string[] = []): string[] {
  const ok = new Set([...ledger.all().map((e) => e.text.replace("$", "")), ...allowed]);
  return [...new Set(tokens(draft).filter((s) => !ok.has(s)))];
}
