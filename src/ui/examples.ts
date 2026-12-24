export type ExpectedOutcome = "clarify" | "clean" | "warning" | "blocked" | "refused" | "causal";

export interface Example {
  question: string;
  expect: ExpectedOutcome;
  note: string;
  /** For "clarify" examples: the governed definition the journey test chooses. */
  choose?: string;
}

/** The two meanings the main path puts side by side. Each asks for one of them by name, and the page adds the other. */
export const STILL_PLAYING = "Who is playing at day 90, by channel?";
export const STILL_PAYING = "Who is paying at day 90, by channel?";

/** The third result: the same paying question with the prepaid passes taken out. */
export const PAYING_WITHOUT_PASSES = "Free players paying at day 90, by channel?";

/** Every example here must run in the deployed build; tests enforce the documented outcome. */
export const EXAMPLES: Example[] = [
  { question: "Which channel's players stay?", expect: "clarify", note: "You choose what “stay” means", choose: "retention_d90" },
  { question: "How many players signed up by platform?", expect: "clean", note: "A plain count, and the parts add up" },
  { question: "Show 30 day retention by channel and player type", expect: "warning", note: "Warns you when a group is too small" },
  { question: "What is day 90 retention for December?", expect: "warning", note: "Too soon to know, so it won't say 0%" },
  { question: "Why did November sign-ups from ads jump?", expect: "causal", note: "What we know, what we don't, what would settle it" },
  { question: "Paid at day 90 by player type", expect: "blocked", note: "It won't run this, and tells you why" },
  { question: "Day 90 activity rate including recent sign-ups by channel", expect: "blocked", note: "Nobody has checked this number, so you decide" },
  { question: "What was our customer lifetime value by channel?", expect: "refused", note: "The data can't say, so it won't guess" },
  { question: "Which channel has the lowest day 90 retention?", expect: "warning", note: "Puts the lowest first, as you asked" },
  { question: STILL_PAYING, expect: "warning", note: "Same players, opposite winner" },
];
