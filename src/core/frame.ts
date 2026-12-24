import type { Check, QuerySpec, Registry } from "./types";

/** One next step, in proportion to the evidence. */
export interface Step {
  title: string;
  detail: string;
}

/** One of the two takeaway cards. */
export interface Card {
  title: string;
  lead: string;
  proofs?: { value: string; label: string }[];
  note?: string;
}

/**
 * The frame every answer shares, whatever the question: And / But / So, two takeaways, three steps.
 * A question that is not answered gets one plain reason instead (blockedReason, or the planner's own).
 * Only the visual in the middle changes with the question. The lines are fragments, so the UI
 * renders "And {and}. But {but}. So {so}."
 */
export interface Frame {
  and: string;
  but: string;
  so: string;
  left: Card;
  right: Card;
  steps: Step[];
}

/** Why nothing was calculated, in plain words. The registry's own reason is used whole, because it is the point. */
export function blockedReason(spec: QuerySpec, checks: Check[], reg: Registry): { headline: string; reason: string } {
  const fails = checks.filter((c) => c.status === "fail");
  const metric = reg.byId.get(spec.metrics[0]!);
  const blocked = spec.dimensions.filter((d) => metric?.blockedDimensions?.[d]);
  if (metric && blocked.length) return { headline: "I didn't run this, because the result would mislead.", reason: blocked.map((d) => metric.blockedDimensions![d]!).join(" ") };
  if (metric && fails.length === 1 && fails[0]!.code === "V007") {
    const why = metric.caveats[0]?.replace(/^Draft:\s*/, "") ?? "nobody has checked it yet.";
    return { headline: "I didn't run this, because the number is still a draft.", reason: `It ${why}` };
  }
  return { headline: "I couldn't run that, so nothing was calculated.", reason: fails.map((f) => f.message).join(" ") };
}
