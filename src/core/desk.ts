import type { Database, SqlJsStatic } from "sql.js";
import { inDatabase } from "./build";
import { toCsv } from "./csv";
import type { Cell, Launch, Rows } from "./types";

/** The SQL tool stops here without saying so, as real ones do. Intake treats a full result as cut off. */
export const ROW_LIMIT = 1000;
export interface Sheet { columns: string[]; rows: Cell[][]; csv: string }

/** The stand-in SQL tool: a real database in memory, loaded with the made-up tables. */
export function openDesk(SQL: SqlJsStatic, launch: Launch, data: Rows): (sql: string) => Sheet {
  const db: Database = new SQL.Database();
  for (const t of inDatabase(launch)) {
    db.run(`CREATE TABLE ${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(", ")})`);
    const insert = db.prepare(`INSERT INTO ${t.name} VALUES (${t.columns.map(() => "?").join(",")})`);
    db.run("BEGIN");
    for (const r of data[t.name] ?? []) insert.run(r);
    db.run("COMMIT");
    insert.free();
  }
  db.run("PRAGMA query_only = 1");
  return (sql) => {
    const res = db.exec(sql)[0];
    if (!res) return { columns: [], rows: [], csv: "" };
    const rows = (res.values as Cell[][]).slice(0, ROW_LIMIT);
    return { columns: res.columns, rows, csv: toCsv(res.columns, rows) };
  };
}
