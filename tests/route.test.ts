import { describe, expect, it } from "vitest";
import { KITS } from "../src/launches";
import { decodeRoute, encodeRoute, FRONT, STEPS, stepsOf } from "../src/ui/route";

const [game, pilot] = KITS as [(typeof KITS)[number], (typeof KITS)[number]];
const at = (hash: string) => { const r = decodeRoute(hash, KITS); return `${r.kit.launch.id}:${r.step}`; };

describe("FS-07 every place has an address, and old ones open something sensible", () => {
  it("comes back to the same place", () => {
    for (const step of [...FRONT, ...STEPS]) expect(at(encodeRoute({ kit: game, step, add: [] }, KITS))).toBe(`game:${step}`);
    for (const step of stepsOf(pilot)) expect(at(encodeRoute({ kit: pilot, step, add: [] }, KITS))).toBe(`pilot:${step}`);
  });
  it("opens the answer when there is no step, or one it can't read", () => {
    for (const hash of ["", "#", "#launch=game", "#launch=movie&step=report", "#step=nonsense", "#q=which%20channels", "#add=device"]) expect(at(hash), hash).toBe("game:answer");
  });
  it("keeps old links to a step, a follow-up and the pilot", () => {
    expect(at("#step=report")).toBe("game:report");
    expect(decodeRoute("#step=report&add=social,ads&view=ads", KITS)).toMatchObject({ step: "report", add: ["social", "ads"], view: "ads" });
    expect(at("#launch=pilot")).toBe("pilot:check");
    expect(at("#launch=pilot&step=connect")).toBe("pilot:check");
    expect(at("#launch=pilot&step=sources")).toBe("pilot:check");
  });
});
