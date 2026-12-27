import { countAhead, leaders, type Part, shareAhead } from "../core/chance";
import { SMALL_GROUP } from "../core/intake";
import { type Entry, Ledger, whole } from "../core/ledger";
import { by, measures, type Rec, slug, sum } from "../core/measure";
import { short } from "../core/dates";
import type { Check, Compare, Kit, Launch, Lead, Report, Results } from "../core/types";
import { TIMES, usualRange } from "../core/usual";
import { adsDrill } from "./game-ads";
import { DAYS, gameData } from "./game-data";

const latest = "WHERE has to keep the latest version only, or corrected rows count twice.";
const creditLast = "pick the newest version first and filter on credit second, or a correction that takes the credit away is ignored.";
const launch: Launch = {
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
        { name: "credit", type: "TEXT", about: "credited or assist. A newer version with no credited row takes the credit away" }, { name: "recorded_day", type: "TEXT", means: "day", about: "Day, UTC" },
      ],
      rules: [
        { pattern: /credit\s*=\s*'credited'/i, why: "keep credited rows only, or one action counts once per link." },
        { pattern: /PARTITION BY c\.conversion_id\s+ORDER BY c\.version DESC/i, why: latest },
        // Nothing may be filtered out before the newest version is picked.
        { pattern: /^(?![\s\S]*FROM\s+conversions\s+c\s+WHERE)[\s\S]*newest\s*=\s*1\s+AND\s+\w+\.credit\s*=\s*'credited'/i, why: creditLast },
        { pattern: /c\.version DESC,\s*CASE WHEN c\.credit = 'credited' THEN 0 ELSE 1 END/i, why: "put the credited row first when an assist shares its version, or the credit can go missing." },
      ],
    },
    {
      name: "link_clicks", label: "Ad and link clicks", grain: "One row per click on a tracked link", from: "The click tracking tool",
      columns: [
        { name: "click_id", type: "TEXT", means: "click", about: "One click" }, { name: "click_day", type: "TEXT", means: "day", about: "Day, UTC" },
        { name: "channel", type: "TEXT", means: "channel", about: "Where the link was" }, { name: "campaign", type: "TEXT", means: "campaign", about: "Campaign name, empty when nobody filled it in" }, { name: "ad", type: "TEXT", about: "Which ad" },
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
    {
      name: "ad_spend", label: "Ad spend", grain: "One total per ad and day", from: "The ad platforms, loaded daily", with: "ads",
      columns: [
        { name: "spend_day", type: "TEXT", means: "day", about: "Day, as the platform counts it" }, { name: "campaign", type: "TEXT", means: "campaign", about: "Campaign name" },
        { name: "ad", type: "TEXT", about: "Which ad" }, { name: "spend", type: "INTEGER", about: "Dollars" },
      ],
      rules: [{ pattern: /spend_day\s+BETWEEN/i, why: "filter on spend_day." }],
    },
    {
      name: "social_export", label: "Our own posts", grain: "One total per network and day", from: "A one-off export from the posting tool", with: "social",
      columns: [
        { name: "post_day", type: "TEXT", means: "day", about: "Day, as the tool counts it" }, { name: "network", type: "TEXT", means: "network", about: "Social network" },
        { name: "posts", type: "INTEGER", about: "Posts" }, { name: "views", type: "INTEGER", about: "Views, by each network's own rule" },
      ],
      rules: [],
      file: { name: "post-performance.csv", format: "csv", title: "Post performance export", heads: ["Date", "Network", "Posts", "Views"], sums: ["posts", "views"], arrives: "The social team exported it once, by hand." },
    },
  ],
  pairs: [
    { a: "site_events", b: "conversions", say: "Both know the visitor, so a store click keeps its credit." },
    { a: "conversions", b: "link_clicks", say: "Both know the link, so the credit leads back to the ad." },
    { a: "site_events", b: "store_preorders", say: "Both know the store and the day. Neither knows who bought." },
    { a: "email_sends", b: "link_clicks", say: "Both know the campaign and the day. Subscribers and visitors have different ids." },
    { a: "ad_spend", b: "link_clicks", say: "Both know the campaign and the day, so spend sits beside clicks." },
    { a: "social_export", b: "link_clicks", say: "Both know the day. The links don't say which network they were on." },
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
  SELECT c.visitor_id, c.click_id, c.credit,
    ROW_NUMBER() OVER (PARTITION BY c.conversion_id
      ORDER BY c.version DESC, CASE WHEN c.credit = 'credited' THEN 0 ELSE 1 END) AS newest
  FROM conversions c
), credited AS (
  SELECT r.visitor_id, MIN(r.click_id) AS click_id
  FROM ranked r
  WHERE r.newest = 1 AND r.credit = 'credited'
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
    id: "device", who: "You had a hunch", ask: "Is something going on with device?", button: "Add device",
    definition: "Out of every 100 people who visit the site on a device, how many click through to a store.",
    queries: [{
      id: "people_by_device", purpose: "Visitors and store clickers, by device", columns: ["device", "visitors", "people"],
      sql: `SELECT e.device AS device, COUNT(DISTINCT e.visitor_id) AS visitors,
  COUNT(DISTINCT CASE WHEN e.event_name = 'store_click' THEN e.visitor_id END) AS people
FROM site_events e
WHERE e.event_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY e.device`,
    }],
  }, {
    id: "social", who: "The social team asked", ask: "How did our own posts do?", button: "Add their export",
    definition: "Views as each network reports them, next to the clicks on our links and the people who went on to a store.",
    queries: [], files: ["social_export"],
  }, {
    id: "ads", who: "The ads team asked", ask: "Can we see it by campaign and ad?", button: "Make the ads team's version", opens: "ads",
    definition: "People count for the ad whose link gets the credit, on the day they clicked it. Spend is what the ad platforms report.",
    queries: [{
      id: "people_by_ad", purpose: "Clicks and store visitors, by campaign and ad", columns: ["day", "channel", "campaign", "ad", "clicks", "people"], daily: "day",
      sql: `WITH ranked AS (
  SELECT c.visitor_id, c.click_id, c.credit,
    ROW_NUMBER() OVER (PARTITION BY c.conversion_id
      ORDER BY c.version DESC, CASE WHEN c.credit = 'credited' THEN 0 ELSE 1 END) AS newest
  FROM conversions c
), credited AS (
  SELECT r.visitor_id, MIN(r.click_id) AS click_id
  FROM ranked r
  WHERE r.newest = 1 AND r.credit = 'credited'
  GROUP BY r.visitor_id
), went AS (
  SELECT DISTINCT e.visitor_id
  FROM site_events e
  WHERE e.event_name = 'store_click'
    AND e.event_day BETWEEN '{{start}}' AND '{{end}}'
)
SELECT l.click_day AS day, l.channel AS channel,
  COALESCE(l.campaign, 'No campaign on the link') AS campaign, COALESCE(l.ad, 'No ad on the link') AS ad,
  COUNT(DISTINCT l.click_id) AS clicks, COUNT(DISTINCT w.visitor_id) AS people
FROM link_clicks l
LEFT JOIN credited k ON k.click_id = l.click_id
LEFT JOIN went w ON w.visitor_id = k.visitor_id
WHERE l.is_crawler = 0
  AND l.channel IN ('Social ads', 'Search ads')
  AND l.click_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY l.click_day, l.channel, l.campaign, l.ad`,
    }, {
      id: "spend_by_ad", purpose: "What each ad cost per day", columns: ["day", "campaign", "ad", "spend"], daily: "day",
      sql: `SELECT a.spend_day AS day, a.campaign AS campaign, a.ad AS ad, SUM(a.spend) AS spend
FROM ad_spend a
WHERE a.spend_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY a.spend_day, a.campaign, a.ad`,
    }],
  }],
  trials: {
    late: "store_preorders",
    odd: { table: "store_preorders", store: "Burrowbuy", day: DAYS.at(-1)!, column: "units", total: 900 },
    bad: { ask: "Ask who bought", hint: "Add a query for something the stores never send.", query: { id: "buyers", purpose: "Pre-orders by buyer", columns: ["buyer", "units"], sql: `SELECT p.buyer_id AS buyer, SUM(p.units) AS units
FROM store_preorders p
WHERE p.sale_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY p.buyer_id` } },
  },
};

