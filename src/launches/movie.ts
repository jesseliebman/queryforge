import { shareAhead } from "../core/chance";
import { SMALL_GROUP } from "../core/intake";
import { Ledger, whole } from "../core/ledger";
import { by, measures, type Rec, slug, sum } from "../core/measure";
import type { Check, Kit, Launch, Report, Results } from "../core/types";
import { DAYS, movieData } from "./movie-data";

const launch: Launch = {
  id: "movie",
  window: { start: DAYS[0]!, end: DAYS.at(-1)! },
  tables: [
    {
      name: "trailer_views", label: "Trailer views on our site", grain: "One row per view", from: "The movie's own website",
      columns: [
        { name: "view_id", type: "TEXT", about: "One view" }, { name: "visitor_id", type: "TEXT", means: "visitor", about: "An anonymous visitor" },
        { name: "view_day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "trailer", type: "TEXT", means: "trailer", about: "Teaser or full trailer" },
        { name: "finished", type: "INTEGER", about: "1 when they reached the end" }, { name: "is_autoplay", type: "INTEGER", about: "1 when it started by itself" },
      ],
      rules: [{ pattern: /is_autoplay\s*=\s*0/i, why: "take out the views that started by themselves." }],
    },
    {
      name: "ticket_clicks", label: "Ticket button clicks", grain: "One row per click to a ticket seller", from: "The movie's own website",
      columns: [
        { name: "click_id", type: "TEXT", about: "One click" }, { name: "visitor_id", type: "TEXT", means: "visitor", about: "The same visitor id as the trailer views" },
        { name: "click_day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "seller", type: "TEXT", means: "seller", about: "The ticket seller" },
      ],
      rules: [{ pattern: /click_day\s+BETWEEN/i, why: "filter on click_day." }],
    },
    {
      name: "video_site", label: "Views on the video site", grain: "One total per trailer and day", from: "A video site's daily export",
      columns: [{ name: "view_day", type: "TEXT", means: "day", about: "Day, as the site counts it" }, { name: "trailer", type: "TEXT", means: "trailer", about: "Teaser or full trailer" }, { name: "views", type: "INTEGER", about: "Views, by the site's own rule" }],
      rules: [{ pattern: /view_day\s+BETWEEN/i, why: "filter on view_day." }],
    },
    {
      name: "ticket_sales", label: "Tickets sold", grain: "One total per seller, region and day, and again when it's corrected", from: "The ticket sellers' reports",
      columns: [
        { name: "sale_day", type: "TEXT", means: "day", about: "Day, as the seller counts it" }, { name: "seller", type: "TEXT", means: "seller", about: "The ticket seller" },
        { name: "region", type: "TEXT", means: "region", about: "Region" }, { name: "revision", type: "INTEGER", about: "Goes up when the seller corrects the total" }, { name: "tickets", type: "INTEGER", about: "Tickets" },
      ],
      rules: [{ pattern: /sale_day\s+BETWEEN/i, why: "filter on sale_day." }, { pattern: /PARTITION BY s\.sale_day, s\.seller, s\.region ORDER BY s\.revision DESC/i, why: "keep the newest revision only, or corrected days count twice." }],
    },
    {
      name: "survey", label: "Survey", grain: "One total per region and week", from: "A weekly survey",
      columns: [{ name: "week_start", type: "TEXT", about: "First day of the week" }, { name: "region", type: "TEXT", means: "region", about: "Region" }, { name: "asked", type: "INTEGER", about: "People asked" }, { name: "heard", type: "INTEGER", about: "People who had heard of the movie" }],
      rules: [{ pattern: /week_start\s+BETWEEN/i, why: "filter on week_start." }],
    },
  ],
  pairs: [
    { a: "trailer_views", b: "ticket_clicks", say: "Both know the visitor, so we can see who watched and then went for tickets." },
    { a: "ticket_clicks", b: "ticket_sales", say: "Both know the seller and the day. Neither knows who bought." },
    { a: "trailer_views", b: "video_site", say: "Both know the trailer and the day. Each counts a view its own way." },
    { a: "survey", b: "ticket_sales", say: "Both know the region. The people asked aren't the people who bought." },
  ],
  cannot: [
    { ask: "Which trailer sold the most tickets?", table: "ticket_sales", needs: ["visitor", "trailer"], say: "The sellers send a total per day. It doesn't say who bought or what they had watched." },
    { ask: "Did people on the video site go on to buy?", table: "video_site", needs: ["visitor"], say: "The video site sends totals. We never see its viewers." },
  ],
  queries: [
    {
      id: "clicks_by_day", purpose: "Clicks to ticket sellers per day", columns: ["day", "clicks"], daily: "day",
      sql: `SELECT c.click_day AS day, COUNT(*) AS clicks
FROM ticket_clicks c
WHERE c.click_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY c.click_day`,
    },
    {
      id: "clicks_by_path", purpose: "Whether they watched a trailer here first", columns: ["path", "people", "clicks"],
      sql: `WITH watched AS (
  SELECT v.visitor_id, MIN(v.view_day) AS first_day
  FROM trailer_views v
  WHERE v.is_autoplay = 0
  GROUP BY v.visitor_id
)
SELECT CASE WHEN w.visitor_id IS NULL THEN 'No trailer first' ELSE 'Trailer first' END AS path,
  COUNT(DISTINCT c.visitor_id) AS people, COUNT(*) AS clicks
FROM ticket_clicks c
LEFT JOIN watched w ON w.visitor_id = c.visitor_id AND w.first_day <= c.click_day
WHERE c.click_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY CASE WHEN w.visitor_id IS NULL THEN 'No trailer first' ELSE 'Trailer first' END`,
    },
    {
      id: "people_by_trailer", purpose: "Who watched each trailer, and who then went for tickets", columns: ["trailer", "views", "viewers", "people"],
      sql: `SELECT v.trailer AS trailer, COUNT(DISTINCT v.view_id) AS views,
  COUNT(DISTINCT v.visitor_id) AS viewers, COUNT(DISTINCT c.visitor_id) AS people
FROM trailer_views v
LEFT JOIN ticket_clicks c ON c.visitor_id = v.visitor_id
  AND c.click_day >= v.view_day AND c.click_day BETWEEN '{{start}}' AND '{{end}}'
WHERE v.is_autoplay = 0
  AND v.view_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY v.trailer`,
    },
    {
      id: "video_site_views", purpose: "Views the video site counted", columns: ["day", "trailer", "views"], daily: "day",
      sql: `SELECT y.view_day AS day, y.trailer AS trailer, SUM(y.views) AS views
FROM video_site y
WHERE y.view_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY y.view_day, y.trailer`,
    },
    {
      id: "tickets_by_region", purpose: "Tickets sold per day and region, corrections applied", columns: ["day", "region", "tickets"], daily: "day",
      sql: `WITH ranked AS (
  SELECT s.sale_day, s.region, s.tickets,
    ROW_NUMBER() OVER (PARTITION BY s.sale_day, s.seller, s.region ORDER BY s.revision DESC) AS newest
  FROM ticket_sales s
  WHERE s.sale_day BETWEEN '{{start}}' AND '{{end}}'
)
SELECT r.sale_day AS day, r.region AS region, SUM(r.tickets) AS tickets
FROM ranked r
WHERE r.newest = 1
GROUP BY r.sale_day, r.region`,
    },
    {
      id: "survey_by_region", purpose: "People who have heard of the movie, by region", columns: ["region", "asked", "heard"],
      sql: `SELECT q.region AS region, SUM(q.asked) AS asked, SUM(q.heard) AS heard
FROM survey q
WHERE q.week_start BETWEEN '{{start}}' AND '{{end}}'
GROUP BY q.region`,
    },
  ],
  followUps: [{
    id: "finish", ask: "Do people watch to the end?",
    definition: "Out of every 100 people who start a trailer on our site, how many reach the end at least once.",
    query: {
      id: "finished_by_trailer", purpose: "Who reached the end of each trailer", columns: ["trailer", "viewers", "finished"],
      sql: `SELECT v.trailer AS trailer, COUNT(DISTINCT v.visitor_id) AS viewers,
  COUNT(DISTINCT CASE WHEN v.finished = 1 THEN v.visitor_id END) AS finished
FROM trailer_views v
WHERE v.is_autoplay = 0
  AND v.view_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY v.trailer`,
    },
  }],
  trials: {
    late: "ticket_sales",
    bad: { ask: "Ask who bought a ticket", hint: "Add a query for something the ticket sellers never send.", query: { id: "ticket_buyers", purpose: "Tickets by buyer", columns: ["buyer", "tickets"], sql: `WITH ranked AS (
  SELECT s.buyer_id, s.tickets,
    ROW_NUMBER() OVER (PARTITION BY s.sale_day, s.seller, s.region ORDER BY s.revision DESC) AS newest
  FROM ticket_sales s
  WHERE s.sale_day BETWEEN '{{start}}' AND '{{end}}'
)
SELECT r.buyer_id AS buyer, SUM(r.tickets) AS tickets
FROM ranked r
WHERE r.newest = 1
GROUP BY r.buyer_id` } },
  },
};

/** Weeks closer than this are called the same. A judgment, not a statistical line. */
const LEVEL = 0.1;

export function movieReport(results: Results): { ledger: Ledger; checks: Check[]; report: Report } {
  const ledger = new Ledger(), checks: Check[] = [];
  const { count, share, per100 } = measures(ledger);
  const need = (id: string): Rec[] => { const r = results[id]; if (!r?.length) throw new Error(`${id} came back empty`); return r; };
  const days = need("clicks_by_day"), paths = need("clicks_by_path"), trailers = need("people_by_trailer"), site = need("video_site_views"), sales = need("tickets_by_region"), asked = need("survey_by_region");
  const small = (t: string) => t.toLowerCase();

  const total = sum(days, "clicks"), split = sum(paths, "clicks"), tied = total === split;
  checks.push({ id: "tie", label: tied ? "Two ways of counting agree" : "Two ways of counting disagree", status: tied ? "pass" : "fail", detail: `Ticket clicks added up by day: ${whole(total)}. By whether they watched first: ${whole(split)}.` });

  const all = trailers.map((r) => count(`viewers.${slug(r.trailer!)}`, `${r.trailer} viewers`, Number(r.viewers), "Different people who watched it on our site, autoplay taken out", "people_by_trailer"));
  const sumAll = count("viewers", "All trailer viewers, by trailer", all.reduce((s, e) => s + e.value, 0), "Viewers of each trailer, added up. Someone who watched both counts for each", "people_by_trailer");
  const films = trailers.map((r, i) => {
    const name = r.trailer!, p = count(`people.${slug(name)}`, `${name} viewers who went for tickets`, Number(r.people), "Different people who watched it and clicked to a ticket seller that day or later", "people_by_trailer");
    return { name, went: p, viewers: all[i]!, share: share(`viewers.${slug(name)}.share`, `${name}'s share of viewers`, all[i]!, sumAll), rate: per100(`rate.${slug(name)}`, `Out of 100 ${small(name)} viewers, how many go for tickets`, p, all[i]!) };
  });
  const top = (key: "share" | "rate") => [...films].sort((a, b) => b[key].value - a[key].value);
  const seen = top("share")[0]!, sends = top("rate")[0]!, next = top("rate")[1], differ = seen !== sends;
  // "More often" needs a gap luck wouldn't make.
  const of = (f: (typeof films)[number]) => ({ part: f.went.value, all: f.viewers.value }), tie = !!next && !shareAhead(of(sends), of(next));

  const weeks = by(days, "day").sort().reduce<string[][]>((w, d, i) => { (w[Math.floor(i / 7)] ??= []).push(d); return w; }, []).map((w, i) => ({
    name: `Week ${i + 1}`,
    clicks: count(`week${i + 1}.clicks`, `Week ${i + 1} ticket clicks`, sum(days.filter((r) => w.includes(r.day!)), "clicks"), "Clicks to a ticket seller, added up over the week", "clicks_by_day"),
    tickets: count(`week${i + 1}.tickets`, `Week ${i + 1} tickets sold`, sum(sales.filter((r) => w.includes(r.day!)), "tickets"), "Tickets sold, newest correction only, added up over the week", "tickets_by_region"),
  }));
  const [before, last] = [weeks.at(-2)!, weeks.at(-1)!];
  const move = (key: "clicks" | "tickets") => { const c = last[key].value / before[key].value - 1; return Math.abs(c) < LEVEL ? "level" : c > 0 ? "up" : "down"; };
  const [mc, mt] = [move("clicks"), move("tickets")];
  const weekTitle = mc === "level" && mt === "level" ? "Last week was about the same as the week before" : mc === mt ? `Clicks and tickets both went ${mc} last week` : `Last week, clicks ${mc === "level" ? "held steady" : `went ${mc}`} and tickets ${mt === "level" ? "held steady" : `went ${mt}`}`;

  const regions = asked.map((r) => {
    const name = r.region!, a = count(`asked.${slug(name)}`, `${name}: people asked`, Number(r.asked), "People asked in the survey, added up over the weeks", "survey_by_region");
    const h = count(`heard.${slug(name)}`, `${name}: people who have heard of it`, Number(r.heard), "People who said they had heard of the movie", "survey_by_region");
    return { name, asked: a, heard: h, enough: a.value >= SMALL_GROUP, rate: per100(`heard.${slug(name)}.rate`, `${name}: how many in 100 have heard of the movie`, h, a), tickets: count(`tickets.${slug(name)}`, `${name}: tickets sold`, sum(sales.filter((x) => x.region === name), "tickets"), "Tickets sold, newest correction only, added up over the days", "tickets_by_region") };
  }).sort((a, b) => b.tickets.value - a.tickets.value);
  const few = regions.filter((r) => !r.enough), heard = regions.filter((r) => r.enough).sort((a, b) => b.rate.value - a.rate.value), known = heard[0], buys = regions[0]!;
  const heardMost = !heard[1] || shareAhead({ part: known!.heard.value, all: known!.asked.value }, { part: heard[1].heard.value, all: heard[1].asked.value });
  checks.push({ id: "small", label: few.length ? `Too few survey answers from ${few.map((r) => r.name).join(" and ")}` : "Every region has enough survey answers", status: few.length ? "warn" : "pass", detail: few.length ? `Fewer than ${SMALL_GROUP} people were asked, so the report leaves out the rate.` : `At least ${SMALL_GROUP} people were asked in each.` });

  const here = count("views.here", "Views on our site", sum(trailers, "views"), "Every view people started themselves, added up", "people_by_trailer");
  const there = count("views.there", "Views on the video site", sum(site, "views"), "Every view the video site reported, added up", "video_site_views");

  const report: Report = {
    headline: tie ? `More people watch the ${small(seen.name)}. Neither one clearly gets more people looking for tickets.` : differ ? `More people watch the ${small(seen.name)}. ${sends.name} viewers go for tickets more often.` : `The ${small(seen.name)} is watched most, and its viewers go for tickets most often.`,
    might: tie ? "The gap between them is small enough to be luck." : differ ? `People may watch the ${small(sends.name)} because they already plan to go. This data can't show that.` : "That doesn't show the trailer is the reason they go.",
    panels: [
      { title: "Share of viewers", bars: top("share").map((f) => ({ label: f.name, entry: f.share.id })) },
      { title: "Go for tickets, per 100 viewers", bars: top("rate").map((f) => ({ label: f.name, entry: f.rate.id })) },
    ],
    panelNote: "On our own site, over the same three weeks. Someone who watched both counts for each.",
    grids: [
      { title: weekTitle, columns: ["Week", "Clicks to a seller", "Tickets sold"], rows: weeks.map((w) => ({ label: w.name, entries: [w.clicks.id, w.tickets.id] })), note: "They line up by week, not by person. Many people buy without visiting our site." },
      {
        title: !heardMost ? `${buys.name} buys the most tickets. No region has clearly heard of it most.` : known && known !== buys ? `${known.name} has heard of it most. ${buys.name} buys the most tickets.` : `${buys.name} has heard of it most and buys the most tickets.`,
        columns: ["Region", "Tickets sold", "Have heard of it, per 100"], rows: regions.map((r) => ({ label: r.name, entries: [r.tickets.id, ...(r.enough ? [r.rate.id] : [])] })),
        note: few.length ? `${few.map((r) => r.name).join(" and ")} is blank because too few people were asked. Regions also differ in size.` : "Regions also differ in size.",
      },
      { title: there.value > here.value ? "Most views happen where we can't see who's watching" : "Most views happen on our own site", columns: ["Trailer views", "Count"], rows: [{ label: "On our site", entries: [here.id] }, { label: "On the video site", entries: [there.id] }], note: "Each counts a view its own way. Compare the two, never add them." },
    ],
    notCovered: ["Which trailer led to a ticket.", "What people on the video site did next."],
    leads: [
      { id: "trailers", label: tie ? "The trailers are too close to call" : differ ? `${sends.name} viewers go for tickets more often` : `The ${small(sends.name)} leads on both`, what: `Out of 100 people who watch the ${small(sends.name)} on our site, ${sends.rate.text} go on to a ticket seller.${tie ? ` For the ${small(next!.name)} it's ${next!.rate.text}. Luck could explain the gap.` : differ ? ` For the ${small(seen.name)} it's ${seen.rate.text}, though more people watch it.` : ""}`, next: `Put the ${small(sends.name)} first on the site for a week and see if the number holds.` },
      { id: "weeks", label: weekTitle, what: `Last week ${last.clicks.text} clicks went to ticket sellers, against ${before.clicks.text} the week before. Tickets sold were ${last.tickets.text}, against ${before.tickets.text}.`, next: mc === "level" && mt === "level" ? "No change needed. Look again next week." : "Check what changed on the site and at the sellers that week." },
    ],
  };

  const ends = results["finished_by_trailer"];
  if (ends?.length) {
    const rows = ends.map((r) => {
      const name = r.trailer!, f = count(`finished.${slug(name)}`, `${name} viewers who reached the end`, Number(r.finished), "Different people who reached the end at least once", "finished_by_trailer");
      return { name, f, rate: per100(`finished.${slug(name)}.rate`, `Out of 100 ${small(name)} viewers, how many reach the end`, f, ledger.get(`viewers.${slug(name)}`)) };
    }).sort((a, b) => b.rate.value - a.rate.value);
    const most = rows[0]!, least = rows.at(-1)!;
    const clear = most === least || shareAhead({ part: most.f.value, all: ledger.get(`viewers.${slug(most.name)}`).value }, { part: least.f.value, all: ledger.get(`viewers.${slug(least.name)}`).value });
    const twist = !tie && most.name !== sends.name;
    report.grids.unshift({ title: clear ? `More people finish the ${small(most.name)}` : "Neither trailer is clearly finished more often", columns: ["Trailer", "Reached the end", "Per 100 viewers"], rows: rows.map((r) => ({ label: r.name, entries: [r.f.id, r.rate.id] })), note: tie || !clear ? "Finishing isn't the same as wanting a ticket." : twist ? `Finishing isn't the same as wanting a ticket. ${sends.name} viewers still go for tickets more often.` : "The one people finish is also the one whose viewers go for tickets more often." });
    if (rows.length > 1 && clear) report.leads.unshift({ id: "finish", label: `Fewer people finish the ${small(least.name)}`, what: `Out of 100 people who start the ${small(least.name)}, ${least.rate.text} reach the end. For the ${small(most.name)} it's ${most.rate.text}.`, next: `Find where people stop watching the ${small(least.name)}.` });
  }
  return { ledger, checks, report };
}

export const movie: Kit = {
  launch, data: movieData, report: movieReport,
  words: {
    name: "The movie", eyebrow: "Moosetail Media is about to release a movie", question: "Which trailer gets people looking for tickets?",
    problem: "The website sees who watches a trailer and clicks to a ticket seller. The sellers report what they sold. Nobody can match the two.",
    connect: "Trailers and tickets never meet.", emailSubject: "Ticket update", emailUnknown: "which trailer led to a ticket. The sellers don't share that.",
  },
};
