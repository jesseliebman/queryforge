import type { Filter, Registry } from "./types";

/** Each metric a visitor can ask for, as a plain question and as something to rank. */
const ASK: Record<string, { by: (cut: string) => string; most: (cut: string, low: boolean) => string }> = {
  retention_d90: { by: (c) => `Who is still playing after 90 days, by ${c}?`, most: (c, low) => `Which ${c} has the ${low ? "lowest" : "highest"} day 90 retention?` },
  retention_d30: { by: (c) => `Who is still playing after 30 days, by ${c}?`, most: (c, low) => `Which ${c} has the ${low ? "lowest" : "highest"} day 30 retention?` },
  paid_retention_d90: { by: (c) => `Who is still paying after 90 days, by ${c}?`, most: (c, low) => `Which ${c} has the ${low ? "lowest" : "highest"} 90 day paid retention?` },
  players_signed_up: { by: (c) => `How many players signed up by ${c}?`, most: (c, low) => `Which ${c} has the ${low ? "fewest" : "most"} sign-ups?` },
};
const CUT: Record<string, string> = { channel: "channel", plan: "player type", platform: "platform", signup_month: "month", signup_quarter: "quarter" };

/**
 * Up to three questions close to the one that was stopped. They keep the number and the cut the visitor named, and
 * every one of them runs (a test asks them all). They are offered as buttons, never run in place of the question.
 */
export function nearestQuestions(asked: { metrics: string[]; dimension?: string; extreme?: "low" | "high" }, reg: Registry): string[] {
  const out: string[] = [];
  const cutFor = (id: string) => {
    const d = asked.dimension && reg.byId.get(id)!.dimensions.includes(asked.dimension) ? asked.dimension : "channel";
    return CUT[d] ?? "channel";
  };
  const add = (q: string) => { if (!out.includes(q)) out.push(q); };
  const named = asked.metrics.filter((id) => ASK[id]);
  if (asked.extreme) for (const id of named) add(ASK[id]!.most(cutFor(id), asked.extreme === "low"));
  for (const id of [...named, "retention_d90", "players_signed_up", "paid_retention_d90"]) add(ASK[id]!.by(cutFor(id)));
  return out.slice(0, 3);
}

/** For a "why" question that is missing its month or its number. */
export function nearestCauseQuestions(filters: Filter[]): string[] {
  const channel = filters.find((f) => f.dimension === "channel" && f.values.length === 1)?.values[0];
  return [`Why did ${channel ? channel + " " : ""}sign-ups jump in November?`, "How many players signed up by month?", "Who is still playing after 90 days, by month?"];
}
