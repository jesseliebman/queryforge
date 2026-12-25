import type { Kit, Report } from "./types";

/** A draft in a plain, made-up house voice: what matters, what we can't tell, what's next. Its numbers come from the ledger. */
export function draftEmail(kit: Kit, report: Report, leadId: string): { subject: string; body: string } {
  const lead = report.leads.find((l) => l.id === leadId) ?? report.leads[0]!;
  return {
    subject: `${kit.words.emailSubject}: ${lead.label}`,
    body: `Hi all,\n\n${lead.what}\n\nWhat we can't tell: ${kit.words.emailUnknown}\n\nNext: ${lead.next}\n\nHappy to go through the numbers.\n`,
  };
}
