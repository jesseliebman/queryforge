import initSqlJs, { type SqlJsStatic } from "sql.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm?url";
import { openDesk, type Sheet } from "../core/desk";
import type { Launch, Rows } from "../core/types";

let engine: Promise<SqlJsStatic> | null = null;
const desks = new Map<string, (sql: string) => Sheet>();
/** Loads the database the first time it's needed. It comes from this site, not from anyone else's. A failed load can be tried again. */
const loadEngine = () => (engine ??= initSqlJs({ locateFile: () => wasm }).catch((e: unknown) => { engine = null; throw e; }));

export async function loadDesk(launch: Launch, data: () => Rows): Promise<(sql: string) => Sheet> {
  const SQL = await loadEngine();
  const desk = desks.get(launch.id) ?? openDesk(SQL, launch, data());
  desks.set(launch.id, desk);
  return desk;
}
/** A separate database, for data that is wrong on purpose. The normal one is never touched. */
export const sideDesk = async (launch: Launch, data: Rows) => openDesk(await loadEngine(), launch, data);