interface Source { name: string; people: Entry; links: Entry; rate: Entry }
const part = (some: Entry, all: Entry): Part => ({ part: some.value, all: all.value });
const names = (xs: { name: string }[]) => xs.map((x) => x.name).join(" and ").replace(/ and (?=.* and )/g, ", ");
/** The rate by source always carries this. */
const GAP = "Each source reaches different people, so this is a gap, not a cause.";
/** Which source is best, counted three ways. Each verdict is worked out from the numbers and says so when luck could explain the lead. */
function bySource(sources: Source[], untracked: { people: Entry }[]): { picture: Compare; lead: Lead } {
  const order = (key: "links" | "people" | "rate") => [...sources].sort((a, b) => b[key].value - a[key].value);
  const links = order("links"), people = order("people"), rate = order("rate");
  const better = (a: Source, b: Source) => shareAhead(part(a.people, a.links), part(b.people, b.links));
  const topLinks = leaders(links, (a, b) => countAhead(a.links.value, b.links.value)), topPeople = leaders(people, (a, b) => countAhead(a.people.value, b.people.value)), topRate = leaders(rate, better);
  const busy = links[0]!, last = rate.at(-1) === busy && sources.every((s) => s === busy || better(s, busy));
  const verdict = (top: Source[], clear: string) => (top.length > 1 ? `${names(top)} are too close to call.` : `${top[0]!.name} ${clear}`);
  const bars = (xs: Source[], key: "links" | "people" | "rate") => xs.map((s) => ({ label: s.name, entry: s[key].id }));
  const finding = last ? `${busy.name} brought the most clicks, but the fewest people per click` : topRate.length > 1 ? "No source clearly does best per click" : `${topRate[0]!.name} does best per click`;
  return {
    picture: {
      title: "Which source brings people to a store?", finding: `${finding}.`, follow: busy.name,
      ways: [
        { id: "links", label: "Clicks on our links", bars: bars(links, "links"), verdict: verdict(topLinks, "got the most."), then: "But a click on a link isn't a visit to a store." },
        { id: "people", label: "People who went to a store", bars: bars(people, "people"), verdict: verdict(topPeople, "brought the most."), then: topPeople.length > 1 ? "Luck could explain the gap, so this can't pick one." : "But it may only bring more because more people clicked." },
        { id: "rate", label: "Out of 100 clicks", bars: bars(rate, "rate"), verdict: `${verdict(topRate, "did best.")}${last ? ` ${busy.name} came last.` : ""}`, then: `Look closer at ${last ? busy.name : names(topRate)} first. This leaves out cost, which we only have for the ads. ${GAP}` },
      ],
      note: `The thin line is how far luck alone could move a number, 19 times out of 20.${untracked.length ? ` Another ${untracked.map((u) => u.people.text).join(" and ")} people went to a store with no tracked source.` : ""}`,
    },
    lead: {
      id: "sources", label: finding,
      what: last
        ? `${busy.name} brought the most link clicks, but only ${busy.rate.text} in 100 of them ended with a person at a store. ${topRate.map((s) => `From ${s.name} it's ${s.rate.text}.`).join(" ")}${topRate.length > 1 ? " Those are too close to call between them." : ""}`
        : `For every 100 link clicks from ${rate[0]!.name}, ${rate[0]!.rate.text} people go on to a store.${topRate.length > 1 ? " Luck could explain the lead." : ""}`,
      next: `Before moving any money, find out if people from ${names(topRate)} already knew the game.`,
    },
  };
}

