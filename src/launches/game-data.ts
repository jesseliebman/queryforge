import { mulberry32, pick } from "../core/random";
import type { Rows } from "../core/types";

/**
 * Made-up data for the game launch. Everything here is invented, and the patterns are planted on purpose:
 * Cometcart gets the most clicks, Lanternshop the most pre-orders, and phones visit more but click through less.
 * It also carries the mess the process has to clean up: old versions, assist rows, crawlers and untracked visitors.
 */
export const DAYS = Array.from({ length: 28 }, (_, i) => new Date(Date.UTC(2026, 2, 2 + i)).toISOString().slice(0, 10));
const CHANNELS = { "Social ads": 0.42, "Creator videos": 0.2, "Search ads": 0.17, Email: 0.1, none: 0.11 };
const CLICKS_THROUGH: Record<keyof typeof CHANNELS, number> = { "Social ads": 0.14, "Creator videos": 0.36, "Search ads": 0.27, Email: 0.4, none: 0.24 };
const DEVICES = { Phone: 0.66, Computer: 0.27, Tablet: 0.07 };
const DEVICE_LIFT = { Phone: 0.72, Computer: 1.65, Tablet: 1 };
const CLICKED = { Cometcart: 0.52, Lanternshop: 0.3, Burrowbuy: 0.18 };
const SOLD = { Cometcart: 13, Lanternshop: 19, Burrowbuy: 7 };
const CAMPAIGN = { "Social ads": "Star dog", "Creator videos": "Play along", "Search ads": "Space games", Email: "", none: "" };

export function gameData(seed = 20260302): Rows {
  const rnd = mulberry32(seed);
  const rows = { site_events: [], conversions: [], link_clicks: [], store_preorders: [], email_sends: [] } as Rows;
  let visitor = 0, click = 0, event = 0, conversion = 0;
  DAYS.forEach((day, d) => {
    const visits = Math.round(210 + 40 * Math.sin(d / 2.2) + rnd() * 30 + (d === 0 ? 120 : 0));
    for (let i = 0; i < visits; i++) {
      const v = `v${++visitor}`, channel = pick(CHANNELS, rnd()), device = pick(DEVICES, rnd());
      let c: string | null = null;
      if (channel !== "none") {
        c = `k${++click}`;
        rows.link_clicks!.push([c, day, channel, channel === "Email" ? (d < 14 ? "First look" : "Last call") : CAMPAIGN[channel], 0]);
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
    for (let i = 0; i < 25 + rnd() * 20; i++) rows.link_clicks!.push([`k${++click}`, day, pick({ "Social ads": 7, "Search ads": 3 }, rnd()), "Star dog", 1]);
    for (const [store, base] of Object.entries(SOLD)) for (const [country, share] of [["US", 0.6], ["CA", 0.15], ["UK", 0.25]] as const) {
      const units = Math.round(base * share * (0.7 + rnd() * 0.7) * (d === 0 ? 1.8 : 1));
      rows.store_preorders!.push([day, store, country, units, rnd() < 0.12 ? -1 : 0]);
    }
  });
  for (const [campaign, day] of [["First look", DAYS[1]!], ["Last call", DAYS[16]!]] as const) for (let s = 1; s <= 3000; s++) if (rnd() < 0.96) rows.email_sends!.push([`s${s}`, day, campaign, rnd() < 0.13 ? 1 : 0]);
  return rows;
}
