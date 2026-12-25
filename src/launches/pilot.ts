import { leaders, shareAhead } from "../core/chance";
import { days, shift, short, span, weeks } from "../core/dates";
import { SMALL_GROUP } from "../core/intake";
import { Ledger, whole } from "../core/ledger";
import { by, measures, slug, sum } from "../core/measure";
import type { Check, Choice, Drill, DrillPage, Kit, Launch, Report, Results } from "../core/types";
import { DAYS, pilotData } from "./pilot-data";

const PARTNER = "Skyhoof";
const WINDOW = { start: DAYS[0]!, end: DAYS.at(-1)! };
const launch: Launch = {
  id: "pilot",
  window: WINDOW,
  partner: PARTNER,
  tables: [
    {
      name: "level_events", label: "What players do", grain: "One row per start, finish or store click", from: "Our click tracking tool",
      columns: [
        { name: "event_id", type: "TEXT", about: "One event" }, { name: "visitor_id", type: "TEXT", means: "visitor", about: "An anonymous visitor" },
        { name: "event_day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "event_name", type: "TEXT", about: "start, finish or store_click" }, { name: "is_staff", type: "INTEGER", about: "1 for our own testers" },
      ],
      rules: [{ pattern: /is_staff\s*=\s*0/i, why: "take our own testers out." }],
    },
    {
      name: "level_links", label: "Link clicks", grain: "One row per click on a tracked link", from: "Our click tracking tool",
      columns: [
        { name: "click_id", type: "TEXT", means: "click", about: "One click" }, { name: "visitor_id", type: "TEXT", means: "visitor", about: "The same visitor id as the level" },
        { name: "click_day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "channel", type: "TEXT", means: "channel", about: "Where the link was" }, { name: "is_crawler", type: "INTEGER", about: "1 when a bot followed the link" },
      ],
      rules: [{ pattern: /is_crawler\s*=\s*0/i, why: "take the crawlers out." }],
    },
    {
      name: "level_emails", label: "Emails", grain: "One row per person per email", from: "Our customer database",
      columns: [{ name: "subscriber_id", type: "TEXT", means: "subscriber", about: "An email subscriber, not a website visitor" }, { name: "sent_day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "campaign", type: "TEXT", means: "campaign", about: "Campaign name" }],
      rules: [{ pattern: /sent_day\s+BETWEEN/i, why: "filter on sent_day." }],
    },
    {
      name: "level_spend", label: "Ad spend", grain: "One total per campaign and day", from: "The ad platforms, loaded daily", internal: `Our ad budget isn't ${PARTNER}'s to see.`,
      columns: [{ name: "spend_day", type: "TEXT", means: "day", about: "Day, as the platform counts it" }, { name: "campaign", type: "TEXT", means: "campaign", about: "Campaign name" }, { name: "spend", type: "INTEGER", about: "Dollars" }],
      rules: [{ pattern: /spend_day\s+BETWEEN/i, why: "filter on spend_day." }],
    },
    {
      name: "partner_report", label: `${PARTNER}'s report`, grain: "One total per day", from: `${PARTNER}, the company that runs the free level`,
      columns: [{ name: "day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "sessions", type: "INTEGER", about: "Times somebody played" }, { name: "minutes", type: "INTEGER", about: "Minutes played" }, { name: "cost", type: "INTEGER", about: "What they charge, in dollars" }],
      rules: [],
      file: { name: "skyhoof-daily-report.pdf", format: "pdf", title: "Skyhoof daily report", heads: ["Day", "Sessions", "Minutes", "Cost"], sums: ["sessions", "minutes", "cost"], arrives: `${PARTNER} emails it every morning.` },
    },
    {
      name: "page_visits", label: "Website visits", grain: "One total per page and day", from: "Our web analytics tool",
      columns: [{ name: "day", type: "TEXT", means: "day", about: "Day, as the tool counts it" }, { name: "page", type: "TEXT", means: "page", about: "Which page" }, { name: "visits", type: "INTEGER", about: "Visits, not people" }],
      rules: [],
      file: { name: "website-visits.csv", format: "csv", title: "Website visits export", heads: ["Date", "Page", "Visits"], sums: ["visits"], arrives: "Somebody exports it from the analytics tool." },
    },
  ],
  pairs: [
    { a: "level_links", b: "level_events", say: "Both know the visitor, so we can see which link brought a player." },
    { a: "partner_report", b: "level_events", say: `Both know the day. ${PARTNER} counts sessions. We count people.` },
    { a: "page_visits", b: "level_events", say: "Both know the day. A visit isn't a person." },
    { a: "level_emails", b: "level_links", say: "Both know the day. Subscribers and visitors have different ids." },
    { a: "level_spend", b: "level_links", say: "Both know the day, so spend sits beside clicks." },
  ],
  cannot: [
    { ask: "Do people buy because they played?", table: "level_events", needs: ["store"], say: "We see them leave for a store. We never see what they do there, or what they'd have done without the level." },
    { ask: `Which players had the long sessions ${PARTNER} reports?`, table: "partner_report", needs: ["visitor"], say: `${PARTNER} sends totals per day. No player comes with them.` },
  ],
  queries: [
    {
      id: "starts_by_day", purpose: "People who start the level, on their first day", columns: ["day", "people"], daily: "day",
      sql: `WITH firsts AS (
  SELECT e.visitor_id, MIN(e.event_day) AS first_day
  FROM level_events e
  WHERE e.event_name = 'start' AND e.is_staff = 0
  GROUP BY e.visitor_id
)
SELECT f.first_day AS day, COUNT(*) AS people
FROM firsts f
WHERE f.first_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY f.first_day`,
    },
    {
      id: "level_by_channel", purpose: "Who starts, finishes and goes to a store, by where they came from", columns: ["day", "channel", "started", "finished", "went"], daily: "day",
      sql: `WITH firsts AS (
  SELECT e.visitor_id, MIN(e.event_day) AS first_day
  FROM level_events e
  WHERE e.event_name = 'start' AND e.is_staff = 0
  GROUP BY e.visitor_id
), links AS (
  SELECT l.visitor_id, l.channel,
    ROW_NUMBER() OVER (PARTITION BY l.visitor_id ORDER BY l.click_day, l.click_id) AS turn
  FROM level_links l
  WHERE l.is_crawler = 0
)
SELECT f.first_day AS day, COALESCE(k.channel, 'No tracked link') AS channel,
  COUNT(DISTINCT f.visitor_id) AS started,
  COUNT(DISTINCT CASE WHEN n.event_name = 'finish' THEN n.visitor_id END) AS finished,
  COUNT(DISTINCT CASE WHEN n.event_name = 'store_click' THEN n.visitor_id END) AS went
FROM firsts f
LEFT JOIN links k ON k.visitor_id = f.visitor_id AND k.turn = 1
LEFT JOIN level_events n ON n.visitor_id = f.visitor_id AND n.is_staff = 0
  AND n.event_day BETWEEN f.first_day AND '{{end}}'
WHERE f.first_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY f.first_day, COALESCE(k.channel, 'No tracked link')`,
    },
    {
      id: "level_link_clicks", purpose: "Clicks on tracked links, crawlers out", columns: ["day", "channel", "clicks"], daily: "day",
      sql: `SELECT l.click_day AS day, l.channel AS channel, COUNT(*) AS clicks
FROM level_links l
WHERE l.is_crawler = 0
  AND l.click_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY l.click_day, l.channel`,
    },
    {
      id: "level_emails_sent", purpose: "Emails sent", columns: ["day", "sent"],
      sql: `SELECT m.sent_day AS day, COUNT(*) AS sent
FROM level_emails m
WHERE m.sent_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY m.sent_day`,
    },
    {
      id: "level_spend_by_day", purpose: "Ad spend, for our eyes only", columns: ["day", "spend"], daily: "day",
      sql: `SELECT a.spend_day AS day, SUM(a.spend) AS spend
FROM level_spend a
WHERE a.spend_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY a.spend_day`,
    },
  ],
  followUps: [],
  trials: {
    late: "level_spend", file: "partner_report",
    bad: { ask: "Ask for players' names", hint: "Add a query for something the tracking never collects.", query: { id: "names", purpose: "Players by name", columns: ["name", "starts"], sql: `SELECT e.player_name AS name, COUNT(*) AS starts
FROM level_events e
WHERE e.is_staff = 0
GROUP BY e.player_name` } },
  },
};

/** Weeks closer than this are called the same. A judgment, not a statistical line. */
const LEVEL = 0.1;
const STEPS = [["started", "Start the level"], ["finished", "Finish it"], ["went", "Go to a store"]] as const;

/** Both versions count through here, so a window means the same thing in each. */
function counter(results: Results, ledger: Ledger) {
  const m = measures(ledger);
  const need = (id: string) => { const r = results[id]; if (!r?.length) throw new Error(`${id} came back empty`); return r; };
  const level = need("level_by_channel"), links = need("level_link_clicks"), partner = need("partner_report"), page = need("page_visits").filter((r) => r.page === "Free level"), spend = need("level_spend_by_day"), sent = results["level_emails_sent"] ?? [];
  const pick = (rows: Record<string, string>[], when: string[], channel?: string) => rows.filter((r) => when.includes(r.day!) && (!channel || r.channel === channel));
  return {
    channels: by(level, "channel"),
    people(id: string, label: string, when: string[], channel?: string) {
      const rows = pick(level, when, channel), one = (key: (typeof STEPS)[number][0], name: string) => m.count(`${id}.${key}`, `${label}: ${name.toLowerCase()}`, sum(rows, key), "Different people, each counted once, on the day they first started", "level_by_channel");
      const [started, finished, went] = STEPS.map(([k, n]) => one(k, n)) as [ReturnType<typeof one>, ReturnType<typeof one>, ReturnType<typeof one>];
      const few = started.value < SMALL_GROUP;
      return { label, started, finished, went, few, rate: few ? null : m.per100(`${id}.rate`, `${label}: people who go to a store, per 100 who start`, went, started) };
    },
    clicks: (id: string, label: string, when: string[], channel: string) => m.count(`${id}.clicks`, `${label}: link clicks`, sum(pick(links, when, channel), "clicks"), "Clicks on tracked links, crawlers taken out", "level_link_clicks"),
    visits: (id: string, label: string, when: string[]) => m.count(`${id}.visits`, `${label}: visits to the page`, sum(pick(page, when), "visits"), "Visits to the free level's page, as the analytics tool counts them", "page_visits"),
    partner(id: string, label: string, when: string[]) {
      const rows = pick(partner, when), sessions = m.count(`${id}.sessions`, `${label}: sessions`, sum(rows, "sessions"), `Sessions ${PARTNER} reports, added up`, "partner_report");
      const minutes = m.count(`${id}.minutes`, `${label}: minutes played`, sum(rows, "minutes"), `Minutes ${PARTNER} reports, added up`, "partner_report");
      return { sessions, average: m.average(`${id}.average`, `${label}: minutes per session`, minutes, sessions), cost: m.money(`${id}.cost`, `${label}: ${PARTNER}'s cost`, sum(rows, "cost"), `What ${PARTNER} charges, added up`, "partner_report") };
    },
    spend: (id: string, label: string, when: string[]) => m.money(`${id}.spend`, `${label}: ad spend`, sum(pick(spend, when), "spend"), "What the ad platforms report, added up", "level_spend_by_day"),
    emails: (id: string, label: string, when: string[]) => m.count(`${id}.emails`, `${label}: emails sent`, sum(pick(sent, when), "sent"), "Every email sent, added up", "level_emails_sent"),
    costPer: m.costPer,
  };
}

export function pilotReport(results: Results): { ledger: Ledger; checks: Check[]; report: Report } {
  const ledger = new Ledger(), checks: Check[] = [], c = counter(results, ledger);
  const all = weeks(WINDOW, WINDOW.start, WINDOW.end).map((when, i) => {
    const id = `week${i + 1}`, label = span(when[0]!, when.at(-1)!);
    return { id, when, ...c.people(id, label, when), visits: c.visits(id, label, when), ...c.partner(id, label, when), spend: c.spend(id, label, when) };
  }).map((w) => {
    const total = ledger.add({ id: `${w.id}.total`, label: `${w.label}: our ad spend and ${PARTNER}'s cost`, value: w.spend.value + w.cost.value, text: `$${whole(w.spend.value + w.cost.value)}`, formula: `Our ad spend + ${PARTNER}'s cost`, working: `${w.spend.text} + ${w.cost.text}`, from: [...w.spend.from, ...w.cost.from] });
    return { ...w, each: c.costPer(`${w.id}.each`, `${w.label}: our ad spend and ${PARTNER}'s cost, per person who went to a store`, total, w.went) };
  });
  const last = all.at(-1)!, before = all.at(-2)!;
  const whole3 = c.people("all", "All three weeks", DAYS);
  c.spend("all", "All three weeks", DAYS);
  const daily = DAYS.map((d) => ({ day: d, entry: ledger.add({ id: `day.${d}`, label: `${short(d)}: people who start`, value: Number(results["starts_by_day"]!.find((r) => r.day === d)?.people ?? 0), text: whole(Number(results["starts_by_day"]!.find((r) => r.day === d)?.people ?? 0)), formula: "Different people, on the day they first started", from: ["starts_by_day"] }).id }));

  const total = sum(results["starts_by_day"]!, "people"), tied = total === whole3.started.value;
  checks.push({ id: "tie", label: tied ? "Two ways of counting agree" : "Two ways of counting disagree", status: tied ? "pass" : "fail", detail: `People who started, added up by day: ${whole(total)}. By where they came from: ${whole3.started.text}.` });
  const sessions = all.reduce((s, w) => s + w.sessions.value, 0), order = sessions >= total;
  checks.push({ id: "order", label: order ? `${PARTNER}'s count and ours can both be right` : `${PARTNER} counts fewer sessions than we count people`, status: order ? "pass" : "warn", detail: `${whole(sessions)} sessions, ${whole(total)} people. ${order ? "One person can play more than once." : "Everyone who starts should have at least one session."}` });

  const channels = c.channels.map((name) => c.people(`from.${slug(name)}`, name, DAYS, name)).sort((a, b) => b.started.value - a.started.value);
  const few = channels.filter((x) => x.few), read = channels.filter((x) => x.rate), most = channels[0]!, ranked = [...read].sort((a, b) => b.rate!.value - a.rate!.value), best = ranked[0]!;
  const tops = leaders(ranked, (a, b) => shareAhead({ part: a.went.value, all: a.started.value }, { part: b.went.value, all: b.started.value })), tie = tops.length > 1;
  checks.push({ id: "small", label: few.length ? `Too few people from ${few.map((x) => x.label).join(" and ")}` : "Every group is big enough to compare", status: few.length ? "warn" : "pass", detail: few.length ? `Fewer than ${SMALL_GROUP} started, so the report leaves out the rate.` : `At least ${SMALL_GROUP} people in each.` });

  const change = last.started.value / before.started.value - 1, move = Math.abs(change) < LEVEL ? "level" : change > 0 ? "up" : "down";
  const weekTitle = move === "level" ? "Last week was about the same as the week before" : `${move === "up" ? "More" : "Fewer"} people started last week`;
  const funnel = (w: typeof last) => [{ label: "Visit the page", entry: w.visits.id }, ...STEPS.map(([k, label]) => ({ label, entry: w[k].id }))];
  const report: Report = {
    headline: `Last week, ${last.rate!.text} out of 100 people who started the free level went on to a store.`,
    might: "They may have been on their way there already. To know, we'd need a group who never saw the level.",
    panels: [{ title: `Last seven days, ${last.label}`, bars: funnel(last) }],
    panelNote: "Visits come from the analytics tool and people from our tracking, so the first step is a hint, not a rate.",
    trend: { title: "People who start the level, by day", points: daily },
    inside: {
      title: weekTitle, columns: ["Week", "People who start", "Go to a store", "Sessions", "Minutes per session", "Cost", "Our ad spend", `Ads and ${PARTNER}, per store visitor`],
      rows: all.map((w) => ({ label: w.label, entries: [w.started.id, w.went.id, w.sessions.id, w.average.id, w.cost.id, w.spend.id, w.each.id] })), note: "",
    },
    grids: [
      { title: weekTitle, columns: ["Week", "People who start", "Go to a store", "Sessions", "Minutes per session", "Cost"], rows: all.map((w) => ({ label: w.label, entries: [w.started.id, w.went.id, w.sessions.id, w.average.id, w.cost.id] })), note: `Sessions, minutes and cost are ${PARTNER}'s own. One person can play more than once.` },
      { title: tie ? `The biggest group comes from ${most.label}. ${tops.map((x) => x.label).join(" and ").replace(/ and (?=.* and )/g, ", ")} are too close to call per person.` : most === best ? `The biggest group comes from ${most.label}, and they go to a store most often` : `The biggest group comes from ${most.label}. ${best.label} does better per person.`, columns: ["Came from", "People who start", "Finish it", "Go to a store, per 100"], rows: channels.map((x) => ({ label: x.label, few: x.few, entries: [x.started.id, x.finished.id, x.rate?.id ?? ""] })), note: "A gap, not a cause. Different links reach different people." },
    ],
    notCovered: ["What anyone did after they reached a store.", `Which players are behind ${PARTNER}'s sessions. The two counts share a day, not a person.`],
    leads: [
      { id: "funnel", label: "How far people get", what: `Last week ${last.started.text} people started the free level. ${last.finished.text} finished it and ${last.went.text} went on to a store.`, next: "Find the spot where most people stop playing." },
      { id: "play", label: "How long people play", what: `Last week you reported ${last.sessions.text} sessions of about ${last.average.text} minutes each, for ${last.cost.text}. We counted ${last.started.text} new players.`, next: "Agree on what would make us want to run this for longer." },
    ],
  };
  return { ledger, checks, report };
}

/** The inside version. Same counts, any dates, any channel, with ad spend and emails. */
function make(results: Results, { from, to, only, by: cut }: Choice): DrillPage {
  const ledger = new Ledger(), c = counter(results, ledger), when = days({ start: from, end: to }), one = only === "All" ? undefined : only;
  const now = c.people("now", "Chosen dates", when, one), visits = c.visits("now", "Chosen dates", when), skyhoof = c.partner("now", "Chosen dates", when), spend = c.spend("now", "Chosen dates", when), emails = c.emails("now", "Chosen dates", when);
  const each = now.went.value >= SMALL_GROUP ? c.costPer("now.each", `Chosen dates: ${PARTNER}'s cost per person who went to a store`, skyhoof.cost, now.went) : null;
  const split = "Can't be split by channel", paid = !one || one === "Social ads";
  const parts = (cut === "Day" ? when.map((d) => [d]) : weeks(WINDOW, from, to)).map((w, i) => {
    const label = span(w[0]!, w.at(-1)!), id = `part${i}`, p = c.people(id, label, w, one), s = one ? null : c.partner(id, label, w);
    return { ...p, entries: [one ? "" : c.visits(id, label, w).id, p.started.id, p.finished.id, p.went.id, p.rate?.id ?? "", s?.sessions.id ?? "", s?.cost.id ?? ""] };
  });
  const channels = c.channels.map((name) => {
    const id = `from.${slug(name)}`, p = c.people(id, name, when, name), tracked = name !== "No tracked link";
    return { ...p, entries: [tracked ? c.clicks(id, name, when, name).id : "", p.started.id, p.went.id, p.rate?.id ?? "", name === "Social ads" ? spend.id : "", name === "Email" ? emails.id : ""] };
  }).sort((a, b) => b.started.value - a.started.value);
  const faint = `Rows with fewer than ${SMALL_GROUP} people show no rate.`;
  return {
    ledger,
    headline: `${now.started.text} ${now.started.value === 1 ? "person" : "people"} started${one ? `, from ${one === "No tracked link" ? "no tracked link" : one}` : ""}. ${now.went.text} went on to a store.`,
    might: `${span(from, to)}. The same counts as ${PARTNER}'s copy, for any dates you pick.`,
    cards: [
      { label: "Visits to the page", kind: "As reported", entry: one ? undefined : visits.id, note: one ? split : "Analytics tool. Visits, not people" },
      { label: "Started the level", kind: "Counted", entry: now.started.id, note: "Each person once" },
      { label: "Finished it", kind: "Counted", entry: now.finished.id, note: "Of the people who started" },
      { label: "Went to a store", kind: "Counted", entry: now.went.id, note: "After they started" },
      { label: `${PARTNER} sessions`, kind: "As reported", entry: one ? undefined : skyhoof.sessions.id, note: one ? split : "One person can play twice" },
      { label: "Minutes per session", kind: "As reported", entry: one ? undefined : skyhoof.average.id, note: one ? split : `${PARTNER}'s minutes and sessions` },
      { label: `${PARTNER} cost per store visitor`, kind: "A hint", entry: one ? undefined : each?.id, note: one ? split : each ? "The cost covers every session" : "Too few people to say" },
      { label: "Ad spend", kind: "As reported", entry: paid ? spend.id : undefined, note: paid ? `Never in ${PARTNER}'s copy` : "We only have spend for social ads" },
    ],
    grids: [
      { title: `${cut} by ${cut.toLowerCase()}`, columns: [cut, "Visits", "Start", "Finish", "Go to a store", "Per 100 who start", "Sessions", `${PARTNER} cost`], rows: parts.map((p) => ({ label: p.label, few: p.few, entries: p.entries })), note: `${parts.some((p) => p.few) ? `${faint} ` : ""}${one ? `Visits, sessions and cost ${split.toLowerCase()}, so they're blank.` : "People count on the day they first start."}` },
      { title: "Every channel, same dates", columns: ["Came from", "Link clicks", "Start", "Go to a store", "Per 100 who start", "Ad spend", "Emails sent"], rows: channels.map((x) => ({ label: x.label, few: x.few, entries: x.entries })), note: `${channels.some((x) => x.few) ? `${faint} ` : ""}A blank means it doesn't apply or isn't tracked. It doesn't mean zero.` },
    ],
  };
}
const drill: Drill = {
  filter: "Channel", only: ["All", "Social ads", "Creator videos", "Email", "Fan forum", "No tracked link"], by: ["Day", "Week"],
  start: { from: shift(WINDOW.end, -6), to: WINDOW.end, only: "All", by: "Day" },
  note: "This part has our ad spend in it, so it stays here.", make,
};

export const pilot: Kit = {
  launch, data: pilotData, report: pilotReport,
  outputs: [
    { id: "partner", label: `What ${PARTNER} sees`, who: "Our ad spend isn't on it." },
    { id: "inside", label: "What we see", who: "Yellow stays inside.", drill },
  ],
  words: {
    name: "The partner pilot", question: "What can we send the partner?",
    problem: `${PARTNER} runs a free level of our game and wants a report. Which file would you send back?`,
    connect: "Clicks, visits and sessions share a day, not a player.", emailSubject: "Free level update", emailUnknown: "what people did once they reached a store.",
  },
};
