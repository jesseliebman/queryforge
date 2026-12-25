import { type Entry, Ledger, percent, whole } from "../core/ledger";
import { SMALL_GROUP } from "../core/intake";
import type { Check, Launch, Report, Results } from "../core/types";
import { DAYS } from "./game-data";

const latest = "WHERE has to keep the latest version only, or corrected rows count twice.";
export const game: Launch = {
  id: "game",
  window: { start: DAYS[0]!, end: DAYS.at(-1)! },
  tables: [
    {
      name: "site_events", label: "Website activity", grain: "One row per visit or store click", from: "The game's own website",
      columns: [
        { name: "event_id", type: "TEXT", about: "One event" }, { name: "visitor_id", type: "TEXT", means: "visitor", about: "An anonymous visitor" },
        { name: "event_day", type: "TEXT", means: "day", about: "Day, UTC" }, { name: "event_name", type: "TEXT", about: "page_view or store_click" },
        { name: "store", type: "TEXT", means: "store", about: "The store they clicked to" }, { name: "device", type: "TEXT", means: "device", about: "Phone, computer or tablet" },
      ],
      rules: [{ pattern: /event_day\s+BETWEEN/i, why: "filter on event_day." }],
    },
    {
      name: "conversions", label: "Credited actions", grain: "One row per version of an action", from: "The click tracking tool",
      columns: [
        { name: "conversion_id", type: "TEXT", about: "One action" }, { name: "version", type: "INTEGER", about: "Goes up when the action is corrected" },
        { name: "visitor_id", type: "TEXT", means: "visitor", about: "The same visitor id as the website" }, { name: "click_id", type: "TEXT", means: "click", about: "The link that gets the credit" },
        { name: "credit", type: "TEXT", about: "credited or assist" }, { name: "recorded_day", type: "TEXT", means: "day", about: "Day, UTC" },
      ],
      rules: [{ pattern: /credit\s*=\s*'credited'/i, why: "keep credited rows only, or one action counts once per link." }, { pattern: /PARTITION BY c\.conversion_id ORDER BY c\.version DESC/i, why: latest }],
    },
    {
      name: "link_clicks", label: "Ad and link clicks", grain: "One row per click on a tracked link", from: "The click tracking tool",
      columns: [
        { name: "click_id", type: "TEXT", means: "click", about: "One click" }, { name: "click_day", type: "TEXT", means: "day", about: "Day, UTC" },
        { name: "channel", type: "TEXT", means: "channel", about: "Where the link was" }, { name: "campaign", type: "TEXT", means: "campaign", about: "Campaign name" },
        { name: "is_crawler", type: "INTEGER", about: "1 when a bot followed the link" },
      ],
      rules: [{ pattern: /is_crawler\s*=\s*0/i, why: "take the crawlers out." }],
    },
    {
      name: "store_preorders", label: "Pre-orders", grain: "One total per store, country and day", from: "The stores' sales reports",
      columns: [
        { name: "sale_day", type: "TEXT", means: "day", about: "Day, as the store counts it" }, { name: "store", type: "TEXT", means: "store", about: "The store" },
        { name: "country", type: "TEXT", means: "country", about: "Country" }, { name: "units", type: "INTEGER", about: "Pre-orders" }, { name: "cancelled", type: "INTEGER", about: "Cancellations, as a negative number" },
      ],
      rules: [{ pattern: /sale_day\s+BETWEEN/i, why: "filter on sale_day." }],
    },
    {
      name: "email_sends", label: "Email", grain: "One row per person per email", from: "The email system",
      columns: [
        { name: "subscriber_id", type: "TEXT", means: "subscriber", about: "An email subscriber, not a website visitor" }, { name: "sent_day", type: "TEXT", means: "day", about: "Day, UTC" },
        { name: "campaign", type: "TEXT", means: "campaign", about: "Campaign name" }, { name: "clicked", type: "INTEGER", about: "1 when a link was opened, by a person or a scanner" },
      ],
      rules: [{ pattern: /sent_day\s+BETWEEN/i, why: "filter on sent_day." }],
    },
  ],
  pairs: [
    { a: "site_events", b: "conversions", say: "Both know the visitor, so a store click keeps its credit." },
    { a: "conversions", b: "link_clicks", say: "Both know the link, so the credit leads back to the ad." },
    { a: "site_events", b: "store_preorders", say: "Both know the store and the day. Neither knows who bought." },
    { a: "email_sends", b: "link_clicks", say: "Both know the campaign and the day. Subscribers and visitors have different ids." },
  ],
  cannot: [
    { ask: "Which ad sold the most pre-orders?", table: "store_preorders", needs: ["click", "campaign", "channel"], say: "The stores send a total per day. No ad, link or campaign comes with it." },
    { ask: "Did the people who clicked go on to buy?", table: "store_preorders", needs: ["visitor"], say: "Once someone leaves for the store, we can't see them any more." },
  ],
  queries: [
    {
      id: "clicks_by_store", purpose: "Store clicks per day and store", columns: ["day", "store", "clicks"], daily: "day",
      sql: `SELECT e.event_day AS day, e.store AS store, COUNT(*) AS clicks
FROM site_events e
WHERE e.event_name = 'store_click'
  AND e.event_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY e.event_day, e.store`,
    },
    {
      id: "people_by_source", purpose: "People who clicked to a store, by where they came from", columns: ["source", "people", "clicks"],
      sql: `WITH ranked AS (
  SELECT c.visitor_id, c.click_id,
    ROW_NUMBER() OVER (PARTITION BY c.conversion_id ORDER BY c.version DESC) AS newest
  FROM conversions c
  WHERE c.credit = 'credited'
), credited AS (
  SELECT r.visitor_id, MIN(r.click_id) AS click_id
  FROM ranked r
  WHERE r.newest = 1
  GROUP BY r.visitor_id
)
SELECT COALESCE(l.channel, 'No tracked source') AS source,
  COUNT(DISTINCT e.visitor_id) AS people, COUNT(*) AS clicks
FROM site_events e
LEFT JOIN credited k ON k.visitor_id = e.visitor_id
LEFT JOIN link_clicks l ON l.click_id = k.click_id AND l.is_crawler = 0
WHERE e.event_name = 'store_click'
  AND e.event_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY COALESCE(l.channel, 'No tracked source')`,
    },
    {
      id: "link_clicks_by_channel", purpose: "Clicks on tracked links, crawlers out", columns: ["channel", "clicks"],
      sql: `SELECT l.channel AS channel, COUNT(*) AS clicks
FROM link_clicks l
WHERE l.is_crawler = 0
  AND l.click_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY l.channel`,
    },
    {
      id: "preorders_by_store", purpose: "Pre-orders per day and store", columns: ["day", "store", "units", "cancelled"], daily: "day",
      sql: `SELECT p.sale_day AS day, p.store AS store,
  SUM(p.units) AS units, SUM(p.cancelled) AS cancelled
FROM store_preorders p
WHERE p.sale_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY p.sale_day, p.store`,
    },
    {
      id: "email_by_campaign", purpose: "Emails sent and clicked", columns: ["campaign", "sent", "clicked"],
      sql: `SELECT m.campaign AS campaign, COUNT(*) AS sent, SUM(m.clicked) AS clicked
FROM email_sends m
WHERE m.sent_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY m.campaign`,
    },
  ],
  followUps: [{
    id: "device", ask: "Is something going on with device?",
    definition: "Out of every 100 people who visit the site on a device, how many click through to a store.",
    query: {
      id: "people_by_device", purpose: "Visitors and store clickers, by device", columns: ["device", "visitors", "people"],
      sql: `SELECT e.device AS device, COUNT(DISTINCT e.visitor_id) AS visitors,
  COUNT(DISTINCT CASE WHEN e.event_name = 'store_click' THEN e.visitor_id END) AS people
FROM site_events e
WHERE e.event_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY e.device`,
    },
  }],
  trials: {
    late: "store_preorders",
    bad: { ask: "Ask who bought", query: { id: "buyers", purpose: "Pre-orders by buyer", columns: ["buyer", "units"], sql: `SELECT p.buyer_id AS buyer, SUM(p.units) AS units
FROM store_preorders p
WHERE p.sale_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY p.buyer_id` } },
  },
};

