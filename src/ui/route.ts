/** Which step is on screen, as the part of the address after "#". Anything that doesn't read cleanly is the first step. */
export const STEPS = ["ask", "connect", "copy", "run", "check", "report"] as const;
export type Step = (typeof STEPS)[number];
export interface Route { step: Step; add: string[] }

export function encodeRoute({ step, add }: Route): string {
  const extra = add.length ? `&add=${add.join(",")}` : "";
  return step === "ask" && !extra ? "" : `#step=${step}${extra}`;
}
export function decodeRoute(hash: string, followUps: string[]): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const step = STEPS.find((s) => s === p.get("step"));
  if (!step) return { step: "ask", add: [] };
  return { step, add: followUps.filter((f) => (p.get("add") ?? "").split(",").includes(f)) };
}
