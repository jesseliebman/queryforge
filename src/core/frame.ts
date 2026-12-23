import type { RefusalKind } from "./planner";
import type { Check, QuerySpec, RawMetric, Registry } from "./types";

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
 * The frame every result shares, whatever the question: And / But / So, two takeaways, three steps.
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

const lowerFirst = (t: string) => (/^("|I\b|[A-Z][a-z]+ [A-Z])/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
const firstSentence = (t: string) => t.split(/(?<=\.)\s/)[0]!.replace(/\.$/, "");
const joinList = (items: string[]) => (items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);
const names = (ids: string[], reg: Registry) => joinList(ids.map((d) => reg.dimensions[d]?.label.toLowerCase() ?? d));

/** A cut the registry deliberately blocks, or a check that failed: say so plainly and show the way forward. */
export function blockedFrame(spec: QuerySpec, checks: Check[], reg: Registry): Frame {
  const fails = checks.filter((c) => c.status === "fail");
  const metric: RawMetric | undefined = reg.byId.get(spec.metrics[0]!);
  const draftOnly = fails.length === 1 && fails[0]!.code === "V007";
  const blocked = spec.dimensions.filter((d) => metric?.blockedDimensions?.[d]);
  if (draftOnly && metric) {
    return {
      and: "the question is clear",
      but: `${metric.label} is a draft, so it has no certified definition`,
      so: "certify it, or run it knowing the result is labelled uncertified",
      left: { title: "What I understood", lead: metric.description, note: `Owner: ${metric.owner}.` },
      right: { title: "Why it is blocked", lead: "Draft metrics are blocked by default.", note: "A number from an uncertified definition could be quoted as if it were governed." },
      steps: [
        { title: "Review the draft", detail: "Check the definition and who owns it." },
        { title: "Certify it in the registry", detail: "Then it runs like any other metric." },
        { title: "Or run it labelled", detail: "The result will say it is uncertified." },
      ],
    };
  }
  if (blocked.length && metric) {
    const reasons = blocked.map((d) => metric.blockedDimensions![d]!);
    const allowed = metric.dimensions.filter((d) => !blocked.includes(d));
    // Registry steps that depend on cohort numbers do not apply to a blocked cut; keep the rest and top up from the generic list.
    const own: Step[] = (metric.nextSteps ?? []).filter((s) => !/\{tooNew/.test(s.detail)).map((s) => ({ title: s.title, detail: s.detail }));
    const generic: Step[] = [
      { title: `Run it without ${names(blocked, reg)}`, detail: "The same metric passes every check on a cut that does not mislead." },
      { title: "Pick a certified cut", detail: `This metric can be cut by ${names(allowed, reg)}.` },
      { title: "Propose the cut", detail: "Add it to the registry with the reason it is safe." },
    ];
    const steps: Step[] = [...own, ...generic.filter((g) => !own.some((o) => o.title === g.title))].slice(0, 3);
    return {
      and: `${metric.label} is a certified metric`,
      but: lowerFirst(firstSentence(reasons[0]!)),
      so: `run it without ${names(blocked, reg)}`,
      left: { title: "What I can tell you", lead: `${metric.label} can be cut by ${names(allowed, reg)}.`, note: "Cut that way, it passes the same checks as everything else." },
      right: { title: "Why this cut would mislead", lead: reasons.join(" ") },
      steps,
    };
  }
  return {
    and: "the question was understood",
    but: fails.map((f) => lowerFirst(f.message)).join(" "),
    so: "fix what failed, then run it again",
    left: { title: "What I understood", lead: `${metric?.label ?? "The question"}${spec.dimensions.length ? " by " + names(spec.dimensions, reg) : ""}.` },
    right: { title: "What failed", lead: fails.map((f) => `${f.title}. ${f.message}`).join(" ") },
    steps: [
      { title: "Read the failed check", detail: "It says exactly what to change." },
      { title: "Change the question", detail: "Use a certified metric and a dimension it allows." },
      { title: "Run it again", detail: "Every query passes the same validation." },
    ],
  };
}

/** A question the registry cannot define: no guess, and what would make it answerable. */
export function refusedFrame(reason: string, suggestions: string[], why: RefusalKind = "undefined", cuts: string[] = []): Frame {
  if (why === "cause")
    return {
      and: "you asked what caused something",
      but: lowerFirst(reason).replace(/\.$/, ""),
      so: "ask about sign-ups in one month and I will show what changed",
      left: { title: "What I can answer today", lead: "What changed in sign-ups in any month of 2025, and what would settle the cause.", note: "For example: Why did sign-ups jump in November?" },
      right: { title: "Why I stopped", lead: "Nothing in this data records why a player joined, stayed or left.", note: "A guess about the cause would look like an answer." },
      steps: [
        { title: "Name one month", detail: "For example November, so it can be compared with October." },
        { title: "Name sign-ups", detail: "That is the number I can follow month by month." },
        { title: "Or drop the why", detail: "Ask for day-90 retention by month to see where it moved." },
      ],
    };
  if (why === "wording")
    return {
      and: "I know the number you are after",
      but: lowerFirst(reason).replace(/\.$/, ""),
      so: "say it a simpler way and I will try again",
      left: { title: "What I can answer today", lead: `I can split results by ${joinList(cuts)}.`, note: "I can also find the highest or the lowest of any of those." },
      right: { title: "Why I stopped", lead: "I match a fixed set of words. I am not an LLM.", note: "Skipping a word I do not know could give you a real number for a different question." },
      steps: [
        { title: "Name the number", detail: "For example sign-ups, or day-90 retention." },
        { title: "Name the cut", detail: "For example by channel, or for November." },
        { title: "Or build it by hand", detail: "The manual builder lists every metric and cut." },
      ],
    };
  if (why === "scope")
    return {
      and: "the metric is one I can calculate",
      but: lowerFirst(reason),
      so: "ask again with a cut the data has",
      left: { title: "What I can answer today", lead: `I can split results by ${joinList(cuts)}.`, note: "The data covers sign-ups in calendar 2025." },
      right: { title: "What is missing", lead: "That detail was never recorded for these players.", note: "Ignoring it would give a real number for a different question." },
      steps: [
        { title: "Ask with a cut the data has", detail: `Try ${joinList(cuts)}.` },
        { title: "Or leave the detail out", detail: "Then the total is the right answer, and is labelled as one." },
        { title: "Record it from now on", detail: "Capture it at sign-up, then add it to the registry as a dimension." },
      ],
    };
  if (why === "unmatched")
    return {
      and: "I looked for a governed metric",
      but: lowerFirst(reason),
      so: "name one of the metrics below, or try an example",
      left: { title: "What I can answer today", lead: suggestions.slice(0, 4).join(", ") + ".", note: "Each has an owner, a formula and checks." },
      right: { title: "Why there is no answer", lead: "I match a fixed set of phrasings. I am not an LLM.", note: "A differently worded question may need the metric's name in it." },
      steps: [
        { title: "Name a metric", detail: "For example sign-ups, or day-90 retention." },
        { title: "Add a cut", detail: "For example by channel, or for November." },
        { title: "Or build it by hand", detail: "The manual builder lists every metric and cut." },
      ],
    };
  return {
    and: "the question was understood",
    but: lowerFirst(reason),
    so: "define it once in the registry, then ask again",
    left: { title: "What I can answer today", lead: suggestions.slice(0, 4).join(", ") + ".", note: "Each has an owner, a formula and checks." },
    right: { title: "What is missing", lead: "An owner, a formula and a reason it can be trusted.", note: "Without them, any number would be a guess." },
    steps: [
      { title: "Name an owner", detail: "Someone accountable for what the number means." },
      { title: "Write the formula", detail: "Built only from governed metrics and dimensions." },
      { title: "Add it to the registry", detail: "Then QueryForge answers it like any other question, with the same checks." },
    ],
  };
}
