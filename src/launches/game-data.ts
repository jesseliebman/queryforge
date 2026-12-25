import { mulberry32, pick } from "../core/random";
import type { Rows } from "../core/types";

/**
 * Made-up data for the game launch. Everything here is invented, and the patterns are planted on purpose:
 * Cometcart gets the most clicks, Lanternshop the most pre-orders, phones visit more but click through less,
 * and people who search for the game by name cost the least per store click.
 * It also carries the mess the process has to clean up: old versions, assist rows, crawlers, untracked visitors and links nobody filled in.
 */
export const DAYS = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2026, 2, 2 + i)).toISOString().slice(0, 10));
const CHANNELS = { "Social ads": 0.38, "Creator videos": 0.17, "Search ads": 0.17, "Our own posts": 0.1, Email: 0.08, none: 0.1 };
const CLICKS_THROUGH: Record<keyof typeof CHANNELS, number> = { "Social ads": 0.14, "Creator videos": 0.36, "Search ads": 0.27, "Our own posts": 0.31, Email: 0.4, none: 0.24 };
const DEVICES = { Phone: 0.66, Computer: 0.27, Tablet: 0.07 };
const DEVICE_LIFT = { Phone: 0.72, Computer: 1.65, Tablet: 1 };
const CLICKED = { Cometcart: 0.52, Lanternshop: 0.3, Burrowbuy: 0.18 };
const SOLD = { Cometcart: 13, Lanternshop: 19, Burrowbuy: 7 };
const CAMPAIGN = { "Creator videos": "Play along", "Our own posts": "Our posts" };
/** The paid ads: how often each brings a click, and what it costs a day. An empty campaign is a link nobody filled in. */
const ADS: Record<string, { channel: "Social ads" | "Search ads"; campaign: string | null; ad: string | null; weight: number; cost: number }> = {
  helmet15: { channel: "Social ads", campaign: "Dog lovers", ad: "Helmet, 15 seconds", weight: 0.34, cost: 96 },
  helmet30: { channel: "Social ads", campaign: "Dog lovers", ad: "Helmet, 30 seconds", weight: 0.2, cost: 71 },
  moon15: { channel: "Social ads", campaign: "Space fans", ad: "Moon landing, 15 seconds", weight: 0.3, cost: 118 },
  moon6: { channel: "Social ads", campaign: "Space fans", ad: "Moon landing, 6 seconds", weight: 0.07, cost: 29 },
  blank: { channel: "Social ads", campaign: null, ad: null, weight: 0.09, cost: 0 },
  name: { channel: "Search ads", campaign: "Search by name", ad: "The game's name", weight: 0.55, cost: 24 },
  genre: { channel: "Search ads", campaign: "Space games", ad: "Genre search", weight: 0.45, cost: 67 },
};
const adFor = (channel: string, r: number) => ADS[pick(Object.fromEntries(Object.entries(ADS).filter(([, a]) => a.channel === channel).map(([k, a]) => [k, a.weight])), r)]!;
const NETWORKS = { Chirpmoose: { posts: 2, views: 5200 }, Snapantler: { posts: 1, views: 8900 }, Clipbog: { posts: 1, views: 7400 } };

export function gameData(seed = 20260302): Rows {
  const rnd = mulberry32(seed);
  const rows = { site_events: [], conversions: [], link_clicks: [], store_preorders: [], email_sends: [], ad_spend: [], social_export: [] } as Rows;
  let visitor = 0, click = 0, event = 0, conversion = 0;
  DAYS.forEach((day, d) => {
    const visits = Math.round(210 + 40 * Math.sin(d / 2.2) + rnd() * 30 + (d === 0 ? 120 : 0));
    for (let i = 0; i < visits; i++) {
      const v = `v${++visitor}`, channel = pick(CHANNELS, rnd()), device = pick(DEVICES, rnd());
      let c: string | null = null;
      if (channel !== "none") {
        c = `k${++click}`;
        const paid = channel === "Social ads" || channel === "Search ads" ? adFor(channel, rnd()) : null;
        rows.link_clicks!.push([c, day, channel, paid ? paid.campaign : channel === "Email" ? (d < 14 ? "First look" : "Last call") : CAMPAIGN[channel as keyof typeof CAMPAIGN], paid ? paid.ad : null, 0]);
      }
      rows.site_events!.push([`e${++event}`, v, day, "page_view", null, device]);
      if (rnd() >= CLICKS_THROUGH[channel] * DEVICE_LIFT[device]) continue;
      const times = rnd() < 0.2 ? 2 : 1;
      for (let t = 0; t < times; t++) rows.site_events!.push([`e${++event}`, v, day, "store_click", pick(CLICKED, rnd()), device]);
      if (!c) continue;
      const id = `n${++conversion}`;
      // About a third are corrected later. The old version points at the wrong click and must not be used.
      const corrected = rnd() < 0.33;
      if (corrected) rows.conversions!.push([id, 1, v, `k${Math.max(1, click - 5)}`, "credited", day]);
      rows.conversions!.push([id, corrected ? 2 : 1, v, c, "credited", day]);
      if (rnd() < 0.3) rows.conversions!.push([id, corrected ? 2 : 1, v, `k${Math.max(1, click - 9)}`, "assist", day]);
    }
    for (let i = 0; i < 25 + rnd() * 20; i++) rows.link_clicks!.push([`k${++click}`, day, pick({ "Social ads": 7, "Search ads": 3 }, rnd()), "Dog lovers", "Helmet, 15 seconds", 1]);
    for (const a of Object.values(ADS)) if (a.campaign) rows.ad_spend!.push([day, a.campaign, a.ad, Math.round(a.cost * (0.85 + rnd() * 0.3))]);
    for (const [network, n] of Object.entries(NETWORKS)) rows.social_export!.push([day, network, n.posts, Math.round(n.views * (0.7 + rnd() * 0.6))]);
    for (const [store, base] of Object.entries(SOLD)) for (const [country, share] of [["US", 0.6], ["CA", 0.15], ["UK", 0.25]] as const) {
      const units = Math.round(base * share * (0.7 + rnd() * 0.7) * (d === 0 ? 1.8 : 1));
      rows.store_preorders!.push([day, store, country, units, rnd() < 0.12 ? -1 : 0]);
    }
  });
  for (const [campaign, day] of [["First look", DAYS[1]!], ["Last call", DAYS[16]!]] as const) for (let s = 1; s <= 3000; s++) if (rnd() < 0.96) rows.email_sends!.push([`s${s}`, day, campaign, rnd() < 0.13 ? 1 : 0]);
  return rows;
}
