/**
 * What is on screen, as the part of the address after "#". It is never sent to a server and nothing else is stored.
 * Anything that doesn't read cleanly becomes the start screen.
 */
export type Route =
  | { kind: "start" }
  | { kind: "question"; question: string; meaning?: string; without?: string[]; draft?: boolean; /** Prepaid passes left out of the every-channel picture. */ freeOnly?: boolean }
  | { kind: "manual"; metrics: string[]; by: string[]; only?: { dimension: string; value: string }; without?: string[]; draft?: boolean };

export const MAX_QUESTION = 200;
const START: Route = { kind: "start" };

export function encodeRoute(r: Route): string {
  if (r.kind === "start") return "";
  const p = new URLSearchParams();
  if (r.kind === "question") {
    p.set("q", r.question);
    if (r.meaning) p.set("meaning", r.meaning);
    if (r.freeOnly) p.set("passes", "out");
  } else {
    p.set("metrics", r.metrics.join(","));
    if (r.by.length) p.set("by", r.by.join(","));
    if (r.only) p.set("only", `${r.only.dimension}:${r.only.value}`);
  }
  if (r.without?.length) p.set("without", r.without.join(","));
  if (r.draft) p.set("draft", "1");
  return "#" + p.toString();
}

export function decodeRoute(hash: string): Route {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const keys = [...p.keys()];
  // A cut-off or hand-edited address: unreadable characters, a repeated part, or a part that isn't ours.
  if (new Set(keys).size !== keys.length || [...p.values()].some((v) => v.includes("\uFFFD"))) return START;
  const only = (allowed: string[]) => keys.every((k) => allowed.includes(k));
  const list = (k: string) => (p.get(k) ?? "").split(",").filter(Boolean);
  if (p.has("draft") && p.get("draft") !== "1") return START;
  const shared = { ...(list("without").length && { without: list("without") }), ...(p.has("draft") && { draft: true }) };
  if (p.has("q") && only(["q", "meaning", "passes", "without", "draft"])) {
    const question = p.get("q")!.trim();
    if (p.has("passes") && p.get("passes") !== "out") return START;
    if (!question || question.length > MAX_QUESTION) return START;
    return { kind: "question", question, ...(p.get("meaning") && { meaning: p.get("meaning")! }), ...(p.has("passes") && { freeOnly: true }), ...shared };
  }
  if (p.has("metrics") && only(["metrics", "by", "only", "without", "draft"])) {
    const [dimension, ...value] = (p.get("only") ?? "").split(":");
    return { kind: "manual", metrics: list("metrics"), by: list("by"), ...(p.has("only") && { only: { dimension: dimension!, value: value.join(":") } }), ...shared };
  }
  return START;
}
