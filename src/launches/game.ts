import { countAhead, leaders, type Part, shareAhead } from "../core/chance";
import { SMALL_GROUP } from "../core/intake";
import { type Entry, Ledger, whole } from "../core/ledger";
import { by, measures, type Rec, slug, sum } from "../core/measure";
import type { Check, Compare, Kit, Launch, Lead, Report, Results } from "../core/types";
import { adsDrill } from "./game-ads";
import { DAYS, gameData } from "./game-data";

const latest = "WHERE has to keep the latest version only, or corrected rows count twice.";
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
        { name: "credit", type: "TEXT", about: "credited or assist" }, { name: "recorded_day", type: "TEXT", means: "day", about: "Day, UTC" },
      ],
      rules: [{ pattern: /credit\s*=\s*'credited'/i, why: "keep credited rows only, or one action counts once per link." }, { pattern: /PARTITION BY c\.conversion_id ORDER BY c\.version DESC/i, why: latest }],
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
  SELECT c.visitor_id, c.click_id,
    ROW_NUMBER() OVER (PARTITION BY c.conversion_id ORDER BY c.version DESC) AS newest
  FROM conversions c
  WHERE c.credit = 'credited'
), credited AS (
  SELECT r.visitor_id, MIN(r.click_id) AS click_id
  FROM ranked r
  WHERE r.newest = 1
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
    bad: { ask: "Ask who bought", hint: "Add a query for something the stores never send.", query: { id: "buyers", purpose: "Pre-orders by buyer", columns: ["buyer", "units"], sql: `SELECT p.buyer_id AS buyer, SUM(p.units) AS units
FROM store_preorders p
WHERE p.sale_day BETWEEN '{{start}}' AND '{{end}}'
GROUP BY p.buyer_id` } },
  },
};

