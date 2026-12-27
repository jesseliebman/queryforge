import type { Launch, Query, Run, Table } from "./types";

/** SQL with its strings and comments blanked out, so words inside them are not read as code. */
const bare = (sql: string) => sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ").replace(/'(?:[^']|'')*'/g, "''");

export function fill(sql: string, settings: Record<string, string>): string {
  return sql.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => settings[key] ?? whole);
}

/** Problems that stop a query from being handed over. Every column has to be written as alias.column so it can be checked. */
export function lint(sql: string, tables: Table[]): string[] {
  const out: string[] = [];
  const code = bare(sql);
  if (/\{\{|\}\}/.test(sql)) out.push("A setting was left unfilled.");
  if (code.includes(";")) out.push("Only one statement is allowed.");
  if (!/^\s*(select|with)\b/i.test(code)) out.push("It has to start with SELECT or WITH.");
  const verb = code.match(/\b(insert|update|delete|drop|alter|create|replace\s+into|attach|pragma|vacuum)\b/i);
  if (verb) out.push(`It can only read. "${verb[1]!.toUpperCase()}" changes data.`);

  const ctes = new Set([...code.matchAll(/\b(\w+)\s+as\s*\(\s*select\b/gi)].map((m) => m[1]!.toLowerCase()));
  const alias = new Map<string, Table>();
  const known = new Set<string>(ctes);
  for (const m of code.matchAll(/\b(?:from|join)\s+(\w+)(?:\s+(?:as\s+)?(?!(?:on|where|join|left|inner|group|order|limit|union)\b)(\w+))?/gi)) {
    const name = m[1]!.toLowerCase();
    known.add((m[2] ?? name).toLowerCase());
    if (ctes.has(name)) continue;
    const t = tables.find((x) => x.name === name);
    if (!t) { out.push(`There is no table called "${m[1]}".`); continue; }
    alias.set((m[2] ?? name).toLowerCase(), t);
    for (const r of t.rules) if (!r.pattern.test(sql)) out.push(`${t.name}: ${r.why}`);
  }
  for (const m of code.matchAll(/\b([a-z_]\w*)\.(\w+)/gi)) {
    const a = m[1]!.toLowerCase();
    const t = alias.get(a);
    if (t && !t.columns.some((c) => c.name === m[2]!.toLowerCase())) out.push(`${t.name} has no column called "${m[2]}".`);
    else if (!t && !known.has(a)) out.push(`"${m[1]}" isn't a table in this query.`);
  }
  return [...new Set(out)];
}

/** Short stamp made from the queries and settings, so any change makes a new run and an old download can't pass for it. */
function stamp(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return "run-" + (h >>> 0).toString(16).padStart(8, "0");
}

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
export const END = "end of query";
/** Columns that hold words. Every other column has to be a whole number, and an empty one isn't a zero. */
export const WORDS = new Set(["day", "store", "source", "channel", "campaign", "ad", "device"]);

/** Every query in one read-only paste. Each brings its own header row and an end row with its row count and the total of its numbers. */
export function bundle(id: string, queries: Query[]): string {
  const width = Math.max(3, ...queries.map((q) => q.columns.length));
  const pad = (cells: string[]) => [...cells, ...Array<string>(width - cells.length).fill("''")];
  const names = Array.from({ length: width }, (_, i) => `c${i + 1}`);
  const total = (q: Query) => q.columns.filter((c) => !WORDS.has(c)).map((c) => `COALESCE(SUM(${c}), 0)`).join(" + ") || "0";
  const parts = queries.flatMap((q, i) => {
    const lead = `SELECT ${quote(id)}${i ? "" : " AS run_id"}, ${quote(q.id)}${i ? "" : " AS query_id"}`;
    const head = pad(q.columns.map(quote)).map((c, k) => (i ? c : `${c} AS ${names[k]}`));
    return [
      `${lead}, 0${i ? "" : " AS row_no"}, ${head.join(", ")}`,
      `${lead.replace(/ AS \w+/g, "")}, ROW_NUMBER() OVER (ORDER BY ${q.columns[0]}, ${q.columns[1]}), ${pad(q.columns).join(", ")} FROM ${q.id}`,
      `${lead.replace(/ AS \w+/g, "")}, 999999, ${pad([quote(END), "COUNT(*)", total(q)]).join(", ")} FROM ${q.id}`,
    ];
  });
  const body = queries.map((q) => `-- ${q.purpose}\n${q.id} AS (\n${q.sql.trim().replace(/^/gm, "  ")}\n)`).join(",\n\n");
  return `-- ${id}. Read only. Paste all of it, run it, download the result.\nWITH\n${body}\n\n${parts.join("\nUNION ALL\n")}\nORDER BY 2, 3`;
}

/** A file somebody sends is not in the database, so a query can't read it. */
export const inDatabase = (launch: Launch) => launch.tables.filter((t) => !t.file);

export class BuildError extends Error { constructor(readonly problems: string[]) { super(problems.join(" ")); } }

/** Fills in the settings, checks every query and writes the paste. Any problem means nothing is written. */
export function build(launch: Launch, add: string[] = []): Run {
  const chosen = [...launch.queries, ...launch.followUps.filter((f) => add.includes(f.id)).flatMap((f) => f.queries)];
  const queries = chosen.map((q) => ({ ...q, sql: fill(q.sql, launch.window) }));
  const problems = queries.flatMap((q) => lint(q.sql, inDatabase(launch)).map((p) => `${q.id}: ${p}`));
  if (problems.length) throw new BuildError(problems);
  const id = stamp(`${JSON.stringify(queries)} with totals`);
  return { id, queries, paste: bundle(id, queries), window: launch.window };
}
