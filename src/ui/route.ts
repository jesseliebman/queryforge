import type { Kit } from "../core/types";

/** Which launch and step are on screen, as the part of the address after "#". Anything that doesn't read cleanly is the first step of the first launch. */
export const STEPS = ["ask", "connect", "copy", "run", "check", "report"] as const;
export type Step = (typeof STEPS)[number];
export interface Route { kit: Kit; step: Step; add: string[] }

export function encodeRoute({ kit, step, add }: Route, kits: Kit[]): string {
  const p = [...(kit === kits[0] ? [] : [`launch=${kit.launch.id}`]), ...(step === "ask" ? [] : [`step=${step}`]), ...(add.length ? [`add=${add.join(",")}`] : [])];
  return p.length ? `#${p.join("&")}` : "";
}
export function decodeRoute(hash: string, kits: Kit[]): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const kit = p.has("launch") ? kits.find((k) => k.launch.id === p.get("launch")) : kits[0]!;
  const step = p.has("step") ? STEPS.find((s) => s === p.get("step")) : "ask";
  if (!kit || !step) return { kit: kits[0]!, step: "ask", add: [] };
  const asked = (p.get("add") ?? "").split(",");
  return { kit, step, add: kit.launch.followUps.map((f) => f.id).filter((f) => asked.includes(f)) };
}
