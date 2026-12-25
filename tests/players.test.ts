import { describe, expect, it } from "vitest";
import { answer, flip } from "../src/players/answer";
import { EXAMPLES } from "../second-version/src/ui/examples";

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

describe("ST-02 a typed question is answered, asked about or refused", () => {
  it("does the same as the earlier version for each of its examples, and never answers why", () => {
    const KIND = { clarify: "choose", clean: "answer", warning: "answer", blocked: "no", refused: "no", causal: "no" } as const;
    for (const e of EXAMPLES) expect(answer(e.question).kind, e.question).toBe(KIND[e.expect]);
  });
  it("only offers questions it can answer", () => {
    for (const q of ["What was our profit by channel?", "Why?", "Why did November sign-ups from ads jump?", "Paid at day 90 by player type", "What's the weather?", "Day 90 activity rate including recent sign-ups by channel"]) {
      const a = answer(q);
      if (a.kind !== "no") throw new Error(`${q} was answered`);
      expect(a.reason, q).not.toBe("");
      expect(a.instead.length, q).toBeGreaterThan(0);
      for (const next of a.instead) expect(answer(next).kind, next).toBe("answer");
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
