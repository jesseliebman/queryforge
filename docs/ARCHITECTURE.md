# Architecture

A static page. No server, and no network calls except for its own files.

```
launch (sources, queries) ─> connect: what joins, what lines up, what can't
        │
        └─> build: fill settings, lint, stamp, bundle ─> one paste
                                                          │  a person carries it
made-up rows ─> desk: SQLite in the browser <─────────────┘
                  │ CSV, carried back
                  └─> intake: stamp, row limit, wholeness, freshness ─> results
                                                                          │
                          report and email <─ ledger <─ launch math, ties, small groups
                                         │                 ▲
        inside-only check ─> partner's copy       files: a PDF or CSV somebody sends,
        any filter ─> drilldown, own ledger       known columns, every day, own total
```

- `src/core/` knows nothing about the page or about a particular launch.
- `src/launches/game.ts` and `pilot.ts` each hold everything specific to one launch, as a `Kit`: sources, queries, rows, math and words. The page only sees the list in `src/launches/index.ts`, so a third launch is a new file and one line there.
- `src/ui/main.ts` keeps one run in memory. A different run id clears it. A report address with no file runs the queries itself and says so.
- The first screen makes its own clean run, once, and never reads or changes the visitor's file. It is the first of the four steps in `route.ts`. `sources` and `stay` have addresses there but are not steps, and links to the old six steps open the step that does that work now.
- `runStep()` is one page with three states: the queries, the run, and the file handed back. What it shows follows `state`, so Back and a file dropped at any time work.
- The header, step list and bottom bar are drawn once in `main.ts`. `onward()` decides the one button that moves you on, or says what has to happen first. The pattern is ProductFoundry's. No code is shared.
- Text reaches the page through `textContent` only.
- A source is a `Table`. With `file` it arrives by hand and no query can read it. With `internal` no number made from it may go to a partner. With `with` it only exists once a follow-up is added.
- A launch with a `partner` has two steps instead of four, drawn by `src/ui/partner.ts`. `src/core/inbox.ts` makes its files, one of them wrong, and the ordinary checks judge them.
- A `Kit` lists its `outputs`. The first is the report. One with a `drill` makes a new page and a new ledger for every choice, so its numbers have receipts too.

## Which players stay?
`src/players/` holds the made-up players, the question reader and the checks, with no page code. `answer.ts` is what the current app calls: `flip()` for the opening picture and `answer()` for a typed question. `src/ui/stay.ts` draws both and only loads when somebody opens it. It has nothing to do with the launches or the SQL tool: the SQL it shows says what was counted, and the counting is done in TypeScript.

## Two apps, one deploy
`npm run build` builds the current app to `dist/`, then the earlier one to `dist/second-version/`, then `scripts/check-build.mjs` checks that each is where it should be. The earlier one has its own screens, and both use the rules and made-up players in `src/players/`. The type check, unit tests and browser tests cover both. How the earlier one works, and the AC numbers in its tests, are in this folder's files at commit efc26fa.
