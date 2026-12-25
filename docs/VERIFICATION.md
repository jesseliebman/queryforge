# Verification Log

Last updated 2026-12-24. Criteria are in [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md).

## Automated
| Gate | Result |
|---|---|
| `npm test` | All pass: core, audit and addresses (`tests/core.test.ts`), accessibility (`tests/a11y.test.ts`, axe over every UI state), and share tags and icon (`tests/head.test.ts`) |
| `npm run e2e` | All pass: real-browser tests (Playwright driving Chrome against the production build) |
| `npm run typecheck` | clean (`strict`, `noUncheckedIndexedAccess`) |
| `npm run build` | succeeds |
| Mutation check | Lightening the muted text colour made the contrast E2E fail (`color-contrast` on three elements); reverted |

Test counts are left out on purpose, because a number kept by hand goes out of date. Each run prints its own.

## The complete journey (AC-46), in a real browser
`e2e/queryforge.spec.ts` "ambiguous question → definition → validated result → decision brief → audit export that matches the screen":
1. Types the ambiguous question and asks. 2. Sees three meanings, none preselected, and no table. 3. Chooses "Still playing 90 days after joining"; focus moves to Results. 4. Sees the finding, "Result with caution", everyday labels and the likely range. 5. Opens the evidence: what holds up, what's unknown with every caution visible, and three next steps. 6. Opens the working and downloads the JSON audit record; the meaning chosen, planner label, SQL, and the top row's channel, rate and sample size equal what the table shows. 7. Downloads the Markdown version and confirms it contains the same numerator / denominator.
A second test completes the same journey with the keyboard alone (Tab and Enter; the download is reached by Tab).

## Acceptance criteria status
| AC | Status | Evidence |
|---|---|---|
| AC-01..06 | Met | registry tests; the registry panel lists status, owner, caveats and SQL (manual) |
| AC-07..10 | Met | data tests (deterministic; 9,557 players; maturity consistent with the as-of date); pills, footer and README state synthetic/fictional (E2E) |
| AC-11..16 | Met | planner and E2E tests: clarify, three offered definitions, none preselected, no analysis before choice, choice and options recorded, explicit definitions skip it, keyboard-operable |
| AC-17..22 | Met | validation, execution and reconciliation tests, including a forced reconciliation failure |
| AC-23..26 | Met | maturity, n/a, mix-gap and Wilson tests; checks visible in E2E |
| AC-27..31 | Met | brief tests (four parts for every executed example; numbers and n cited; thin groups never ranked; budget caution) and E2E |
| AC-32..35 | Met | causal tests: numbers checked against raw rows; no causal assertions; refusal when period or metric missing |
| AC-36..39 | Met | audit tests (contents, replay, tamper detection) and E2E download |
| AC-40..45 | Met | planner tests; every advertised example runs and behaves as documented (unit and E2E) |
| AC-46, 47 | Met | the two journey tests above |
| AC-48 | Met | axe in jsdom (21 states) and in real Chrome with contrast enabled, across every example, the clarification, the chosen result and the draft override |
| AC-49 | Met | E2E: no horizontal page scroll at 320 and 375 px across every example, including the chosen result |
| AC-50 | Met | E2E: no external requests, nothing stored; `<img onerror>` typed into the box renders as text |
| AC-53..69 | Met | executive summary unit tests; E2E journey asserts the headline, numbers, caution sentence, indicators, visible Level 2 lines, closed evidence, and the audit matching the screen; axe with contrast with everything open; reflow at 320 px with evidence open |
| AC-70..73 | Met | unit tests for each unscripted-question defect, plus an E2E check that "retention by country" is refused by name with no number shown |
| AC-74..77 | Met | regression tests for lowest and fewest, everyday names, unknown words with and without prepositions, and each refusal; E2E runs the lowest-retention example |
| AC-78..79 | Met | E2E at 1280px and 390px: the three questions run on blue buttons alone and each result is in view; "Get an answer" works with an empty box; opening More brings it into view |
| AC-80 | Met | E2E: the opening questions are hidden while an answer is up, "Start over" returns to them with focus on their heading, and nothing is stored |
| AC-81..84 | Met | unit tests for the caution label, the counted groups and the cause wording; E2E for the cause answer and for reflow with every panel open. See [RELEASE_READINESS.md](RELEASE_READINESS.md) |
| AC-85 | Met | unit tests check the four numbers against raw rows, and that nothing is claimed when one channel leads both ways; E2E runs the path from all three meanings at 1280x720 and 390x760, and checks which result the record covers |
| AC-86 | Met | unit tests over every kind of refusal, running each suggestion; E2E presses every button on ten refused or blocked questions |
| AC-87 | Met | E2E: Back, Forward, reload, a copied address in a new tab, 12 damaged addresses, focus after each press, and the skip link |
| AC-88 | Met | unit tests over three rates and three cuts, and the E2E journey |
| AC-89 | Met | E2E at 345px over every kind of answer. The paying comparison adds about 1,470px |
| AC-90..92 | Met | E2E at 345x740 with axe and contrast; unit tests for the wording, tags, picture size and icon |
| AC-93 | Met | E2E: one press on "See the SQL" shows all four queries for a why question, and each matches the saved record |
| AC-94..97 | Met | unit tests against raw rows; E2E: the whole path at 390px by keyboard alone with Back and reload, the shared link at 320, 345, 390 and 1280px with axe, the byline at 345 and 390px, and each caution |
| AC-98 | Met | unit tests over every channel and month, and every metric and cut; E2E: the December answer and the draft result |
| AC-99 | Met | unit test recounts both clues for every channel and month from the raw rows and meets every wording; E2E: TV Show in February |
| AC-100 | Met | unit test recounts every channel and month from the raw rows, and made-up counts cover the wordings this data never meets; E2E: TV Show in February and Podcast in August |
| AC-101 | Met | unit tests: every month for everyone and for each channel against the written answer and the raw rows, and the edge of the bar against the rule; E2E at 320, 345, 390 and 1280px: labels, drawn position, shape, table and axe |
| AC-102 | Met | unit tests against raw rows, the reversal (AC-85) and the result without passes (AC-94); E2E at 320, 345, 390 and 1280px: counts, the small channel, the switch by keyboard, reload, a shared link, Back and axe |
| AC-103 | Met | unit tests: reading costs, the arithmetic against raw rows, the flip one cent either side of the limit, zero, blank, ties and the largest cost; E2E at 320, 345, 390 and 1280px by keyboard with axe, and nothing kept after a reload |
| AC-51 | Met | typecheck, unit, build and E2E pass locally; CI runs them on every pull request |
| AC-52 | Met | README, ARCHITECTURE, DECISIONS (ADR-012..018) and this log updated |

