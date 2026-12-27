import type { Kit, Report } from "./types";

/** A draft in a plain, made-up house voice: what matters, what we can't tell, what's next. Its numbers come from the ledger. */
export function draftEmail(kit: Kit, report: Report, leadId: string): { subject: string; body: string } {
  const lead = report.leads.find((l) => l.id === leadId) ?? report.leads[0]!;
  return {
    subject: `${kit.words.emailSubject}: ${lead.label}`,
    body: `Hi all,\n\n${lead.what}\n\nWhat we can't tell: ${kit.words.emailUnknown}\n\nNext: ${lead.next}\n\nHappy to go through the numbers.\n`,
  };
}

/** Plain words that say one thing made another happen. The reports only show gaps, so none of them can back these up. */
const CAUSE = /\b(?:because|caus(?:e|es|ed|ing)|due to|thanks to|(?:led|leads?) to|result(?:s|ed) in|drove|drives?|driven|convinced|persuaded|made (?:\w+ ){0,2}(?:buy|go|click|play))\b/gi;
export const causes = (text: string): string[] => [...new Set((text.match(CAUSE) ?? []).map((s) => s.toLowerCase()))];
/** Added for a partner's email, where some subjects stay inside. */
export const blindTo = (inside: string) => `It also looks for talk of our ${inside}, like "our budget went up". It can miss a hint put another way.`;
/** Said beside the box, because a check people trust too much is worse than none. */
export const BLIND = "It checks numbers, in digits or words, and plain cause words like \"caused\". It can't catch a vague amount (\"thousands\", \"half\"), a right number used for the wrong thing, or a cause put another way (\"the level got people to buy\").";
