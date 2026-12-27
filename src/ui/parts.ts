import type { Check } from "../core/types";
import { type Child, el, scroller } from "./dom";

/** The small pieces every screen is made of. */
/** A word with a hyphen stays on one line. */
export const unbroken = (text: string) => text.split(/(\w+-\w+)/).map((t, i) => (i % 2 ? el("span", { class: "whole" }, t) : t));
export const title = (text: string) => el("h2", { class: "finding" }, ...unbroken(text));
/** A long note, with its first sentence bold on a phone so it can be skimmed. */
export const firstBold = (text = ""): Child[] => { const at = text.indexOf(". ") + 1; return at ? [el("span", { class: "first" }, text.slice(0, at)), text.slice(at)] : [text]; };
const DOERS = { ai: "AI", rule: "A rule", person: "A person" };
export type Doer = [keyof typeof DOERS, string];
/** Who does what on this step, in a few words. AI's part is always said to be done ahead, because nothing here is live. */
export const who = (...parts: Doer[]) => el("p", { class: "doers" }, ...parts.map(([d, does]) => el("span", {}, el("b", { class: d }, DOERS[d]), ` ${does}`)));
export const button = (text: string, onclick: () => void, cls = "btn") => el("button", { type: "button", class: cls, onclick }, text);
export const row = (...kids: Child[]) => el("div", { class: "actions" }, ...kids);

export function sheetTable(columns: string[], rows: Child[][], label: string): HTMLElement {
  return el("div", scroller(label), el("table", {}, el("thead", {}, el("tr", {}, ...columns.map((c) => el("th", { scope: "col" }, c)))), el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c) => el("td", {}, c)))))));
}
export function checkList(checks: Check[]): HTMLElement {
  const word = { pass: "Passed", warn: "Careful", fail: "Stopped" };
  return el("ul", { class: "checks" }, ...checks.map((c) => el("li", { class: `check ${c.status}` }, el("span", { class: "icon", "aria-hidden": "true" }, { pass: "✓", warn: "!", fail: "×" }[c.status]), el("div", {}, el("strong", {}, el("span", { class: "sr" }, `${word[c.status]}: `), c.label), el("span", { class: "detail" }, c.detail)))));
}

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openBox(box: HTMLDialogElement): void {
  box.addEventListener("close", () => box.remove());
  box.addEventListener("click", (ev) => { if (ev.target === box) box.close(); });
  document.body.append(box);
  box.showModal();
}
/** What's inside a file, before or after it's handed over. */
export function peek(label: string, columns: string[], rows: string[][], save: () => void, first = 6): void {
  const some = rows.slice(0, first);
  const box: HTMLDialogElement = el("dialog", { class: "receipt", "aria-labelledby": "peek-h" }, el("h2", { id: "peek-h" }, label),
    el("p", { class: "hint" }, `${rows.length.toLocaleString("en-US")} rows.${some.length < rows.length ? " Here are the first few." : ""}`),
    el("div", { class: "desk-out" }, sheetTable(columns, some, label)),
    row(button("Close", () => box.close()), button("Download it", save, "btn secondary")));
  openBox(box);
}
