import "./intro.css";

/**
 * An optional tour of the real controls, at most three stops: the problem, what you can change, and what changes when you do.
 * It never opens by itself, because the app has to make sense without it. The same file in every app.
 */
export interface Stop {
  /** What to point at. */
  at: string;
  title: string;
  text: string;
  /** Puts the thing on the screen first. Every stop sets its own screen, so Back works as well as Next. */
  before: () => void;
}
export interface IntroOptions {
  stops: [Stop, Stop, Stop];
  /** Remembers what the visitor was doing, and returns the way back to it. */
  save: () => () => void;
}

export function createIntro(o: IntroOptions) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; return n; };
  const button = (id: string, cls: string, text: string, press: () => void) => { const b = make("button", cls, text); b.type = "button"; b.id = id; b.addEventListener("click", press); return b; };
  const box = make("dialog", "intro"), ring = make("div", "intro-ring"), card = make("div", "intro-card");
  box.setAttribute("aria-labelledby", "intro-h");
  box.setAttribute("aria-describedby", "intro-p");
  box.append(ring, card);
  let at = 0, scrolled = 0, restore = () => {};

  const place = () => {
    const t = document.querySelector(o.stops[at]!.at);
    ring.hidden = !t;
    card.removeAttribute("style");
    if (!t) return;
    const r = t.getBoundingClientRect(), pad = 8, gap = 16, w = innerWidth, h = innerHeight;
    const top = Math.max(4, r.top - pad), bottom = Math.min(h - 4, r.bottom + pad), left = Math.max(4, r.left - pad), right = Math.min(w - 4, r.right + pad);
    Object.assign(ring.style, { top: `${top}px`, left: `${left}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    const c = card.getBoundingClientRect();
    // Below it, above it, beside it. Only when none of those fit does it sit at the bottom of the screen.
    const below = bottom + gap + c.height <= h, above = top - gap - c.height >= 0, beside = !below && !above && right + gap + c.width <= w;
    const y = below ? bottom + gap : above ? top - gap - c.height : beside ? top : h - c.height - 12;
    Object.assign(card.style, { top: `${Math.max(12, Math.min(y, h - c.height - 12))}px`, left: `${beside ? right + gap : Math.min(Math.max(12, left), Math.max(12, w - c.width - 12))}px` });
  };
  const close = () => {
    if (!box.open) return;
    box.close();
    restore();
    scrollTo({ top: scrolled, behavior: "instant" });
    replay.textContent = "Replay tour";
    replay.focus({ preventScroll: true });
  };
  const go = (i: number) => {
    if (i >= o.stops.length) return close();
    at = i;
    const s = o.stops[i]!, last = i === o.stops.length - 1;
    s.before();
    const h = make("h2", "", s.title), text = make("p", "", s.text), acts = make("div", "intro-acts");
    h.id = "intro-h"; h.tabIndex = -1; text.id = "intro-p";
    if (i > 0) acts.append(button("intro-back", "intro-back", "Back", () => go(i - 1)));
    acts.append(button("intro-next", "intro-go", last ? "Try it yourself" : "Next", () => go(i + 1)));
    if (!last) acts.append(button("intro-skip", "intro-skip", "Skip tour", close));
    card.replaceChildren(make("p", "intro-count", `${i + 1} of ${o.stops.length}`), h, text, acts);
    const t = document.querySelector(s.at);
    t?.scrollIntoView({ block: "center", behavior: "instant" });
    // Something tall goes to the top of the screen, so there's room for the words under it.
    if (t && t.getBoundingClientRect().height + 2 * card.getBoundingClientRect().height > innerHeight - 80) scrollBy({ top: t.getBoundingClientRect().top - 16, behavior: "instant" });
    place();
    h.focus({ preventScroll: true });
  };
  const replay = button("intro-replay", "intro-replay", "Take the 3-step tour", () => {
    if (typeof box.showModal !== "function" || box.open) return;
    if (!box.isConnected) document.body.append(box);
    scrolled = scrollY;
    restore = o.save();
    box.showModal();
    go(0);
  });
  box.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  addEventListener("resize", () => { if (box.open) place(); });

  return { /** The only way in. */ replay };
}