interface Source { name: string; people: Entry; links: Entry; rate: Entry }
const part = (some: Entry, all: Entry): Part => ({ part: some.value, all: all.value });
const names = (xs: { name: string }[]) => xs.map((x) => x.name).join(" and ").replace(/ and (?=.* and )/g, ", ");
/** A rate by source always carries this, on the page and in the email. */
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
  return {
    picture: {
      title: "Which source would you put more into?", follow: busy.name,
      ways: [
        { id: "links", label: "Clicks on our links", bars: bars(links, "links"), verdict: verdict(topLinks, "got the most."), then: `By this count you'd put more into ${names(topLinks)}. But a click on a link isn't a visit to a store.` },
        { id: "people", label: "People who went to a store", bars: bars(people, "people"), verdict: verdict(topPeople, "brought the most."), then: topPeople.length > 1 ? "Luck could explain the gap, so this can't pick one." : "But it may only bring more because more people clicked." },
        { id: "rate", label: "Out of 100 clicks", bars: bars(rate, "rate"), verdict: `${verdict(topRate, "did best.")}${last ? ` ${busy.name} came last.` : ""}`, then: `${last ? `Now you'd look hard at ${busy.name} before you put in more.` : `Now you'd look at ${names(topRate)} first.`} ${GAP}` },
      ],
      note: `The thin line is how far luck alone could move a number, 19 times out of 20.${untracked.length ? ` Another ${untracked.map((u) => u.people.text).join(" and ")} people went to a store with no tracked source.` : ""}`,
    },
    lead: {
      id: "sources", label: last ? `${busy.name} brought the most clicks and the least per click` : topRate.length > 1 ? "No source clearly does best per click" : `${topRate[0]!.name} does best per click`,
      what: last
        ? `${busy.name} brought the most link clicks, but only ${busy.rate.text} in 100 of them ended with a person at a store. ${topRate.map((s) => `From ${s.name} it's ${s.rate.text}.`).join(" ")}${topRate.length > 1 ? " Those are too close to call between them." : ""} ${GAP}`
        : `For every 100 link clicks from ${rate[0]!.name}, ${rate[0]!.rate.text} people go on to a store.${topRate.length > 1 ? " Luck could explain the lead." : ""} ${GAP}`,
      next: last ? `Find out why before anyone puts more into ${busy.name}.` : `Look at ${names(topRate)} first.`,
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
  const report: Report = {
    headline: split ? `${mostClicks.name} gets the most clicks. ${mostOrders.name} gets the most pre-orders.` : `${mostClicks.name} gets the most clicks and the most pre-orders.`,
    might: split ? `People may already know ${mostOrders.name} and go straight there. This data can't show that.` : `Our site and the stores point the same way. That doesn't show our clicks caused the sales.`,
    panels: [
      { title: "Share of store clicks", bars: top("clicks").map((s) => ({ label: s.name, entry: s.clicks.id })) },
      { title: "Share of pre-orders", bars: top("orders").map((s) => ({ label: s.name, entry: s.orders.id })) },
    ],
    panelNote: "Same stores, same four weeks. They line up by store, not by person.",
    compare: compare.picture,
    grids: [
      {
        title: !mail ? "How many emails were sent and clicked" : opened.value > mail.value ? "The email system counts more clicks than our link tracking does" : "The email system and our link tracking count clicks differently",
        columns: ["Email", "Count"],
        rows: [{ label: "Sent", entries: [sent.id] }, { label: "Clicks, says the email system", entries: [opened.id] }, ...(mail ? [{ label: "Clicks, says link tracking", entries: [mail.id] }] : [])],
        note: "The email system's clicks can include security scanners. Compare the two, never add them.",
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
      compare.lead,
    ],
  };

  const devices = results["people_by_device"];
  if (devices?.length) {
    const rows = devices.map((r) => {
      const name = r.device!;
      const v = count(`visitors.${slug(name)}`, `${name} visitors`, Number(r.visitors), "Different people who visited the site", "people_by_device", true);
      const p = count(`device.${slug(name)}`, `${name} visitors who went to a store`, Number(r.people), "Different people who clicked to a store", "people_by_device", true);
      return { name, visitors: v, went: p, rate: per100(`device.${slug(name)}.rate`, `Out of 100 ${name.toLowerCase()} visitors, how many go to a store`, p, v) };
    }).sort((a, b) => b.visitors.value - a.visitors.value);
    const big = rows[0]!, tops = leaders([...rows].sort((a, b) => b.rate.value - a.rate.value), (a, b) => shareAhead(part(a.went, a.visitors), part(b.went, b.visitors))), high = tops[0]!;
    // A tie is said as a tie. Only a clear gap is worth an email. The rate is named as a rate, because the biggest group can still send more people.
    const clear = tops.length === 1, differs = clear && big !== high;
    report.grids.unshift({
      title: differs ? `Most people visit on a ${big.name.toLowerCase()}. People on a ${high.name.toLowerCase()} click through more often.` : !clear ? `Most people visit on a ${big.name.toLowerCase()}. No device clearly does better.` : `${big.name} visitors come most and click through most often.`,
      columns: ["Device", "Visitors", "Go to a store, per 100"], rows: rows.map((r) => ({ label: r.name, entries: [r.visitors.id, r.rate.id] })),
      note: "This shows a gap, not a cause. Different people use different devices.",
    });
    if (differs) report.leads.unshift({
      id: "device", label: `The ${big.name.toLowerCase()} gap`,
      what: `Out of 100 people who visit on a ${big.name.toLowerCase()}, ${big.rate.text} go on to a store. On a ${high.name.toLowerCase()} it's ${high.rate.text}. Different people use different devices, so this is a gap, not a cause.`,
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
  words: {
    name: "The game launch", question: "Which stores are people heading to?",
    problem: "The website sees who clicks through to a store. The stores report what they sold. Nobody can match the two. QueryForge works out what still lines up, then builds a checked report.",
    connect: "Clicks and pre-orders never meet.", emailSubject: "Pre-order update", emailUnknown: "which of our clicks turned into pre-orders. The stores don't share that.",
  },
};
