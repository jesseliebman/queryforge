# QueryForge

**Fit separate data sources together, find out what can't be connected, and get a checked report without writing the SQL.**

A made-up company, Moosetail Media, is about to release a game. Its website sees who clicks through to a store. The stores report what they sold. Nobody can match the two. QueryForge works out what can be matched, writes the queries, checks the file that comes back, and drafts the report and the email.

> Portfolio project with a **fictional company and made-up data, written from scratch.** No employer code, data, schemas or branding. There is **no live AI in the demo**: the queries and email drafts are prepared ahead.

Demo: https://jesseliebman.github.io/queryforge/

## The six steps
1. **Ask.** Which stores are people heading to? Ask which ad sold the most pre-orders and it says this data can't answer that.
2. **Connect.** What joins exactly, what only lines up in total, and what can't be connected.
3. **Copy.** Every query in one paste, checked before it's handed over.
4. **Run.** A person pastes it into the SQL tool, runs it and downloads the result.
5. **Check.** The file is recognized by the stamp inside it, then checked. A failed check stops the report.
6. **Report.** Press any number to see its formula, source and SQL. Pick what matters, and the email follows.

The game's report also asks which source you'd put more into, and counts it three ways. The one with the most clicks comes last per click. A lead that luck could explain is called too close.

From the report, "Is something going on with device?" adds a metric, and the run starts again with one more query.

## The same process, twice
| | The game | The movie |
|---|---|---|
| Question | Which stores are people heading to? | Which trailer gets people looking for tickets? |
| Sources | Website, click tracking, store pre-orders, email | Trailer views, ticket clicks, a video site, ticket sellers, a survey |
| What needs cleaning | Old versions, assist rows, crawlers | Autoplay views, corrected sales |
| Added question | Is something going on with device? | Do people watch to the end? |
| Report shows | Clicks against pre-orders, by store | Trailers, week by week, and regions with too few answers left blank |

The connecting, query checks, paste, file checks, ledger, receipts and email check are the same code for both.

Steps 3 and 5 have a "Try to break it" section: a column that doesn't exist, last week's file, data that stops a day early, and a download that stopped partway. The bad files are made by the same database and queries, and caught by the ordinary checks.

## What is real and what is simulated
| Part | Status |
|---|---|
| Working out connections, checking queries, the paste, file recognition and checks, the ledger, receipts, the email's number check | Real, tested, runs in your browser |
| The SQL tool | A real SQLite database in your browser. It stands in for a company's own tool |
| Data | Made up from a fixed seed. The patterns are planted, not findings |
| Queries and email drafts | Prepared ahead for each launch. In real use an agent writes them |
| Watching the Downloads folder | Not in the demo. A web page can't, so you hand the file over |

## Run it
Node 22 or later:

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run e2e        # real-browser tests of the production build
npm run build      # static site in dist/
```

## Project layout
```
src/core/       no page code: connect, build (check and bundle SQL), desk (SQLite), csv, intake, ledger, trials (bad inputs on purpose)
src/launches/   one file per launch: its sources, queries, math and words, plus its made-up data
src/ui/         the six steps, vanilla TypeScript
tests/  e2e/    unit and real-browser tests
docs/           acceptance criteria, architecture, decisions, verification
```

## Known limits
Two launches, each with one window of dates. The queries are written for this data, so you can't ask anything you like.

## Privacy
No analytics, accounts or storage. Nothing you type or drop in leaves the page. The step you're on is in the address after "#", which browsers don't send.

## Copyright
© 2026 Jesse Liebman. All rights reserved. You're welcome to try the demo and read the code, but not to reuse it. See [LICENSE](LICENSE).
[Overpass](src/ui/fonts/OVERPASS-LICENSE.txt), [Source Serif](src/ui/fonts/SOURCE-SERIF-LICENSE.txt) and [sql.js](public/sqljs-license.txt) keep their own licenses.
