import { describe, expect, it } from "vitest";
import { answer, flip } from "../src/players/answer";
import { generatePlayers } from "../src/players/data";
import { EXAMPLES } from "./examples";

describe("ST-01 the winner changes with what \"stay\" means", () => {
  const f = flip(), texts = (p: { rows: { name: string; stat?: { text: string } }[] }) => p.rows.map((r) => `${r.name} ${r.stat?.text}`);
  it("shows one leader on playing, the other on paying, and the first again without the passes", () => {
    expect(texts(f.playing)).toEqual(["TV Show 60%", "Social Ads 34%"]);
    expect(texts(f.paying)).toEqual(["Social Ads 50%", "TV Show 32%"]);
    expect(texts(f.free)).toEqual(["TV Show 18%", "Social Ads 10%"]);
    expect(f.passes.text).toBe("45%");
  });
  it("shows working that comes to the number beside it", () => {
    const month = answer("Who is still playing after 90 days, by month?");
    const all = [f.passes, ...[f.playing, f.paying, f.free, ...(month.kind === "answer" ? month.panels : [])].flatMap((p) => p.rows.flatMap((r) => r.stat ?? []))];
    expect(all.length).toBeGreaterThan(12);
    for (const s of all) {
      const [a, b] = s.working!.replace(/,/g, "").split(" ÷ ").map(Number);
      expect(`${Math.round((a! / b!) * 100)}%`, s.label).toBe(s.text);
      expect(s.sql).toMatch(/^SELECT/);
    }
  });
});

describe("ST-04 a \"why\" question gets what is known, and never a cause", () => {
  const why = (q: string) => { const a = answer(q); if (a.kind !== "why") throw new Error(`${q}: ${a.kind}`); return a; };
  it("compares the month with the one before, four ways, counted again from the raw players", () => {
    const a = why("Why did November sign-ups from ads jump?"), all = generatePlayers();
    const joined = (month: string, ads: boolean) => all.filter((p) => p.signup_month === month && (p.channel === "Social Ads") === ads);
    expect(a.headline).toBe("We know what changed, not why.");
    expect(a.clues.map((c) => c.ask)).toEqual(["Was it more than chance?", "Did other channels move too?", "Did different people join?", "Did they stick around?"]);
    const text = a.clues.map((c) => c.panel.rows.map((r) => r.stat!.text)), count = (ads: boolean) => ["2025-10", "2025-11"].map((m) => joined(m, ads).length.toLocaleString("en-US"));
    expect(text[0]).toEqual(count(true)); expect(text[1]).toEqual(count(false));
    expect(text[2]).toEqual(["2025-10", "2025-11"].map((m) => `${Math.round((joined(m, true).filter((p) => p.plan === "Season Pass").length / joined(m, true).length) * 100)}%`));
    for (const n of count(true)) expect(a.change).toContain(n);
    expect(a.change).toMatch(/, up \d+%\.$/);
  });
  it("shows working that comes to the number, and the SQL behind every one", () => {
    for (const c of why("Why did November sign-ups from ads jump?").clues) for (const { stat: s } of c.panel.rows) {
      expect(s!.sql).toMatch(/^SELECT/);
      if (s!.text.endsWith("%")) { const [x, y] = s!.working!.replace(/,/g, "").split(" ÷ ").map(Number); expect(`${Math.round((x! / y!) * 100)}%`).toBe(s!.text); }
    }
  });
  it("never names a cause, in any month or channel, and says when chance is enough", () => {
    const said = new Set<string>();
    for (const m of ["February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]) for (const from of ["", " from ads", " from TV Show"]) {
      const a = why(`Why did ${m} sign-ups${from} change?`); said.add(a.headline);
      expect(JSON.stringify(a), m).not.toMatch(/caused by|because of|proves|undefined|NaN/);
    }
    expect(said).toContain("Chance alone can do that.");
  });
  it("has nothing to compare January with, so it says no", () => { expect(answer("Why did January sign-ups jump?").kind).toBe("no"); });
});

describe("ST-02 a typed question is answered, asked about or refused", () => {
  it("gives each example the kind of reply it should get, and never says what caused something", () => {
    const KIND = { clarify: "choose", clean: "answer", warning: "answer", blocked: "no", refused: "no", causal: "why" } as const;
    for (const e of EXAMPLES) expect(answer(e.question).kind, e.question).toBe(KIND[e.expect]);
  });
  it("only offers questions it can answer", () => {
    for (const q of ["What was our profit by channel?", "Why?", "Paid at day 90 by player type", "What's the weather?", "Day 90 activity rate including recent sign-ups by channel"]) {
      const a = answer(q);
      if (a.kind !== "no") throw new Error(`${q} was answered`);
      expect(a.reason, q).not.toBe("");
      expect(a.instead.length, q).toBeGreaterThan(0);
      for (const next of a.instead) expect(["answer", "why"], next).toContain(answer(next).kind);
    }
  });
  it("gives no number for a group that is too small, and refuses a meaning it never offered", () => {
    const a = answer("Who is still playing after 90 days, by channel?");
    expect(a.kind === "answer" && a.panels[0]!.rows.at(-1)).toEqual({ name: "Podcast" });
    expect(answer("Which channel's players stay?", "nonsense").kind).toBe("no");
  });
  it("draws both numbers when a question names two, and says once that cost is missing", () => {
    const a = answer("sign-ups and day 90 retention by platform");
    if (a.kind !== "answer") throw new Error("not answered");
    expect(a.panels.map((p) => p.rows.length)).toEqual([3, 3]);
    expect(a.limits.filter((l) => /cost/.test(l))).toHaveLength(1);
  });
});
