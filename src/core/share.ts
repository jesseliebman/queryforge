import { type Entry, type Ledger, tokens } from "./ledger";
import type { Launch, Report, Table } from "./types";

/** Keeps inside numbers out of a partner's copy. A number is private when any source behind it is. */
export function sourcesOf(launch: Launch, e: Entry): Table[] {
  const queries = [...launch.queries, ...launch.followUps.flatMap((f) => f.queries)];
  return launch.tables.filter((t) => e.from.some((f) => f === t.name || queries.some((q) => q.id === f && new RegExp(`\\b(?:from|join)\\s+${t.name}\\b`, "i").test(q.sql))));
}
export const isPrivate = (launch: Launch, e: Entry) => sourcesOf(launch, e).some((t) => t.internal);

/** Private numbers written out in a piece of text. A number that is also a shareable one is let through. */
export function privateIn(launch: Launch, text: string, ledger: Ledger): Entry[] {
  const bare = (s: string) => s.replace("$", ""), said = new Set(tokens(text));
  const open = new Set(ledger.all().filter((e) => !isPrivate(launch, e)).map((e) => bare(e.text)));
  return ledger.all().filter((e) => isPrivate(launch, e) && said.has(bare(e.text)) && !open.has(bare(e.text)));
}

/** Inside subjects a piece of text talks about without a number, as they were written. */
export const privateTalk = (launch: Launch, text: string): { said: string; source: Table }[] =>
  launch.tables.flatMap((t) => [...new Set((t.talk ?? []).flatMap((p) => text.match(p) ?? []).map((s) => s.toLowerCase()))].map((said) => ({ said, source: t })));

export const printed = (r: Report) => [...new Set([...r.panels.flatMap((p) => p.bars.map((b) => b.entry)), ...(r.trend?.points.map((p) => p.entry) ?? []), ...r.grids.flatMap((g) => g.rows.flatMap((x) => x.entries.filter(Boolean)))])];

/** The private numbers a report would give away, in its charts and tables or in its words. Empty means it's safe to send. */
export function leaks(launch: Launch, report: Report, ledger: Ledger): Entry[] {
  const words = [report.short ?? "", report.headline, report.might ?? "", report.decide ?? "", report.panelNote, ...report.notCovered, ...report.grids.flatMap((g) => [g.title, g.note, ...g.rows.map((r) => r.label)]), ...report.leads.flatMap((l) => [l.label, l.what, l.next])].join("\n");
  return [...new Set([...printed(report).map((id) => ledger.get(id)).filter((e) => isPrivate(launch, e)), ...privateIn(launch, words, ledger)])];
}
