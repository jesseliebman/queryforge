import type { Kit, Output } from "../core/types";

/** Which launch, step and version are on screen, as the part of the address after "#". Anything that doesn't read cleanly is the first step of the first launch. */
export const STEPS = ["ask", "connect", "copy", "run", "check", "report"] as const;
export type Step = (typeof STEPS)[number];
/** `view` is the version of the report, and only means something on the report step. Empty is the first one. */
export interface Route { kit: Kit; step: Step; add: string[]; view?: string }

/** The versions this run can make, with the follow-ups that were added. */
export const outputs = (kit: Kit, add: string[]): Output[] => kit.outputs.filter((o) => !o.with || add.includes(o.with));

export function encodeRoute({ kit, step, add, view }: Route, kits: Kit[]): string {
  const p = [...(kit === kits[0] ? [] : [`launch=${kit.launch.id}`]), ...(step === "ask" ? [] : [`step=${step}`]), ...(add.length ? [`add=${add.join(",")}`] : []), ...(step === "report" && view && view !== kit.outputs[0]!.id ? [`view=${view}`] : [])];
  return p.length ? `#${p.join("&")}` : "";
}
export function decodeRoute(hash: string, kits: Kit[]): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const kit = p.has("launch") ? kits.find((k) => k.launch.id === p.get("launch")) : kits[0]!;
  const step = p.has("step") ? STEPS.find((s) => s === p.get("step")) : "ask";
  if (!kit || !step) return { kit: kits[0]!, step: "ask", add: [], view: "" };
  const asked = (p.get("add") ?? "").split(",");
  const add = kit.launch.followUps.map((f) => f.id).filter((f) => asked.includes(f));
  return { kit, step, add, view: outputs(kit, add).find((o) => o.id === p.get("view"))?.id ?? "" };
}
