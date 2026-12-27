import { answer, flip, type Stat, type StatPanel } from "../players/answer";
import { type Child, el } from "./dom";
import { button, checkList, openBox, row, title, who } from "./parts";
import { type Asked, MAX_QUESTION } from "./route";

/** Which players stay? Another question, about another game, with a box for typing your own. What's asked is in the address. */
interface Stay { asked: Asked | undefined; ask: (a?: Asked) => void }

const TRY = ["Which channel's players stay?", "Why did November sign-ups from ads jump?", "How many players signed up by month?", "What was our profit by channel?"];
const share = (v: number) => `${Math.round(v * 100)}%`;
const sqlBox = (sql: string) => el("pre", { class: "sql", tabindex: "0", role: "region", "aria-label": "The SQL" }, sql);

function receipt(s: Stat): void {
  const box: HTMLDialogElement = el("dialog", { class: "receipt", "aria-labelledby": "receipt-h" },
    el("h2", { id: "receipt-h" }, `${s.label}: ${s.text}`),
    el("p", {}, s.formula, "."),
    s.working ? el("p", { class: "working" }, `${s.working} = ${s.text}`) : null,
    s.range ? el("p", {}, `Luck alone could put it anywhere from ${share(s.range[0])} to ${share(s.range[1])}, 19 times out of 20.`) : null,
    el("p", { class: "hint" }, "From the list of players who joined in 2025. The data stops on December 31, 2025."),
    el("details", { class: "more" }, el("summary", {}, "See the SQL"), sqlBox(s.sql)),
    row(button("Close", () => box.close())));
  openBox(box);
}
const num = (s: Stat) => el("button", { type: "button", class: "number", "aria-label": `${s.label}: ${s.text}. See where it comes from`, onclick: () => receipt(s) }, s.text);
const bar = (width: number) => { const b = el("span", { class: "bar" }); b.style.width = `${width * 100}%`; return b; };

function askBox({ asked, ask }: Stay): HTMLElement {
  const input = el("input", { id: "q", type: "text", maxlength: String(MAX_QUESTION), autocomplete: "off" });
  input.value = asked?.q ?? "";
  return el("section", { class: "own no-print", "aria-labelledby": "own-h" },
    el("h3", { id: "own-h" }, asked ? "Ask another" : "Ask your own question"),
    el("form", { onsubmit: (e) => { e.preventDefault(); const q = input.value.trim(); if (q) ask({ q }); else input.focus(); } },
      el("label", { for: "q" }, "Type a question about these players"), el("div", { class: "own-row" }, input, el("button", { type: "submit", class: "btn" }, "Get an answer"))),
    el("p", { class: "label" }, "Or try one of these:"),
    questions(TRY.filter((q) => q !== asked?.q), ask),
    el("p", { class: "hint" }, "It isn't AI. It knows a fixed set of words, and stops at one it doesn't know. Your question goes in the address, so a link you share shows it."));
}
const questions = (qs: string[], ask: Stay["ask"]) => el("div", { class: "asking" }, ...qs.map((q) => button(q, () => ask({ q }), "btn secondary")));
/** What a "why" question would need. True of any month, because the data never holds these. */
const UNKNOWN = ["What caused it. Nothing here says who saw an ad or an offer.", "What would have happened anyway. Nobody was held back to compare.", "Whether it paid off. What a player cost isn't in this data."];
const cannot = (limits: string[]) => el("section", { class: "cannot" }, el("h3", {}, "What this can't tell you"), el("ul", { class: "plain" }, ...limits.map((t) => el("li", {}, t))));

/** The answer nobody has to type for: the winner changes with what "stay" means. */
function opening(stay: Stay): Child[] {
  const f = flip(), [a, b] = f.pair, panels = [f.playing, f.paying, f.free], max = Math.max(...panels.flatMap((p) => p.rows.map((r) => r.stat!.value)));
  // Each channel keeps its color, so you can watch it move.
  const picture = (p: StatPanel) => el("section", { class: "panel" }, el("h3", {}, p.title), el("ul", {}, ...p.rows.map((r) => el("li", { class: `store-${f.pair.indexOf(r.name)}` }, el("span", { class: "bar-name" }, r.name), el("span", { class: "track", "aria-hidden": "true" }, bar(r.stat!.value / max)), num(r.stat!)))));
  const more = el("div", { "aria-live": "polite" });
  const out = button("Take out the prepaid passes", () => {
    more.replaceChildren(picture(f.free), el("p", { class: "what" }, `Now ${a} leads on both.`));
    out.setAttribute("aria-expanded", "true");
  }, "btn secondary");
  out.setAttribute("aria-expanded", "false");
  return [
    title("Which players stay?"),
    el("p", { class: "winners" }, el("span", {}, `${a} players keep playing.`), " ", el("span", {}, `${b} players keep paying.`)),
    el("p", { class: "what" }, "This is another of Moosetail's games, already out, with its own data. A channel is where a player came from."),
    who(["rule", "worked out every number"]),
    el("div", { class: "panels" }, picture(f.playing), picture(f.paying)),
    el("p", { class: "voice" }, "Same players, opposite winner. Decide what “stay” means first."),
    el("section", { class: "why-flip" }, el("h3", {}, "Why it changes"),
      el("p", {}, "A Season Pass is paid up front, so it counts as paying even if the player has quit. ", num(f.passes), ` of ${b} players bought one.`),
      out, more),
    cannot(["Why a player stayed or left.", "What a player cost to bring in."]),
    askBox(stay),
  ];
}

