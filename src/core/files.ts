import { parseCsv, toCsv } from "./csv";
import { days, short } from "./dates";
import { readPdf, writePdf } from "./pdf";
import type { Cell, Check, FileShape, Launch, Table } from "./types";

/** Sources that arrive as a file somebody sends. Each is recognized by what is inside it, then has to cover the dates and agree with its own total. */
export type FileTable = Table & { file: FileShape };
export interface FileIn { ok: boolean; checks: Check[]; rows: Record<string, string>[] }

const TOTAL = "Total";
const isFile = (t: Table): t is FileTable => !!t.file;
/** The files this run needs, with the follow-ups that were added. */
export const filesFor = (launch: Launch, add: string[]) => launch.tables.filter(isFile).filter((t) => !t.with || add.includes(t.with));

export const sheetOf = (t: FileTable, rows: Cell[][], window: Launch["window"]): string[][] => [
  [t.file.title], [`${window.start} to ${window.end}`], t.file.heads,
  ...rows.map((r) => r.map(String)),
  t.columns.map((c, i) => (i === 0 ? TOTAL : t.file.sums.includes(c.name) ? String(rows.reduce((s, r) => s + Number(r[i]), 0)) : "-")),
];
export const write = (t: FileTable, sheet: string[][]) => (t.file.format === "pdf" ? writePdf(sheet) : toCsv(sheet[0]!, sheet.slice(1)));
export const makeFile = (t: FileTable, rows: Cell[][], window: Launch["window"]) => write(t, sheetOf(t, rows, window));

const read = (text: string) => (text.startsWith("%PDF") ? readPdf(text) : parseCsv(text));
/** Which source a file belongs to, going by the title inside it. */
export const recognize = (tables: FileTable[], text: string) => { const title = read(text)[0]?.[0]; return tables.find((t) => t.file.title === title); };

export function takeFile(t: FileTable, text: string, window: Launch["window"]): FileIn {
  const [, , heads = [], ...body] = read(text);
  const stop = (id: string, label: string, detail: string): FileIn => ({ ok: false, checks: [{ id: `${t.name}.${id}`, label, status: "fail", detail }], rows: [] });
  const odd = heads.filter((h) => !t.file.heads.includes(h)), gone = t.file.heads.filter((h) => !heads.includes(h));
  if (odd.length || gone.length) return stop("layout", `${t.label}: the layout changed`, `${gone.length ? `Missing: ${gone.join(", ")}. ` : ""}${odd.length ? `New: ${odd.join(", ")}. ` : ""}Somebody has to say what the new columns mean.`);

  const at = t.file.heads.map((h) => heads.indexOf(h));
  const total = body.find((r) => r[at[0]!] === TOTAL), lines = body.filter((r) => r !== total);
  const rows = lines.map((r) => Object.fromEntries(t.columns.map((c, i) => [c.name, r[at[i]!] ?? ""])));
  const day = t.columns.find((c) => c.means === "day")!.name;
  const has = new Set(rows.map((r) => r[day])), want = days(window), lost = want.filter((d) => !has.has(d));
  if (lost.length) return stop("dates", `${t.label}: days are missing`, `${lost.length > 3 ? `${lost.length} days are` : `${lost.map(short).join(" and ").replace(/ and (?=.* and )/g, ", ")} ${lost.length === 1 ? "is" : "are"}`} missing. The report needs every day through ${short(window.end)}.`);
  for (const col of t.file.sums) {
    const i = t.columns.findIndex((c) => c.name === col), head = t.file.heads[i]!;
    const sum = rows.reduce((s, r) => s + Number(r[col]), 0), says = Number(total?.[at[i]!]);
    if (sum !== says) return stop("total", `${t.label}: the total doesn't match its own days`, `${head}: the days add up to ${sum.toLocaleString("en-US")}, the total says ${Number.isFinite(says) ? says.toLocaleString("en-US") : "nothing"}. Ask who sent it which is right.`);
  }
  return { ok: true, checks: [{ id: t.name, label: `${t.label}: right file, every day, and its total adds up`, status: "pass", detail: `Recognized by the title inside it. ${want.length} days, up to ${window.end}.` }], rows };
}
