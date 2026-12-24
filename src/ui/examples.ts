export type ExpectedOutcome = "clarify" | "clean" | "warning" | "blocked" | "refused" | "causal";

export interface Example {
  question: string;
  expect: ExpectedOutcome;
  note: string;
  /** For "clarify" examples: the governed definition the journey test chooses. */
  choose?: string;
}

/** The two meanings the main path puts side by side. Each asks for one of them by name, and the page adds the other. */
export const STILL_PLAYING = "Which channels bring players still playing after 90 days?";
export const STILL_PAYING = "Which channels bring players still paying after 90 days?";

/** Every example here must run in the deployed build; tests enforce the documented outcome. */
export const EXAMPLES: Example[] = [
  { question: "Which channels bring us players who actually stick around?", expect: "clarify", note: "Ambiguous: you choose the definition", choose: "retention_d90" },
  { question: "How many players signed up by platform?", expect: "clean", note: "Simple count, reconciled to the total" },
  { question: "Show 30 day retention by channel and player type", expect: "warning", note: "Thin groups and uneven mix are flagged" },
  { question: "What is day 90 retention for December?", expect: "warning", note: "No one is old enough yet: n/a, not 0%" },
  { question: "Did the November promotion cause the jump in Social Ads sign-ups?", expect: "causal", note: "What we know, what we don't, what would settle it" },
  { question: "Paid at day 90 by player type", expect: "blocked", note: "Registry blocks a misleading cut, and says why" },
  { question: "Day 90 activity rate including recent sign-ups by channel", expect: "blocked", note: "Draft metric, needs an explicit override" },
  { question: "What was our customer lifetime value by channel?", expect: "refused", note: "Undefined metric, so no guess" },
  { question: "Which channel has the lowest day 90 retention?", expect: "warning", note: "Leads with the lowest group, not the highest" },
  { question: STILL_PAYING, expect: "warning", note: "Same players, opposite winner" },
];
