import initSqlJs from "sql.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm?url";
import { openDesk, type Sheet } from "../core/desk";
import type { Launch, Rows } from "../core/types";

let desk: Promise<(sql: string) => Sheet> | null = null;
/** Loads the database the first time it's needed. It comes from this site, not from anyone else's. A failed load can be tried again. */
export function loadDesk(launch: Launch, data: () => Rows): Promise<(sql: string) => Sheet> {
  desk ??= initSqlJs({ locateFile: () => wasm }).then((SQL) => openDesk(SQL, launch, data())).catch((e: unknown) => { desk = null; throw e; });
  return desk;
}
