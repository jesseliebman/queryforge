import { linkOf, table } from "./connect";
import { filesFor } from "./files";
import type { Ledger } from "./ledger";
import type { Kit, Run, Undecided } from "./types";

/** What a team would need to turn a run done by hand into an automatic one. Written from the run itself, so it can't drift from it. */
export function buildBrief(kit: Kit, run: Run, add: string[], ledger: Ledger): string {
  const { launch } = kit, files = filesFor(launch, add);
  const used = launch.tables.filter((t) => !t.with || add.includes(t.with)), names = new Set(used.map((t) => t.name));
  const kind = { joins: "joins on", totals: "only lines up by", none: "can't be connected" };
  const seen = new Set<string>();
  const defined = ledger.all().filter((e) => { const k = `${e.formula}|${e.from.join()}`; return !seen.has(k) && seen.add(k); });
  const say = (x: string | Undecided) => (typeof x === "string" ? x : `To be decided. ${x.decides} should decide. ${x.note}`), { plan } = kit;
  const asked = launch.followUps.filter((f) => add.includes(f.id)).map((f) => `- ${f.who}: ${f.ask}`);
  return [
    `# ${kit.words.question}`, `Written from ${run.id}, ${run.window.start} to ${run.window.end}. Made-up company, made-up data.`,
    "## Who it's for", [plan.who, ...(asked.length ? [asked.join("\n")] : [])].join("\n\n"),
    "## The decision it supports", plan.decision,
    "## How often it refreshes", say(plan.refresh),
    "## Who owns it", say(plan.owner),
    "## What it costs to keep running", say(plan.cost),
    "## How we'd know it worked", say(plan.worked),
    "## Still done by hand", ["Paste the queries, run them and download the result.", ...files.map((t) => `Get ${t.file.name} (${t.file.format.toUpperCase()}). ${t.file.arrives}`)].map((s) => `- ${s}`).join("\n"),
    "## Sources", used.map((t) => [`- **${t.label}** (\`${t.name}\`): ${t.grain.toLowerCase()}. From: ${t.from}.`, ...(t.internal ? [`  - Keep inside: ${t.internal}`] : []), ...t.rules.map((r) => `  - Rule: ${r.why}`)].join("\n")).join("\n"),
    "## How they connect", launch.pairs.filter((p) => names.has(p.a) && names.has(p.b)).map((p) => { const l = linkOf(launch, p); return `- ${table(launch, p.a).label} + ${table(launch, p.b).label}: ${kind[l.kind]} ${l.on.join(", ")}. ${p.say}`; }).join("\n"),
    "## What it can't answer", launch.cannot.map((c) => `- ${c.ask} ${c.say}`).join("\n"),
    "## Checks to keep", ["The result carries the stamp of its own run.", "Every query's row count matches the database's count.", "Every daily source reaches the last day.", ...files.map((t) => `${t.label}: the known columns, every day, and a total that matches its days.`), ...(launch.partner ? [`Nothing in ${launch.partner}'s copy comes from a source marked keep inside.`] : [])].map((s) => `- ${s}`).join("\n"),
    "## How numbers are worked out", defined.map((e) => `- ${e.label}: ${e.formula}`).join("\n"),
    "## Queries", run.queries.map((q) => `### ${q.purpose}\n\n\`\`\`sql\n${q.sql}\n\`\`\``).join("\n\n"),
  ].join("\n\n") + "\n";
}