## Other browsers
The Cross-browser workflow runs the same browser tests on every pull request and on demand. It is not a required check. One retry is allowed, as in CI.

| Date (UTC) | Browser | Playwright | System | Passed | Skipped | Needed a retry |
|---|---|---|---|---|---|---|
| 2026-12-24 | Firefox 162.0.1 | 1.66.1 | Ubuntu 26.04 | All | 0 | 0 |
| 2026-12-24 | WebKit 27.2 | 1.66.1 | Ubuntu 26.04 | All | 0 | 0 |

No test was skipped, so there is no reason to record. In an earlier check on Firefox 162, two tests stopped when the axe plugin lost its connection to the browser. That did not happen in this run. If it comes back, record it here instead of skipping the test.

## What is real and what is not
Real and tested: the registry, validation, reconciliation, maturity and mix checks, Wilson ranges, decision brief, causal examinations, audit export and replay. Not real: the language understanding is a rule-based planner with a fixed vocabulary (no LLM); the SQL is generated for display and the engine runs in memory; the data is synthetic; causal questions are examined descriptively, not estimated.

## Release review (2026-12-22)
About 40 questions outside the advertised examples were run through the planner and engine. Several returned a confident answer to a different question, and are fixed: unknown cuts, filters and years were silently dropped ("by country" returned the overall rate, marked trusted); two named groups were pooled into one number; "why did" questions were answered as counts; ordinary months were called a real change; pass mix was blamed without evidence; a month was named the leader on 47 players with overlapping ranges.

A second pass the same day asked 44 more. It fixed the four that remained: "lowest" headlined the highest; "retains best" was refused; a word without a preposition was ignored; and "excluding" or "not" was ignored, which reversed the question.

## Small new lows and highs (2026-12-24)
"Why did sign-ups drop in June?" was told the change was real because June (665) was the lowest month so far. It is 35 below May (700), and chance alone moves two months that size by up to about 72. The answer now says the dip could be luck. The same rule changes April overall, June from ads, April from the TV show, and two podcast months with four or fewer sign-ups between them and the month before. February and November overall, and August and November from ads, are still called real.

## Every month asked the same question (2026-12-24)
This replaces the rule above. August (+22%) and December (−37%) were still told "No. Earlier months got there too", because only records were tested against chance. Now every month is, and a record is a separate statement. February, August, November and December read as more than chance, October as only just more, and the rest as ordinary. December also reads as back near the average before November. There is one unit test for each month, and June, August and December are read in a browser.

## Known gaps
- The planner stops at words it does not know, so some harmless wordings are refused. The refusal names the word.
- It cannot leave a group out ("excluding ads"), rank past first or last ("second lowest", "top 3"), or work out averages and shares. It says so instead of trying, and offers the nearest question that works.
- No test runs in Safari itself or on a real phone. Playwright's WebKit shares Safari's engine but is not Safari.
- No testing with a real screen reader (NVDA, JAWS, VoiceOver); announcements are verified as DOM text in a live region and by focus behaviour.
- The planner understands a fixed set of phrasings; a differently worded question may be refused. Where a question names two things at once, clarification replaces the metric list with the chosen definition.
- Day-90 retention does not yet include the November promotion cohort, which will not be old enough to measure until late January; the brief and the causal response say so.
- The bars in a chart are `aria-hidden`; the values beside them and the table are the accessible source of truth.
- Cost per acquired player and payback are not in the dataset, so no result here can say whether moving acquisition budget is justified. The brief says so on every retention result.

## Accessibility notes (carried over and extended)
Skip link that leaves the address alone, a labelled results region, a short `role="status"` announcement per query (instead of a live-region result card), focus moved to the new content after every press, status always carried by icon and text as well as colour, and tables that scroll inside their own named, focusable wrapper. Open: a real screen-reader pass, and browser zoom and text-spacing overrides on real devices.
