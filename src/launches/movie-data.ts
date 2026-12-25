import { mulberry32, pick } from "../core/random";
import type { Rows } from "../core/types";

/**
 * Made-up data for the movie launch. Everything is invented, and the patterns are planted on purpose:
 * the teaser is watched by more people, full trailer viewers go for tickets more often, the last two weeks are level,
 * and one region has too few survey answers to compare. The mess: autoplay views and sales the sellers correct later.
 */
export const DAYS = Array.from({ length: 21 }, (_, i) => new Date(Date.UTC(2026, 4, 4 + i)).toISOString().slice(0, 10));
const FULL_FROM = 7;
const REGIONS = { North: 0.2, South: 0.34, East: 0.23, West: 0.19, Islands: 0.04 };
const HEARD = { North: 0.63, South: 0.45, East: 0.41, West: 0.38, Islands: 0.5 };
const SELLERS = { Popcornpass: 0.5, "Front Row": 0.32, Seatmoose: 0.18 };
const GOES = { Teaser: 0.08, "Full trailer": 0.21 };
const FINISHES = { Teaser: 0.72, "Full trailer": 0.41 };
type Trailer = keyof typeof GOES;

export function movieData(seed = 20260504): Rows {
  const rnd = mulberry32(seed);
  const rows = { trailer_views: [], ticket_clicks: [], video_site: [], ticket_sales: [], survey: [] } as Rows;
  let person = 0, view = 0, click = 0;
  const watch = (who: string, d: number, trailer: Trailer, auto = 0) => rows.trailer_views!.push([`w${++view}`, who, DAYS[d]!, trailer, auto ? 0 : rnd() < FINISHES[trailer] ? 1 : 0, auto]);
  const goes = (who: string, d: number) => rows.ticket_clicks!.push([`t${++click}`, who, DAYS[d]!, pick(SELLERS, rnd())]);
  DAYS.forEach((day, d) => {
    const crowd = 250 + Math.round(30 * Math.sin(d) + rnd() * 25);
    for (let i = 0; i < crowd; i++) {
      const who = `p${++person}`, trailer: Trailer = d < FULL_FROM || rnd() < 0.42 ? "Teaser" : "Full trailer";
      watch(who, d, trailer);
      if (rnd() < 0.15) watch(who, d, trailer);
      if (rnd() < GOES[trailer]) goes(who, d);
      // Some come back later and watch the full trailer too.
      const later = Math.max(d, FULL_FROM) + Math.floor(rnd() * 4);
      if (trailer === "Teaser" && rnd() < 0.1 && later < DAYS.length) { watch(who, later, "Full trailer"); if (rnd() < GOES["Full trailer"]) goes(who, later); }
    }
    for (let i = 0; i < 120; i++) watch(`p${++person}`, d, d < FULL_FROM || rnd() < 0.5 ? "Teaser" : "Full trailer", 1);
    for (let i = 0; i < 9 + rnd() * 6; i++) goes(`p${++person}`, d);
    rows.video_site!.push([day, "Teaser", Math.round((d < FULL_FROM ? 5200 : 2600) * (0.85 + rnd() * 0.3))]);
    if (d >= FULL_FROM) rows.video_site!.push([day, "Full trailer", Math.round(4300 * (0.85 + rnd() * 0.3))]);
    for (const [seller, s] of Object.entries(SELLERS)) for (const [region, r] of Object.entries(REGIONS)) {
      const tickets = Math.round((d < FULL_FROM ? 95 : 240) * s * r * (0.85 + rnd() * 0.3));
      // About a quarter are corrected later. Only the newest revision counts.
      const corrected = rnd() < 0.25;
      if (corrected) rows.ticket_sales!.push([day, seller, region, 1, tickets + 3 + Math.round(rnd() * 6)]);
      rows.ticket_sales!.push([day, seller, region, corrected ? 2 : 1, tickets]);
    }
  });
  for (const w of [0, 7, 14]) for (const region of Object.keys(REGIONS) as (keyof typeof REGIONS)[]) {
    const asked = region === "Islands" ? 7 : 130 + Math.round(rnd() * 20);
    rows.survey!.push([DAYS[w]!, region, asked, Math.round(asked * HEARD[region] * (0.95 + rnd() * 0.1))]);
  }
  return rows;
}
