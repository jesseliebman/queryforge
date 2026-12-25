/** Which step is on screen, as the part of the address after "#". Anything that doesn't read cleanly is the first step. */
export const STEPS = ["ask", "connect", "copy", "run", "check", "report"] as const;
export type Step = (typeof STEPS)[number];
export interface Route { step: Step; add: string[] }

export function encodeRoute({ step, add }: Route): string {
  const p = [...(step === "ask" ? [] : [`step=${step}`]), ...(add.length ? [`add=${add.join(",")}`] : [])];
  return p.length ? `#${p.join("&")}` : "";
}
export function decodeRoute(hash: string, followUps: string[]): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const step = p.has("step") ? STEPS.find((s) => s === p.get("step")) : "ask";
  // There was briefly a second launch. A link to it starts at the beginning, not partway through this one.
  if (!step || p.has("launch")) return { step: "ask", add: [] };
  const asked = (p.get("add") ?? "").split(",");
  return { step, add: followUps.filter((f) => asked.includes(f)) };
}
