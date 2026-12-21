export type ExpectedOutcome = "clean" | "warning" | "blocked" | "refused";

export interface Example {
  question: string;
  expect: ExpectedOutcome;
  note: string;
}

export const EXAMPLES: Example[] = [
  { question: "What was net revenue by region?", expect: "clean", note: "Certified metric, one cut" },
  { question: "Show monthly net revenue and orders for the West", expect: "clean", note: "Time trend with a filter" },
  { question: "Average order value by channel and category", expect: "clean", note: "Ratio computed from totals" },
  { question: "Orders by region and month for Accessories", expect: "warning", note: "Thin cells trigger a small-sample warning" },
  { question: "Refund rate by customer type", expect: "blocked", note: "Registry disallows this cut" },
  { question: "New customer share by channel", expect: "blocked", note: "Draft metric, needs explicit override" },
  { question: "What was our profit margin by region?", expect: "refused", note: "Undefined metric, so no guess" },
];
