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
```

- `src/core/` knows nothing about the page or about a particular launch.
- `src/launches/game.ts` and `movie.ts` each hold everything specific to one launch, as a `Kit`: sources, queries, rows, math and words. The page only sees the list in `src/launches/index.ts`, so a third launch is a new file and one line there.
- `src/ui/main.ts` keeps one run in memory. A different run id clears it. A report address with no file runs the queries itself and says so.
- Text reaches the page through `textContent` only.
