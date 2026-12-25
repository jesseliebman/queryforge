import { mulberry32, pick } from "../core/random";
import type { Rows } from "../core/types";

/**
 * Made-up data for the partner pilot. Everything is invented, and the patterns are planted on purpose:
 * social ads bring the most people, people from email go to a store most often, and about as many start in each of the last two weeks.
 * Fewer of the people who start go on to a store each week. That fall is planted too: see STILL_GOES.
 * The mess: our own testers, crawlers, people who reach a store without playing, and people who come back on another link.
 * The partner's report and the website export are made from the same visits, but each counts in its own way.
 */
export const DAYS = Array.from({ length: 21 }, (_, i) => new Date(Date.UTC(2026, 4, 4 + i)).toISOString().slice(0, 10));
const CHANNELS = { "Social ads": 0.46, "Creator videos": 0.22, Email: 0.11, "Fan forum": 0.012, none: 0.198 };
const FINISHES: Record<keyof typeof CHANNELS, number> = { "Social ads": 0.38, "Creator videos": 0.55, Email: 0.62, "Fan forum": 0.5, none: 0.47 };
const GOES: Record<keyof typeof CHANNELS, number> = { "Social ads": 0.1, "Creator videos": 0.17, Email: 0.27, "Fan forum": 0.2, none: 0.14 };
/** Of the people who would go to a store in week one, the share who still do in each week. */
const STILL_GOES = [1, 0.95, 0.8];

export function pilotData(seed = 20260511): Rows {
  // The weekly fall has its own draws, so changing it moves store visits and nothing else.
  const rnd = mulberry32(seed), fall = mulberry32(seed + 1);
  const rows = { level_events: [], level_links: [], level_emails: [], level_spend: [], partner_report: [], page_visits: [] } as Rows;
  let person = 0, event = 0, click = 0;
  DAYS.forEach((day, d) => {
    const log = (who: string, on: number, name: string, staff = 0) => { if (on < DAYS.length) rows.level_events!.push([`g${++event}`, who, DAYS[on]!, name, staff]); };
    const base = d < 7 ? 58 + d * 9 : 112;
    const crowd = Math.round(base * (0.9 + rnd() * 0.2));
    let sessions = 0, minutes = 0;
    const play = () => { sessions++; minutes += 4 + Math.floor(rnd() * 9); };
    for (let i = 0; i < crowd; i++) {
      const who = `q${++person}`, channel = pick(CHANNELS, rnd());
      if (channel !== "none") rows.level_links!.push([`j${++click}`, who, day, channel, 0]);
      // Some people click a link and never start.
      if (channel !== "none" && rnd() < 0.8) for (let k = 0; k < 2; k++) rows.level_links!.push([`j${++click}`, `x${click}`, day, channel, 0]);
      log(who, d, "start"); play();
      if (rnd() < 0.18) { log(who, d + 1, "start"); play(); if (rnd() < 0.5 && d + 1 < DAYS.length) rows.level_links!.push([`j${++click}`, who, DAYS[d + 1]!, "Social ads", 0]); }
      if (rnd() < FINISHES[channel]) log(who, d, "finish");
      if (rnd() < GOES[channel]) { const on = rnd() < 0.85 ? d : d + 1; if (fall() < STILL_GOES[Math.floor(d / 7)]!) log(who, on, "store_click"); }
    }
    for (let i = 0; i < 6; i++) { log(`staff${i}`, d, "start", 1); log(`staff${i}`, d, "finish", 1); log(`staff${i}`, d, "store_click", 1); play(); }
    for (let i = 0; i < 8; i++) log(`h${++person}`, d, "store_click");
    for (let i = 0; i < 15; i++) rows.level_links!.push([`j${++click}`, `bot${i}`, day, "Social ads", 1]);
    rows.partner_report!.push([day, sessions, minutes, Math.round(minutes * 0.35)]);
    rows.page_visits!.push([day, "Free level", Math.round(crowd * (2.6 + rnd() * 0.5))], [day, "Home", Math.round(900 + rnd() * 200)]);
    rows.level_spend!.push([day, "Try the first level", Math.round((d < 7 ? 260 : 340) * (0.9 + rnd() * 0.2))]);
    if (d === 2 || d === 9 || d === 16) for (let i = 1; i <= 1500; i++) if (rnd() < 0.95) rows.level_emails!.push([`s${i}`, day, "Play it now"]);
  });
  return rows;
}
