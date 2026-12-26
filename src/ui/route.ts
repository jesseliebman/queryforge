import type { Kit, Output } from "../core/types";

/** Which launch, step and version are on screen, as the part of the address after "#". Anything that doesn't read cleanly is the first screen. */
export const STEPS = ["answer", "connect", "run", "report"] as const;
/** A partner's report starts with the files that landed and ends with what to send. */
const PARTNER = ["check", "report"] as const;
export type Step = (typeof STEPS)[number] | (typeof PARTNER)[number];
/** The source question and "Which players stay?" have an address of their own and aren't steps. */
export const SIDES = ["sources", "stay"] as const;
export type Place = Step | (typeof SIDES)[number];
export const isSide = (p: Place): p is (typeof SIDES)[number] => SIDES.some((f) => f === p);
/** There were six steps once. Links to the old ones open the step that does that work now. */
const OLD: Record<string, Step> = { ask: "answer", copy: "run", check: "run" };
export const stepsOf = (kit: Kit): readonly Step[] => (kit.launch.partner ? PARTNER : STEPS);
/** `view` is the version of the report, and only means something on the report step. Empty is the first one. */
export interface Route { kit: Kit; step: Place; add: string[]; view?: string; /** What somebody typed on "Which players stay?". */ asked?: Asked }
/** A typed question, and the meaning picked for a word that has more than one. */
export interface Asked { q: string; meaning?: string }
export const MAX_QUESTION = 200;
function readAsked(p: URLSearchParams): Asked | undefined {
  const q = p.get("q")?.trim(), meaning = p.get("meaning");
  return q && q.length <= MAX_QUESTION && !q.includes("\uFFFD") ? { q, ...(meaning && { meaning }) } : undefined;
}

/** The versions this run can make, with the follow-ups that were added. */
export const outputs = (kit: Kit, add: string[]): Output[] => kit.outputs.filter((o) => !o.with || add.includes(o.with));

export function encodeRoute({ kit, step, add, view, asked }: Route, kits: Kit[]): string {
  const p = [...(kit === kits[0] ? [] : [`launch=${kit.launch.id}`]), ...(step === "answer" || (kit !== kits[0] && step === stepsOf(kit)[0]) ? [] : [`step=${step}`]), ...(add.length ? [`add=${add.join(",")}`] : []), ...(step === "report" && view && view !== kit.outputs[0]!.id ? [`view=${view}`] : []), ...(step === "stay" && asked ? [`q=${encodeURIComponent(asked.q)}`, ...(asked.meaning ? [`meaning=${encodeURIComponent(asked.meaning)}`] : [])] : [])];
  return p.length ? `#${p.join("&")}` : "";
}
export function decodeRoute(hash: string, kits: Kit[]): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const kit = p.has("launch") ? kits.find((k) => k.launch.id === p.get("launch")) : kits[0]!;
  const said = p.get("step") ?? "answer", place = [...STEPS, ...SIDES].find((s) => s === (OLD[said] ?? said));
  if (!kit || !place || (kit === kits[0] && (place === "answer" || isSide(place)))) {
    const step = (kit && place) || "answer", asked = step === "stay" ? readAsked(p) : undefined;
    return { kit: kits[0]!, step, add: [], view: "", ...(asked && { asked }) };
  }
  // A step this launch doesn't have opens its first one.
  const step = stepsOf(kit).find((s) => s === (kit.launch.partner ? said : place)) ?? stepsOf(kit)[0]!;
  const asked = (p.get("add") ?? "").split(",");
  const add = kit.launch.followUps.map((f) => f.id).filter((f) => asked.includes(f));
  return { kit, step, add, view: outputs(kit, add).find((o) => o.id === p.get("view"))?.id ?? "" };
}
