import { describe, expect, it } from "vitest";
import { KITS } from "../src/launches";
import { decodeRoute, encodeRoute, SIDES, STEPS, stepsOf } from "../src/ui/route";

const [game, pilot] = KITS as [(typeof KITS)[number], (typeof KITS)[number]];
const at = (hash: string) => { const r = decodeRoute(hash, KITS); return `${r.kit.launch.id}:${r.step}`; };

describe("FS-07 every place has an address, and old ones open something sensible", () => {
  it("comes back to the same place", () => {
    for (const step of [...STEPS, ...SIDES]) expect(at(encodeRoute({ kit: game, step, add: [] }, KITS))).toBe(`game:${step}`);
    for (const step of stepsOf(pilot)) expect(at(encodeRoute({ kit: pilot, step, add: [] }, KITS))).toBe(`pilot:${step}`);
  });
  it("opens the answer when there is no step, or one it can't read", () => {
    for (const hash of ["", "#", "#launch=game", "#launch=movie&step=report", "#step=nonsense", "#q=which%20channels", "#add=device"]) expect(at(hash), hash).toBe("game:answer");
  });
  it("keeps a typed question and its meaning, and only on the players' screen", () => {
    const asked = { q: "Who stays & pays? 50% #1", meaning: "retention_d90" };
    expect(decodeRoute(encodeRoute({ kit: game, step: "stay", add: [], asked }, KITS), KITS)).toMatchObject({ step: "stay", asked });
    for (const hash of ["#step=stay&q=", `#step=stay&q=${"x".repeat(201)}`, "#step=stay&q=%E0%A4%A", "#step=sources&q=hello"]) expect(decodeRoute(hash, KITS).asked, hash).toBeUndefined();
  });
  it("keeps old links to a step, a follow-up and the pilot", () => {
    expect(at("#step=report")).toBe("game:report");
    // The six steps became four. Each old one opens the step that does that work now.
    for (const [old, now] of [["ask", "answer"], ["copy", "run"], ["check", "run"]]) expect(at(`#step=${old}`), old).toBe(`game:${now}`);
    expect(decodeRoute("#step=check&add=device", KITS)).toMatchObject({ step: "run", add: ["device"] });
    expect(decodeRoute("#step=report&add=social,ads&view=ads", KITS)).toMatchObject({ step: "report", add: ["social", "ads"], view: "ads" });
    expect(at("#launch=pilot")).toBe("pilot:check");
    expect(at("#launch=pilot&step=connect")).toBe("pilot:check");
    expect(at("#launch=pilot&step=sources")).toBe("pilot:check");
  });
});
