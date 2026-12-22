import "./intro.css";

/**
 * The opening card and the walkthrough. The same file in every app, so they all start the same way.
 * It says what the app answers, then points at the real controls one at a time. Skip is always there.
 */
export interface Stop {
  /** What to point at. */
  at: string;
  title: string;
  text: string;
  /** Puts the thing on the screen first, when it isn't there yet. */
  before?: () => void;
}
export interface IntroOptions {
  product: string;
  question: string;
  about: string;
  /** What you do here, in order. */
  doing: string[];
  stops: Stop[];
  /** Puts the app back to its first screen, whether the visitor finished or skipped. */
  reset: () => void;
}

export function createIntro(o: IntroOptions) {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => { const n = document.createElement(tag); if (cls) n.className = cls; n.textContent = text; return n; };
  const button = (id: string, cls: string, text: string, press: () => void) => { const b = make("button", cls, text); b.type = "button"; b.id = id; b.addEventListener("click", press); return b; };
  const box = make("dialog", "intro"), ring = make("div", "intro-ring"), card = make("div", "intro-card");
  box.setAttribute("aria-labelledby", "intro-h");
  box.append(ring, card);
  /** -1 is the opening card. */
  let at = -1, touched = false;

  const place = () => {
    const t = at < 0 ? null : document.querySelector(o.stops[at]!.at);
    ring.hidden = !t;
    box.classList.toggle("tour", at >= 0);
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
    if (touched) o.reset();
    scrollTo({ top: 0, behavior: "instant" });
    // Hand the keyboard back at the top of the page, so the next Tab is the first link and not whatever came last.
    document.body.tabIndex = -1;
    document.body.focus({ preventScroll: true });
  };
  const go = (i: number) => {
    if (i >= o.stops.length) return close();
    at = i;
    const s = o.stops[i]!;
    if (s.before) { touched = true; s.before(); }
    const h = make("h2", "", s.title), last = i === o.stops.length - 1;
    h.id = "intro-h"; h.tabIndex = -1;
    const acts = make("div", "intro-acts");
    acts.append(button("intro-next", "intro-go", last ? "Got it, let me try" : "Next", () => go(i + 1)));
    if (!last) acts.append(button("intro-skip", "intro-skip", "Skip intro", close));
    card.replaceChildren(make("p", "intro-count", `${i + 1} of ${o.stops.length}`), h, make("p", "", s.text), acts);
    const t = document.querySelector(s.at);
    t?.scrollIntoView({ block: "center", behavior: "instant" });
    // Something tall goes to the top of the screen, so there's room for the words under it.
    if (t && t.getBoundingClientRect().height + 2 * card.getBoundingClientRect().height > innerHeight - 80) scrollBy({ top: t.getBoundingClientRect().top - 16, behavior: "instant" });
    place();
    h.focus({ preventScroll: true });
  };
  const open = () => {
    if (typeof box.showModal !== "function" || box.open) return;
    if (!box.isConnected) document.body.append(box);
    at = -1; touched = false;
    const h = make("h2", "", o.question), list = make("ol"), acts = make("div", "intro-acts");
    h.id = "intro-h"; h.tabIndex = -1;
    list.append(...o.doing.map((d) => make("li", "", d)));
    acts.append(button("intro-tour", "intro-go", "Show me around", () => go(0)), button("intro-skip", "intro-skip", "Skip intro", close));
    card.replaceChildren(make("p", "intro-count", o.product), h, make("p", "", o.about), list, acts);
    place();
    box.showModal();
    h.focus({ preventScroll: true });
  };
  box.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  addEventListener("resize", () => { if (box.open) place(); });

  return {
    /** The way back in, for anybody who skipped it. */
    replay: button("intro-replay", "intro-replay", "Show me around", open),
    /** Opens on every visit, because these apps store nothing about you. Never over a link to a later step. */
    start: () => { if (!location.hash) open(); },
  };
}
