import { leaders, perDollarAhead } from "../core/chance";
import { days, span, weeks } from "../core/dates";
import { SMALL_GROUP } from "../core/intake";
import { Ledger } from "../core/ledger";
import { by, measures, slug, sum } from "../core/measure";
import type { Choice, Drill, DrillPage, Results } from "../core/types";
import { DAYS } from "./game-data";

const WINDOW = { start: DAYS[0]!, end: DAYS.at(-1)! };
const NAME_SEARCH = ["Search by name", "The game's name"];

/** The ads team's version: the main report's people and clicks, cut by campaign, ad or week, with spend beside them. */
function make(results: Results, { from, to, only, by: cut }: Choice): DrillPage {
  const ledger = new Ledger(), { count, money, per100, costPer } = measures(ledger);
  const chosen = new Set(days({ start: from, end: to }));
  const all = results["people_by_ad"]!.filter((r) => chosen.has(r.day!) && (only === "All" || r.channel === only));
  // Spend has no channel of its own. The campaign carries it across.
  const channelOf = new Map(results["people_by_ad"]!.map((r) => [r.campaign!, r.channel!]));
  const spent = results["spend_by_ad"]!.filter((r) => chosen.has(r.day!) && (only === "All" || channelOf.get(r.campaign!) === only));

  const line = (id: string, label: string, rows: typeof all, cost: typeof spent) => {
    const clicks = count(`${id}.clicks`, `${label}: ad clicks`, sum(rows, "clicks"), "Clicks on the ads' links, crawlers taken out", "people_by_ad");
    const people = count(`${id}.people`, `${label}: people who went to a store`, sum(rows, "people"), "Different people, counted for the ad that gets the credit", "people_by_ad");
    const spend = cost.length ? money(`${id}.spend`, `${label}: spend`, sum(cost, "spend"), "What the ad platforms report, added up", "spend_by_ad") : null;
    const few = people.value < SMALL_GROUP;
    return { label, clicks, people, spend, few, rate: few ? null : per100(`${id}.rate`, `${label}: people who go to a store, per 100 clicks`, people, clicks), each: few || !spend ? null : costPer(`${id}.each`, `${label}: spend per person who went to a store`, spend, people) };
  };
  const total = line("all", "Everything shown", all, spent);
  const groups = cut === "Week"
    ? weeks(WINDOW, from, to).map((w, i) => line(`week${i}`, span(w[0]!, w.at(-1)!), all.filter((r) => w.includes(r.day!)), spent.filter((r) => w.includes(r.day!))))
    : cut === "Ad"
      ? by(all, "ad").map((a) => line(`ad.${slug(a)}`, a, all.filter((r) => r.ad === a), spent.filter((r) => r.ad === a)))
      : by(all, "campaign").map((c) => line(`campaign.${slug(c)}`, c, all.filter((r) => r.campaign === c), spent.filter((r) => r.campaign === c)));
  if (cut !== "Week") groups.sort((a, b) => b.people.value - a.people.value);
  const few = groups.filter((g) => g.few), compared = cut !== "Week" && groups.filter((g) => g.each).length > 1;
  // Everything with a cost is in the running, even a row too small to print a rate for: it could still be the cheapest.
  const running = groups.filter((g) => g.spend?.value).sort((a, b) => b.people.value / b.spend!.value - a.people.value / a.spend!.value), best = running[0];
  // People whose link had no campaign belong to one of their channel's ads, and nobody knows which. A winner has to hold even if they're all its rival's.
  const paid = new Set(results["spend_by_ad"]!.map((r) => r.campaign!)), channels = new Map(all.map((r) => [cut === "Ad" ? r.ad! : r.campaign!, r.channel!]));
  const loose = (label: string) => sum(all.filter((r) => !paid.has(r.campaign!) && r.channel === channels.get(label)), "people");
  const tops = leaders(running, (a, b) => perDollarAhead({ part: a.people.value, all: a.spend!.value }, { part: b.people.value + loose(b.label), all: b.spend!.value })), clear = compared && tops.length === 1 && !best!.few;
  const byName = clear && NAME_SEARCH.includes(best!.label);
  return {
    ledger,
    ...(clear && { short: { title: `${best!.label} costs least.`, rest: "For each person who goes to a store." } }),
    headline: clear ? `${best!.label} costs least per person who goes to a store.` : `${total.people.text} people went to a store from an ad.`,
    might: byName ? "These people typed the game's name. They may have come without the ad." : compared && tops.length > 1 ? "The cheapest ones are too close to call." : clear ? "The platforms choose who sees each ad, so it may be the people and not the ad." : "This shows how much, not why.",
    cards: [
      { label: "Ad spend", kind: "As reported", entry: total.spend?.id, note: "What the ad platforms say" },
      { label: "Ad clicks", kind: "Counted", entry: total.clicks.id, note: "Our link tracking, crawlers out" },
      { label: "People who went to a store", kind: "Counted", entry: total.people.id, note: "Counted for the credited ad" },
      { label: "Spend per person", kind: "A hint", entry: total.each?.id, note: total.each ? "Not the cost of a pre-order" : "Too few people to say" },
    ],
    grids: [{
      title: `By ${cut.toLowerCase()}`,
      columns: [cut, "Spend per person", "Go to a store", "Spend", "Ad clicks", "Per 100 clicks"],
      rows: groups.map((g) => ({ label: g.label, few: g.few, entries: [g.each?.id ?? "", g.people.id, g.spend?.id ?? "", g.clicks.id, g.rate?.id ?? ""] })),
      note: `${few.length ? `Rows with fewer than ${SMALL_GROUP} people show no rates. ` : ""}Pre-orders carry no ad or campaign, so nothing here is a sale.`,
    }],
  };
}

export const adsDrill: Drill = {
  filter: "Channel", only: ["All", "Social ads", "Search ads"], by: ["Campaign", "Ad", "Week"],
  start: { from: WINDOW.start, to: WINDOW.end, only: "All", by: "Campaign" },
  note: "Links with no campaign are shown as they are. Fill in the campaign on every link and they'll have a place next time.", make,
};
