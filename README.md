# QueryForge

**Fit separate data sources together, find out what can't be connected, and get a checked report without writing the SQL.**

A made-up company, Moosetail Media, is about to release a game. Its website sees who clicks through to a store. The stores report what they sold. Nobody can match the two. QueryForge works out what can be matched, writes the queries, checks the file that comes back, and drafts the report and the email.

> Portfolio project with a **fictional company and made-up data, written from scratch.** No employer code, data, schemas or branding. There is **no live AI in the demo**: the queries and email drafts are prepared ahead.

Demo: https://jesseliebman.github.io/queryforge/

## The first screen
It opens on the answer: one store gets the most clicks, another gets the most pre-orders. Ask which ad sold the most pre-orders and it says this data can't answer that. Ask which source brings people to a store and the one with the most clicks comes last per click. Beside it is the partner pilot's task: three files landed, and one is wrong.

Below that is a third question, "Which players stay?"

"See how it was built" opens the six steps.

## The six steps
1. **Ask.** Which stores are people heading to?
2. **Connect.** What joins exactly, what only lines up in total, and what can't be connected.
3. **Copy.** Every query in one paste, checked before it's handed over.
4. **Run.** A person copies the queries, pastes them into the SQL tool, runs them and downloads the result. Here one press does all four and shows each one. You can also use the SQL tool yourself.
5. **Check.** The file is recognized by the stamp inside it, then checked. A failed check stops the report.
6. **Report.** Press any number to see its formula, source and SQL. The email, extra questions and the build brief are under "More from this run".

The game's report also asks which source brings people to a store, and counts it three ways. The one with the most clicks comes last per click. A lead that luck could explain is called too close.

Each step says who acts: AI, a rule or a person. AI's part was done ahead of time.

The ads team has its own version, with spend. An ad is called cheapest only if it beats every other ad, counting the people whose link had no campaign against it.

**The build brief** is for when people keep asking: who it's for, what it decides and what is still to be decided, then the sources, joins, rules, checks, definitions and SQL a team would need to automate it.

## The partner pilot
A second, shorter demo with its own question: **what can we send the partner?** It has two steps.
1. **Files.** A partner's PDF, a website CSV and a query result land together, and one is wrong. You pick the one to send back. There are three mistakes to find: two you can see and one you can't.
2. **Send.** One page, two readers. A switch shows what the partner sees and what we see, with everything that stays inside in yellow. Only the partner's copy can be sent.

- **Files somebody sends** are known by the title inside them. Each has to have the known columns, cover every day and agree with its own total.
- **The partner's copy** is checked before it can go: no number on it, or in its email, may come from a source marked as inside only.
- **A drilldown** filters by date, channel and row. Every number still opens its formula and source.
- **What carries over** is shown once the files pass: the same process as the game, with different sources and readers.

"Try to break it" on steps 3 and 5 of the game lets a visitor hand over something wrong: a missing column, last week's file, data that stops a day early, a half download or a day with two extra zeros. The pilot hides a day missing, last week's file or a wrong total. The ordinary checks catch each one. The extra zeros only warn, because a strange day can be true.

## Which players stay?
A third question, on its own screen, about another of Moosetail's made-up games. Players who came from the TV show keep playing. Players who came from social ads keep paying. Take out the passes that were paid up front and the TV show leads on both.

You can also type your own question. If a word like "stay" has more than one meaning, it asks which you mean. If the data can't answer, it says why and offers questions that work. Rules read the question, not AI.

An earlier version of QueryForge was built around this question. It isn't linked from the demo any more, but its address still works, so old links do too: https://jesseliebman.github.io/queryforge/second-version/

## What is real and what is simulated
| Part | Status |
|---|---|
| Working out connections, checking queries, the paste, file recognition and checks, reading the partner's PDF and the CSVs, the ledger, receipts, the inside-only check, the drilldowns, the build brief, the email's number check | Real, tested, runs in your browser |
| The SQL tool | A real SQLite database in your browser. It stands in for a company's own tool |
| The partner's PDF | A real PDF, made and read in your browser. The reader knows this one layout. It isn't a general PDF reader |
| Data | Made up from a fixed seed. The patterns are planted, not findings |
| Queries and email drafts | Prepared ahead for each launch. In real use an agent writes them |
| Watching the Downloads folder | Not in the demo. A web page can't, so you hand the file over |

## Run it
Node 22 or later:

```bash
npm install
npm run dev        # http://localhost:5173
npm run dev:second-version   # the earlier version
npm test           # unit tests, both versions
npm run e2e        # real-browser tests of the production build
npm run build      # static site in dist/
```

## Project layout
```
src/core/       no page code: inbox (the files that land), connect, build (check and bundle SQL), desk (SQLite), csv, pdf, files, intake, ledger, share (inside-only check), brief, trials (bad inputs on purpose)
src/launches/   one file per launch: its sources, queries, math and words, plus its made-up data
src/ui/         the six steps, vanilla TypeScript
tests/  e2e/    unit and real-browser tests
src/players/    "Which players stay?": the made-up players, reading a typed question, and the rules
second-version/ the earlier version: its own screens, tests and browser tests, on the rules in src/players/
scripts/        the build check and the share picture
docs/           acceptance criteria, architecture, decisions, verification
```

## Known limits
Two launches, each with one window of dates. A drilldown's filters aren't in the address, so a shared link opens it at its starting view. The queries are written for this data, so you can't ask them anything you like. "Which players stay?" takes typed questions, within a fixed set of words.

## Privacy
No analytics, accounts or storage. Nothing you type or drop in leaves the page. The step you're on, and a question you type, are in the address after "#", which browsers don't send. A link you share shows that question.

## Copyright
© 2026 Jesse Liebman. All rights reserved. You're welcome to try the demo and read the code, but not to reuse it. See [LICENSE](LICENSE).
[Overpass](src/ui/fonts/OVERPASS-LICENSE.txt), [Source Serif](src/ui/fonts/SOURCE-SERIF-LICENSE.txt) and [sql.js](public/sqljs-license.txt) keep their own licenses.