/** The math, and the words that depend on it. Sources only meet here, on the keys and windows the connection step allows. */
export function gameReport(results: Results): { ledger: Ledger; checks: Check[]; report: Report } {
  const ledger = new Ledger(), checks: Check[] = [];
  const need = (id: string) => { const r = results[id]; if (!r?.length) throw new Error(`${id} came back empty`); return r; };
  const { count, share, per100 } = measures(ledger);

  const clicks = need("clicks_by_store"), orders = need("preorders_by_store"), sources = need("people_by_source"), links = need("link_clicks_by_channel"), email = need("email_by_campaign");
  const allClicks = count("clicks", "All store clicks", sum(clicks, "clicks"), "Every store click, added up", "clicks_by_store");
  const net = (rows: Rec[]) => sum(rows, "units") + sum(rows, "cancelled");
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

  // A strange day can be true, so it warns and never stops. It also says whether the headline rests on it.
  const daily = stores.map(({ name }) => {
    const days = by(orders.filter((r) => r.store === name), "day").map((day) => ({ day, n: net(orders.filter((r) => r.store === name && r.day === day)) })), usual = usualRange(days.map((d) => d.n));
    return { name, usual, odd: days.filter((d) => d.n < usual.low || d.n > usual.high) };
  });
  const odd = daily.flatMap((s) => s.odd.map((d) => ({ ...d, store: s.name, usual: s.usual, entry: count(`odd.${slug(s.name)}.${d.day}`, `${s.name} pre-orders on ${short(d.day)}`, d.n, "Pre-orders minus cancellations, on that day", "preorders_by_store") })));
  // A total that is wrong every day has no odd day in it. So each store's pre-orders are also held against its clicks, beside the other stores put together.
  // Days already called odd are left out. Only the store furthest out is named, because one wrong total makes the others look strange too.
  const plain = stores.map(({ name }) => ({ name, c: ledger.get(`clicks.${slug(name)}`).value, o: ledger.get(`orders.${slug(name)}`).value - odd.filter((d) => d.store === name).reduce((t, d) => t + d.n, 0) }));
  const off = plain.flatMap(({ name, c, o }) => {
    const others = plain.filter((p) => p.name !== name), restC = others.reduce((t, p) => t + p.c, 0), restO = others.reduce((t, p) => t + p.o, 0);
    if (c <= 0 || restC <= 0 || restO <= 0) return [];
    const mine = (100 * o) / c, rest = (100 * restO) / restC, times = o > 0 ? Math.max(mine / rest, rest / mine) : Infinity;
    return times > TIMES ? [{ name, times, high: mine > rest, mine, rest }] : [];
  }).sort((a, b) => b.times - a.times).slice(0, 1).map((x) => ({
    ...x,
    mine: count(`level.${slug(x.name)}`, `${x.name} pre-orders for every 100 clicks we sent it`, Math.round(x.mine), "Pre-orders ÷ store clicks × 100", "preorders_by_store"),
    rest: count(`level.${slug(x.name)}.rest`, "Pre-orders for every 100 clicks, the other stores together", Math.round(x.rest), "Pre-orders ÷ store clicks × 100", "preorders_by_store"),
  }));
  const strangers = by(orders, "store").filter((name) => !stores.some((s) => s.name === name));
  checks.push(off.length || strangers.length ? {
    id: "level", label: strangers.length ? `A store we don't know: ${strangers.join(", ")}` : `${off[0]!.name} doesn't look like the other stores`, status: "warn",
    detail: [...(strangers.length ? [`${strangers.join(", ")} has pre-orders but no clicks from us, so it isn't in the shares by store. Check the name.`] : []), ...off.map((x) => `${x.name} had ${x.mine.text} pre-orders for every 100 clicks we sent it. The other stores together had ${x.rest.text}.`), ...(off.length ? ["It could be true, so ask the store for its total."] : [])].join(" "),
  } : { id: "level", label: "No store's total is far from the others", status: "pass", detail: `For every 100 clicks, no store has more than ${TIMES} times the pre-orders of the others together, or less than a third. A smaller mistake that repeats every day would still get through. Only the store can confirm its total.` });
  const without = stores.map(({ name }) => ({ name, n: ledger.get(`orders.${slug(name)}`).value - sum(odd.filter((o) => o.store === name).map((o) => ({ n: String(o.n) })), "n") })).sort((a, b) => b.n - a.n)[0]!.name;
  checks.push(odd.length ? {
    id: "odd", label: odd.length === 1 ? `${odd[0]!.store} has an odd day` : `${odd.length} days look odd`, status: "warn",
    detail: `${odd.map((o) => `${o.store} had ${o.entry.text} ${o.n === 1 ? "pre-order" : "pre-orders"} on ${short(o.day)}. Its usual range is ${whole(o.usual.low)} to ${whole(o.usual.high)} a day.`).join(" ")} It could be true, so ask the store. ${without === mostOrders.name ? `${without} gets the most pre-orders with or without ${odd.length === 1 ? "that day" : "those days"}.` : `Without ${odd.length === 1 ? "that day" : "those days"}, ${without} gets the most pre-orders, not ${mostOrders.name}.`}`,
  } : { id: "odd", label: "No store has an odd day", status: "pass", detail: `Pre-orders stay in each store's usual range, from a third of its middle day to ${TIMES} times it: ${daily.map((s) => `${s.name} ${whole(s.usual.low)} to ${whole(s.usual.high)}`).join(", ")}.` });

  const people = sources.map((r) => {
    const name = r.source!, p = count(`people.${slug(name)}`, `People from ${name}`, Number(r.people), "Different people who clicked to a store", "people_by_source", true);
    const l = links.find((x) => x.channel === name);
    const tracked = l ? count(`links.${slug(name)}`, `${name} link clicks`, Number(l.clicks), "Clicks on tracked links, crawlers taken out", "link_clicks_by_channel", true) : null;
    return { name, people: p, links: tracked, rate: tracked ? per100(`rate.${slug(name)}`, `People from ${name} who go to a store, per 100 link clicks`, p, tracked) : null };
  }).sort((a, b) => b.people.value - a.people.value);
  const compare = bySource(people.flatMap((p) => (p.links && p.rate ? [{ ...p, links: p.links, rate: p.rate }] : [])), people.filter((p) => !p.links));
  const small = people.filter((p) => p.people.value < SMALL_GROUP);
  checks.push({ id: "small", label: small.length ? "Some groups are too small to compare" : "Every group is big enough to compare", status: small.length ? "warn" : "pass", detail: small.length ? `Fewer than ${SMALL_GROUP} people: ${small.map((s) => s.name).join(", ")}.` : `Each source has at least ${SMALL_GROUP} people.` });

  const sent = count("email.sent", "Emails sent", sum(email, "sent"), "Every email sent, added up", "email_by_campaign");
  const opened = count("email.clicked", "Email clicks in the email system", sum(email, "clicked"), "Clicks the email system counted, scanners included", "email_by_campaign");
  const mail = links.some((l) => l.channel === "Email") ? ledger.get("links.email") : null;

  const split = mostClicks.name !== mostOrders.name;
  // A winner that rests on a number somebody still has to check isn't named as one.
  const why = without !== mostOrders.name ? `only because of ${odd.length === 1 ? "one odd day" : "days that look odd"}` : off.some((x) => x.high && x.name === mostOrders.name) ? "with a total that doesn't look like the other stores'" : "";
  const report: Report = {
    ...(why && { wait: true }),
      ...(split && !why && { short: "Two stores, two winners." }),
    headline: why ? `${mostClicks.name} gets the most clicks. We can't say yet who gets the most pre-orders.` : split ? `${mostClicks.name} gets the most clicks. ${mostOrders.name} gets the most pre-orders.` : `${mostClicks.name} gets the most clicks and the most pre-orders.`,
    ...(why ? { might: `${mostOrders.name} is ahead, but ${why}.` } : !split && { might: "Our site and the stores point the same way. That doesn't show our clicks caused the sales." }),
    decide: why ? `Don't move money on this. First ask ${mostOrders.name} if its numbers are right.` : `Don't move money on this alone. If ${mostOrders.name} said many of its pre-orders came through our links, that would be a reason to send more people there.`,
    panels: [
      { title: "Share of store clicks", bars: top("clicks").map((s) => ({ label: s.name, entry: s.clicks.id })) },
      { title: "Share of pre-orders", bars: top("orders").map((s) => ({ label: s.name, entry: s.orders.id })) },
    ],
    panelNote: "Same stores, same four weeks. They line up by store, not by person.",
    compare: compare.picture,
    grids: [
      {
        title: "The email system counts more clicks than link tracking does",
        columns: ["Email", "Count"],
        rows: [{ label: "Sent", entries: [sent.id] }, { label: "Clicks, says the email system", entries: [opened.id] }, ...(mail ? [{ label: "Clicks, says link tracking", entries: [mail.id] }] : [])],
        note: "Some of the email system's clicks may be security scanners. Compare the two, never add them.",
      },
    ],
    notCovered: ["Which ad or email led to a pre-order.", "Who went straight to a store.", "If a store's numbers are too high or too low every day. That can change the winner."],
    leads: [
      {
        id: "stores", label: why ? "One store's numbers need checking" : split ? "The stores don't match" : "One store leads on both",
        what: why ? `We can't say yet who gets the most pre-orders. ${mostOrders.name} is ahead, but ${why}.` : split
          ? `${mostClicks.name} gets ${mostClicks.clicks.text} of the clicks from our site but ${mostClicks.orders.text} of the pre-orders. ${mostOrders.name} gets ${mostOrders.clicks.text} of the clicks and ${mostOrders.orders.text} of the pre-orders.`
          : `${mostClicks.name} gets ${mostClicks.clicks.text} of the clicks from our site and ${mostClicks.orders.text} of the pre-orders.`,
        next: odd.length ? `First ask ${odd[0]!.store} if its day of ${odd[0]!.entry.text} pre-orders is right.` : why ? `First ask ${mostOrders.name} if its total is right.` : `Ask ${mostOrders.name} if they can share where their pre-order visitors come from.`,
      },
      compare.lead,
    ],
  };
  if (split && email.length && mail && opened.value <= mail.value) report.grids[0]!.title = "The email system and link tracking count email clicks differently";

  const devices = results["people_by_device"];
  if (devices?.length) {
    const rows = devices.map((r) => {
      const name = r.device!;
      const v = count(`visitors.${slug(name)}`, `${name} visitors`, Number(r.visitors), "Different people who visited the site", "people_by_device", true);
      const p = count(`device.${slug(name)}`, `${name} visitors who went to a store`, Number(r.people), "Different people who clicked to a store", "people_by_device", true);
      return { name, visitors: v, went: p, rate: per100(`device.${slug(name)}.rate`, `Out of 100 ${name.toLowerCase()} visitors, how many go to a store`, p, v) };
    }).sort((a, b) => b.visitors.value - a.visitors.value);
    const better = (a: (typeof rows)[number], b: (typeof rows)[number]) => shareAhead(part(a.went, a.visitors), part(b.went, b.visitors));
    const big = rows[0]!, ranked = [...rows].sort((a, b) => b.rate.value - a.rate.value), high = ranked[0]!;
    // A tie is said as a tie. Only a clear gap is worth an email.
    const differs = big !== high && better(high, big), tie = !differs && (big !== high || leaders(ranked, better).length > 1);
    report.grids.unshift({
      title: differs ? `Most people visit on a ${big.name.toLowerCase()}. A bigger share click through on a ${high.name.toLowerCase()}.` : tie ? `Most people visit on a ${big.name.toLowerCase()}. No device clearly does better.` : `Most people visit on a ${big.name.toLowerCase()}, and the biggest share click through there.`,
      columns: ["Device", "Visitors", "Go to a store, per 100"], rows: rows.map((r) => ({ label: r.name, entries: [r.visitors.id, r.rate.id] })),
      note: "This shows a gap, not a cause. Different people use different devices.",
    });
    if (differs) report.leads.unshift({
      id: "device", label: `The ${big.name.toLowerCase()} gap`,
      what: `Out of 100 people who visit on a ${big.name.toLowerCase()}, ${big.rate.text} go on to a store. On a ${high.name.toLowerCase()} it's ${high.rate.text}.`,
      next: `Try the page on a ${big.name.toLowerCase()} and see if anything gets in the way of the store buttons.`,
    });
  }

  const posts = results["social_export"];
  if (posts?.length) {
    const views = by(posts, "network").map((n) => count(`views.${slug(n)}`, `Views on ${n}`, sum(posts.filter((r) => r.network === n), "views"), "Views the network reports, added up over the days", "social_export")).sort((a, b) => b.value - a.value);
    const own = people.find((p) => p.name === "Our own posts")!;
    report.grids.unshift({
      title: `Our own posts brought ${own.people.text} people to a store`,
      columns: ["Our own posts", "Count"],
      rows: [...views.map((v) => ({ label: v.label, entries: [v.id] })), { label: "Clicks on our links", entries: ["links.our_own_posts"] }, { label: "People who went to a store", entries: [own.people.id] }],
      note: "Each network counts a view its own way, so don't add them. The links don't say which network they were on.",
    });
    report.leads.unshift({
      id: "social", label: "What our own posts brought",
      what: `Our own posts were clicked ${ledger.get("links.our_own_posts").text} times, and ${own.people.text} people went on to a store.`,
      next: "Put the network's name in every link, so next time we can see which one it was.",
    });
  }

  const ads = results["people_by_ad"];
  if (ads?.length) for (const name of by(ads, "channel")) {
    const here = sum(ads.filter((r) => r.channel === name), "people"), there = ledger.get(`people.${slug(name)}`);
    checks.push({ id: `ads.${slug(name)}`, label: here === there.value ? `The ads team's version agrees on ${name.toLowerCase()}` : `The ads team's version disagrees on ${name.toLowerCase()}`, status: here === there.value ? "pass" : "fail", detail: `People who went to a store. Ad by ad: ${whole(here)}. In the main report: ${there.text}.` });
  }
  return { ledger, checks, report };
}

export const game: Kit = {
  launch, data: gameData, report: gameReport,
  outputs: [
    { id: "report", label: "The report", who: "For everyone working on the launch." },
    { id: "ads", label: "The ads team's version", who: "For the ads team. Same checked numbers, down to the ad, with spend.", with: "ads", drill: adsDrill },
  ],
  plan: {
    who: "Everyone working on the launch.",
    decision: "Whether to send more people to one store than another, and which one.",
    refresh: { decides: "The launch lead", note: "The database sources add one total or one set of rows a day, so more often than daily would show nothing new." },
    owner: { decides: "The launch lead and the data team, together", note: "It needs one name for the numbers and one for the queries." },
    cost: { decides: "The data team", note: "Count the time to build it, to run it and to fix it when a source changes." },
    worked: { decides: "The launch lead", note: "One place to start: how many times a report changed which store we send people to." },
  },
  words: {
    name: "The game launch", answer: "Both sell the same game. One wins on clicks, the other on pre-orders.", question: "Which stores are people heading to?",
    connect: "Clicks and pre-orders never meet.", emailSubject: "Pre-order update", limit: "A store that counts wrong every day can still pass, and change the winner.", emailUnknown: "which of our clicks turned into pre-orders. The stores don't share that.",
  },
};
