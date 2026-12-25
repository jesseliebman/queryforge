import type { Kit, Output } from "../core/types";

/** Which launch, step and version are on screen, as the part of the address after "#". Anything that doesn't read cleanly is the first screen. */
export const STEPS = ["ask", "connect", "copy", "run", "check", "report"] as const;
export type Step = (typeof STEPS)[number];
/** The first screen holds the answer and the partner pilot's task. The source question is one press from it. Neither is one of the six steps. */
export const FRONT = ["answer", "sources"] as const;
export type Place = Step | (typeof FRONT)[number];
export const isFront = (p: Place): p is (typeof FRONT)[number] => FRONT.some((f) => f === p);
/** A partner's report starts with the files that landed and ends with what to send. */
export const stepsOf = (kit: Kit): readonly Step[] => (kit.launch.partner ? ["check", "report"] : STEPS);
/** `view` is the version of the report, and only means something on the report step. Empty is the first one. */
export interface Route { kit: Kit; step: Place; add: string[]; view?: string }

/** The versions this run can make, with the follow-ups that were added. */
export const outputs = (kit: Kit, add: string[]): Output[] => kit.outputs.filter((o) => !o.with || add.includes(o.with));

export function encodeRoute({ kit, step, add, view }: Route, kits: Kit[]): string {
  const p = [...(kit === kits[0] ? [] : [`launch=${kit.launch.id}`]), ...(step === "answer" || (kit !== kits[0] && step === stepsOf(kit)[0]) ? [] : [`step=${step}`]), ...(add.length ? [`add=${add.join(",")}`] : []), ...(step === "report" && view && view !== kit.outputs[0]!.id ? [`view=${view}`] : [])];
  return p.length ? `#${p.join("&")}` : "";
}
export function decodeRoute(hash: string, kits: Kit[]): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const kit = p.has("launch") ? kits.find((k) => k.launch.id === p.get("launch")) : kits[0]!;
  const front = FRONT.find((f) => f === (p.get("step") ?? "answer"));
  if (!kit || (p.has("step") && !front && !STEPS.some((s) => s === p.get("step"))) || (front && kit === kits[0])) return { kit: kits[0]!, step: (kit && front) || "answer", add: [], view: "" };
  // A step this launch doesn't have opens its first one.
  const step = stepsOf(kit).find((s) => s === p.get("step")) ?? stepsOf(kit)[0]!;
  const asked = (p.get("add") ?? "").split(",");
  const add = kit.launch.followUps.map((f) => f.id).filter((f) => asked.includes(f));
  return { kit, step, add, view: outputs(kit, add).find((o) => o.id === p.get("view"))?.id ?? "" };
}
