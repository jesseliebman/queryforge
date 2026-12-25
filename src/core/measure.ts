import { countRange, shareRange } from "./chance";
import { type Entry, Ledger, percent, whole } from "./ledger";

export type Rec = Record<string, string>;
export const sum = (rows: Rec[], col: string) => rows.reduce((s, r) => s + Number(r[col]), 0);
export const slug = (s: string) => s.toLowerCase().replace(/\W+/g, "_");
export const by = (rows: Rec[], col: string) => [...new Set(rows.map((r) => r[col]!))];

/** The kinds of number a launch may put in its ledger. */
export function measures(ledger: Ledger) {
  const hundred = (r: { low: number; high: number }) => ({ low: r.low * 100, high: r.high * 100 });
  const from = (a: Entry, b: Entry) => [...new Set([...a.from, ...b.from])];
  const over = (id: string, label: string, part: Entry, all: Entry, print: (n: number) => string): Entry =>
    ledger.add({ id, label, value: part.value / all.value, text: print(part.value / all.value), formula: `${part.label} ÷ ${all.label.toLowerCase()}`, working: `${part.text} ÷ ${all.text}`, from: from(part, all) });
  const dollars = (n: number) => `$${n < 100 && !Number.isInteger(n) ? n.toFixed(2) : whole(n)}`;
  return {
    money: (id: string, label: string, value: number, formula: string, query: string): Entry => ledger.add({ id, label, value, text: dollars(value), formula, from: [query] }),
    costPer: (id: string, label: string, part: Entry, all: Entry): Entry => over(id, label, part, all, dollars),
    average: (id: string, label: string, part: Entry, all: Entry): Entry => over(id, label, part, all, (n) => n.toFixed(1)),
    /** `people` is for counts where one row is one person or one click, which is what the range assumes. */
    count: (id: string, label: string, value: number, formula: string, query: string, people = false): Entry => ledger.add({ id, label, value, text: whole(value), formula, ...(people && { range: countRange(value) }), from: [query] }),
    share: (id: string, label: string, part: Entry, all: Entry): Entry =>
      ledger.add({ id, label, value: part.value / all.value, text: percent(part.value / all.value), formula: `${part.label} ÷ ${all.label.toLowerCase()}`, working: `${part.text} ÷ ${all.text}`, from: from(part, all) }),
    per100: (id: string, label: string, part: Entry, all: Entry): Entry =>
      ledger.add({ id, label, value: (part.value / all.value) * 100, text: whole((part.value / all.value) * 100), formula: `${part.label} ÷ ${all.label.toLowerCase()} × 100`, working: `${part.text} ÷ ${all.text} × 100`, range: hundred(shareRange(part.value, all.value)), from: from(part, all) }),
  };
}