function answered(stay: Stay, asked: Asked): Child[] {
  const a = answer(asked.q, asked.meaning), said = el("p", { class: "label asked" }, `You asked: ${asked.q}`);
  if (a.kind === "choose") return [said, title(a.prompt), el("p", { class: "what" }, "Pick one. It can change the winner."),
    el("div", { class: "asking" }, ...a.options.map((o) => button(o.plain, () => stay.ask({ q: asked.q, meaning: o.id }), "btn secondary"))), askBox(stay)];
  if (a.kind === "why") return [said, title(a.headline), el("p", { class: "lede" }, a.change), who(["rule", "worked out every number"]),
    el("div", { class: "panels clues" }, ...a.clues.map(({ ask, says, panel: p }) => {
      const far = Math.max(...p.rows.map((r) => r.stat?.value ?? 0)) || 1;
      return el("section", { class: "panel" }, el("h3", {}, ask), el("p", { class: "says" }, says), el("p", { class: "hint" }, p.title),
        el("ul", {}, ...p.rows.map(({ name, stat: s }) => el("li", {}, el("span", { class: "bar-name" }, name), el("span", { class: "track", "aria-hidden": "true" }, s ? bar(s.value / far) : null), s ? num(s) : el("span", { class: "too-few" }, "None")))));
    })),
    cannot(UNKNOWN),
    el("section", { class: "settle" }, el("h3", {}, "What would settle it"), el("p", {}, "Next time you run an offer, keep it from some people, picked at random. Then compare.")),
    el("details", { class: "more" }, el("summary", {}, "See how it read your question"), el("ul", { class: "plain" }, ...a.read.map((t) => el("li", {}, t)))),
    askBox(stay)];
  if (a.kind === "no") return [said, title(a.headline), el("p", { class: "lede" }, a.reason),
    a.instead.length ? el("section", { class: "instead" }, el("h3", {}, "These it can answer"), questions(a.instead, stay.ask)) : null, askBox(stay)];
  const ranged = a.panels.some((p) => p.rows.some((r) => r.stat?.range));
  const picture = (p: StatPanel) => {
    const far = Math.max(...p.rows.map((r) => r.stat?.range?.[1] ?? r.stat?.value ?? 0)) || 1;
    return el("section", { class: "way" }, el("h3", {}, p.title), el("ol", {}, ...p.rows.map(({ name, stat: s }) => {
      const luck = el("span", { class: "luck" });
      if (s?.range) { luck.style.left = share(s.range[0] / far); luck.style.width = share((s.range[1] - s.range[0]) / far); }
      return el("li", {}, el("span", { class: "bar-name" }, name), el("span", { class: "track", "aria-hidden": "true" }, s ? bar(s.value / far) : null, s?.range ? luck : null), s ? num(s) : el("span", { class: "too-few" }, "Too few"));
    })));
  };
  return [said, title(a.headline), who(["rule", a.panels.length ? "read your question and worked out every number" : "read your question"]),
    a.careful ? checkList([{ id: "stay", label: a.careful, status: "warn", detail: "" }]) : null,
    ...a.panels.map(picture),
    ranged ? el("p", { class: "hint" }, "The thin line is how far luck alone could move a number, 19 times out of 20.") : null,
    cannot(a.limits),
    el("details", { class: "more" }, el("summary", {}, "See how it read your question, and the SQL"), el("ul", { class: "plain" }, ...a.read.map((t) => el("li", {}, t))), sqlBox(a.sql)),
    askBox(stay)];
}

export const stayScreen = (stay: Stay): Child[] => [el("div", { class: "sheet stay" }, ...(stay.asked ? answered(stay, stay.asked) : opening(stay)))];