const sum = (rows: Record<string, string>[], col: string) => rows.reduce((s, r) => s + Number(r[col]), 0);
const slug = (s: string) => s.toLowerCase().replace(/\W+/g, "_");

/** The math, and the words that depend on it. Sources only meet here, on the keys and windows the connection step allows. */
export function gameReport(results: Results): { ledger: Ledger; checks: Check[]; report: Report } {
  const ledger = new Ledger(), checks: Check[] = [];
  const need = (id: string) => { const r = results[id]; if (!r?.length) throw new Error(`${id} came back empty`); return r; };
  const count = (id: string, label: string, value: number, formula: string, from: string): Entry => ledger.add({ id, label, value, text: whole(value), formula, from: [from] });
  const share = (id: string, label: string, part: Entry, all: Entry): Entry =>
    ledger.add({ id, label, value: part.value / all.value, text: percent(part.value / all.value), formula: `${part.label} ÷ ${all.label.toLowerCase()}`, working: `${part.text} ÷ ${all.text}`, from: [...new Set([...part.from, ...all.from])] });
  const per100 = (id: string, label: string, part: Entry, all: Entry): Entry =>
    ledger.add({ id, label, value: (part.value / all.value) * 100, text: whole((part.value / all.value) * 100), formula: `${part.label} ÷ ${all.label.toLowerCase()} × 100`, working: `${part.text} ÷ ${all.text} × 100`, from: [...new Set([...part.from, ...all.from])] });
  const by = (rows: Record<string, string>[], col: string) => [...new Set(rows.map((r) => r[col]!))];

  const clicks = need("clicks_by_store"), orders = need("preorders_by_store"), sources = need("people_by_source"), links = need("link_clicks_by_channel"), email = need("email_by_campaign");
  const allClicks = count("clicks", "All store clicks", sum(clicks, "clicks"), "Every store click, added up", "clicks_by_store");
  const net = (rows: Record<string, string>[]) => sum(rows, "units") + sum(rows, "cancelled");
  const allOrders = count("orders", "All pre-orders", net(orders), "Pre-orders minus cancellations, added up", "preorders_by_store");
  const stores = by(clicks, "store").map((name) => {
    const c = count(`clicks.${slug(name)}`, `${name} clicks`, sum(clicks.filter((r) => r.store === name), "clicks"), "Store clicks, added up over the days", "clicks_by_store");
    const o = count(`orders.${slug(name)}`, `${name} pre-orders`, net(orders.filter((r) => r.store === name)), "Pre-orders minus cancellations, added up over the days", "preorders_by_store");
    return { name, clicks: share(`clicks.${slug(name)}.share`, `${name}'s share of store clicks`, c, allClicks), orders: share(`orders.${slug(name)}.share`, `${name}'s share of pre-orders`, o, allOrders) };
  });
  const top = (key: "clicks" | "orders") => [...stores].sort((a, b) => b[key].value - a[key].value);
  const mostClicks = top("clicks")[0]!, mostOrders = top("orders")[0]!;

  const tied = sum(sources, "clicks") === allClicks.value;
  checks.push({ id: "tie", label: tied ? "Two ways of counting agree" : "Two ways of counting disagree", status: tied ? "pass" : "fail", detail: `Store clicks added up by day: ${allClicks.text}. By source: ${whole(sum(sources, "clicks"))}.` });

  const people = sources.map((r) => {
    const name = r.source!, p = count(`people.${slug(name)}`, `People from ${name}`, Number(r.people), "Different people who clicked to a store", "people_by_source");
    const l = links.find((x) => x.channel === name);
    return { name, people: p, rate: l ? per100(`rate.${slug(name)}`, `People from ${name} who go to a store, per 100 link clicks`, p, count(`links.${slug(name)}`, `${name} link clicks`, Number(l.clicks), "Clicks on tracked links, crawlers taken out", "link_clicks_by_channel")) : null };
  }).sort((a, b) => b.people.value - a.people.value);
  const tracked = people.filter((p) => p.rate);
  const most = tracked[0]!, best = [...tracked].sort((a, b) => b.rate!.value - a.rate!.value)[0]!;
  const small = people.filter((p) => p.people.value < SMALL_GROUP);
  checks.push({ id: "small", label: small.length ? "Some groups are too small to compare" : "Every group is big enough to compare", status: small.length ? "warn" : "pass", detail: small.length ? `Fewer than ${SMALL_GROUP} people: ${small.map((s) => s.name).join(", ")}.` : `Each source has at least ${SMALL_GROUP} people.` });

  const sent = count("email.sent", "Emails sent", sum(email, "sent"), "Every email sent, added up", "email_by_campaign");
  const opened = count("email.clicked", "Email clicks in the email system", sum(email, "clicked"), "Clicks the email system counted, scanners included", "email_by_campaign");
  const mail = links.some((l) => l.channel === "Email") ? ledger.get("links.email") : null;

  const split = mostClicks.name !== mostOrders.name;
  const report: Report = {
    headline: split ? `${mostClicks.name} gets the most clicks. ${mostOrders.name} gets the most pre-orders.` : `${mostClicks.name} gets the most clicks and the most pre-orders.`,
    might: split ? `People may already know ${mostOrders.name} and go straight there. This data can't show that.` : `Our site and the stores point the same way. That doesn't show our clicks caused the sales.`,
    panels: [
      { title: "Share of store clicks", bars: top("clicks").map((s) => ({ label: s.name, entry: s.clicks.id })) },
      { title: "Share of pre-orders", bars: top("orders").map((s) => ({ label: s.name, entry: s.orders.id })) },
    ],
    panelNote: "Same stores, same four weeks. They line up by store, not by person.",
    grids: [
      {
        title: best === most ? `Most people who go to a store come from ${most.name}` : `Most come from ${most.name}. ${best.name} does better per click.`,
        columns: ["Came from", "People who went to a store", "Per 100 link clicks"],
        rows: people.map((p) => ({ label: p.name, entries: [p.people.id, ...(p.rate ? [p.rate.id] : [])] })),
        note: "A blank means not tracked. It doesn't mean zero.",
      },
      {
        title: "The email system counts more clicks than the website does",
        columns: ["Email", "Count"],
        rows: [{ label: "Sent", entries: [sent.id] }, { label: "Clicks, says the email system", entries: [opened.id] }, ...(mail ? [{ label: "Clicks, says link tracking", entries: [mail.id] }] : [])],
        note: "Some of the email system's clicks are security scanners. Compare the two, never add them.",
      },
    ],
    notCovered: ["Which ad or email led to a pre-order.", "People who went straight to a store without visiting the site."],
    leads: [
      {
        id: "stores", label: split ? "The stores don't match" : "One store leads on both",
        what: split
          ? `${mostClicks.name} gets ${mostClicks.clicks.text} of the clicks from our site but ${mostClicks.orders.text} of the pre-orders. ${mostOrders.name} gets ${mostOrders.clicks.text} of the clicks and ${mostOrders.orders.text} of the pre-orders.`
          : `${mostClicks.name} gets ${mostClicks.clicks.text} of the clicks from our site and ${mostClicks.orders.text} of the pre-orders.`,
        next: `Ask ${mostOrders.name} if they can share where their pre-order visitors come from.`,
      },
      {
        id: "sources", label: `${best.name} does best per click`,
        what: `For every 100 link clicks from ${best.name}, ${best.rate!.text} people go on to a store.${best === most ? "" : ` From ${most.name} it's ${most.rate!.text}, though more people come from there overall.`}`,
        next: `Look at what people from ${best.name} see before they click through.`,
      },
    ],
  };
  if (split && email.length && mail && opened.value <= mail.value) report.grids[1]!.title = "The email system and the website count email clicks differently";

  const devices = results["people_by_device"];
  if (devices?.length) {
    const rows = devices.map((r) => {
      const name = r.device!;
      const v = count(`visitors.${slug(name)}`, `${name} visitors`, Number(r.visitors), "Different people who visited the site", "people_by_device");
      const p = count(`device.${slug(name)}`, `${name} visitors who went to a store`, Number(r.people), "Different people who clicked to a store", "people_by_device");
      return { name, visitors: v, rate: per100(`device.${slug(name)}.rate`, `Out of 100 ${name.toLowerCase()} visitors, how many go to a store`, p, v) };
    }).sort((a, b) => b.visitors.value - a.visitors.value);
    const big = rows[0]!, high = [...rows].sort((a, b) => b.rate.value - a.rate.value)[0]!;
    const differs = big !== high;
    report.grids.unshift({
      title: differs ? `Most people visit on a ${big.name.toLowerCase()}. More click through on a ${high.name.toLowerCase()}.` : `${big.name} visitors come most and click through most.`,
      columns: ["Device", "Visitors", "Go to a store, per 100"], rows: rows.map((r) => ({ label: r.name, entries: [r.visitors.id, r.rate.id] })),
      note: "This shows a gap, not a cause. Different people use different devices.",
    });
    if (differs) report.leads.unshift({
      id: "device", label: `The ${big.name.toLowerCase()} gap`,
      what: `Out of 100 people who visit on a ${big.name.toLowerCase()}, ${big.rate.text} go on to a store. On a ${high.name.toLowerCase()} it's ${high.rate.text}.`,
      next: `Try the page on a ${big.name.toLowerCase()} and see what gets in the way of the store buttons.`,
    });
  }
  return { ledger, checks, report };
}

/** A draft in a plain, made-up house voice: what matters, what we can't tell, what's next. Its numbers come from the ledger. */
export function gameEmail(report: Report, leadId: string): { subject: string; body: string } {
  const lead = report.leads.find((l) => l.id === leadId) ?? report.leads[0]!;
  return {
    subject: `Pre-order update: ${lead.label}`,
    body: `Hi all,\n\n${lead.what}\n\nWhat we can't tell: which of our clicks turned into pre-orders. The stores don't share that.\n\nNext: ${lead.next}\n\nHappy to go through the numbers.\n`,
  };
}
