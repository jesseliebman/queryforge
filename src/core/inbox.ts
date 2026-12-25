import { parseCsv } from "./csv";
import { END } from "./build";
import { type FileTable, makeFile, takeFile } from "./files";
import { intake } from "./intake";
import { readPdf } from "./pdf";
import { badFile } from "./trials";
import type { Check, Launch, Rows, Run } from "./types";

/** The files that land for a partner's report, one of them wrong. The mistake is a real bad file, and the ordinary checks are what catch it. */
export const QUERY = "query";
/** Which file is wrong, and how. They go from one you can see to one you can't. */
export const MISTAKES = [{ file: "partner_report", kind: "late" }, { file: QUERY, kind: "week" }, { file: "partner_report", kind: "total" }] as const;
export type Texts = Record<string, string>;

/** `now` and `old` are this run's download and last week's. Without a mistake, every file is right. */
export function land(launch: Launch, files: FileTable[], data: Rows, now: string, old: string, mistake?: (typeof MISTAKES)[number]): Texts {
  const texts: Texts = { [QUERY]: now, ...Object.fromEntries(files.map((t) => [t.name, makeFile(t, data[t.name]!, launch.window)])) };
  if (mistake) texts[mistake.file] = mistake.kind === "week" ? old : badFile(launch, data, mistake.kind);
  return texts;
}
/** What the ordinary checks say about one file. */
export const verdict = (launch: Launch, files: FileTable[], run: Run, name: string, text: string): { ok: boolean; checks: Check[] } =>
  name === QUERY ? intake(text, run) : takeFile(files.find((t) => t.name === name)!, text, launch.window);

/** The rows as somebody would see them on opening the file, right or wrong. A query download holds several tables, so one is named. */
export function open(text: string, query = ""): { heads: string[]; rows: string[][]; total?: string[] } {
  const all = text.startsWith("%PDF") ? readPdf(text) : parseCsv(text);
  if (all[0]?.[0] === "run_id") {
    const mine = all.filter((r) => r[1] === query), heads = mine.find((r) => r[2] === "0")!.slice(3).filter(Boolean);
    return { heads: heads.map((h) => h[0]!.toUpperCase() + h.slice(1)), rows: mine.filter((r) => r[2] !== "0" && r[3] !== END).map((r) => r.slice(3, 3 + heads.length)) };
  }
  const [, , heads = [], ...rest] = all, total = rest.find((r) => r[0] === "Total");
  return { heads, rows: rest.filter((r) => r !== total), total };
}
