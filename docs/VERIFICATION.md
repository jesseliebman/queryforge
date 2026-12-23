# Verification Log

Executive-first redesign added 2026-12-21 (AC-53..62); the journey steps below describe the executive view, and the previous layout remains selectable.

Date: 2026-12-21 · Build: v0.2.0 (games-company rebuild, branch `feat/subscription-rebuild`, not yet deployed) · Acceptance criteria were written before implementation: [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md)

## Automated
| Gate | Result |
|---|---|
| `npm test` | 102 tests passing: 78 core, audit and executive summary (`tests/core.test.ts`) and 24 accessibility (`tests/a11y.test.ts`, axe over every UI state in both views) |
| `npm run e2e` | 46 real-browser tests (Playwright driving Chrome against the production build) passing locally |
| `npm run typecheck` | clean (`strict`, `noUncheckedIndexedAccess`) |
| `npm run build` | succeeds |
| Mutation check | Lightening the muted text colour made the contrast E2E fail (`color-contrast` on three elements); reverted |

## The complete journey (AC-46), in a real browser
`e2e/queryforge.spec.ts` "ambiguous question → definition → validated result → decision brief → audit export that matches the screen":
1. Types the ambiguous question and asks. 2. Sees the clarification with three unchecked options and a disabled button, and no table. 3. Chooses "Day-90 retention (active)"; focus moves to Results. 4. Sees "Result with caution" with the recent-players, uneven-mix and small-sample checks. 5. Sees all four parts of the decision brief, the "does not justify reallocating acquisition budget" caution, and the thin Podcast channel named but not ranked. 6. Downloads the JSON audit record and confirms the clarification, planner label, SQL, and that the top row's channel, rate and sample size equal what the table shows. 7. Downloads the Markdown version and confirms it contains the same numerator / denominator.
A second test completes the same journey with the keyboard alone (Tab, Arrow, Enter; the download is reached by Tab).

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
| AC-48 | Met | axe in jsdom (21 states) and in real Chrome with contrast enabled, across every example, the clarification (radio checked), the chosen result and the draft override |
| AC-49 | Met | E2E: no horizontal page scroll at 320 and 375 px across every example, including the chosen result |
| AC-50 | Met | E2E: no external requests, nothing stored; `<img onerror>` typed into the box renders as text |
| AC-53..69 | Met | executive summary unit tests; E2E journey asserts the headline, numbers, caution sentence, indicators, visible Level 2 lines, closed evidence, the previous layout's four-part brief, and the audit matching the screen; axe with contrast in both views with everything open; reflow at 320 px with evidence open |
| AC-70..73 | Met | unit tests for each unscripted-question defect, plus an E2E check that "retention by country" is refused by name with no number shown |
| AC-74..77 | Met | regression tests for lowest and fewest, everyday names, unknown words with and without prepositions, and each refusal; E2E runs the lowest-retention example |
| AC-78..79 | Met | E2E at 1280px and 390px: the three questions run on yellow buttons alone and each result is in view; "Get an answer" works with an empty box; opening More brings it into view |
| AC-80 | Met | E2E at 1280, 375 and 320px: the page opens without the tour; each of the three stops is highlighted and not covered, axe is clean at every stop; Back, Skip, Escape and Replay work by keyboard; the visitor's answer is still there afterwards |
| AC-81..84 | Met | unit tests for the caution label, the counted groups and the cause wording; E2E for the cause answer and for reflow with every panel open. See [RELEASE_READINESS.md](RELEASE_READINESS.md) |
| AC-51 | Met locally | typecheck, unit, build, E2E pass; CI to confirm on the pull request |
| AC-52 | Met | README, ARCHITECTURE, DECISIONS (ADR-012..018) and this log updated |

## Still to do before merge
Product acceptance by the owner, and an unprompted run-through by Jean (can they say the finding, the caveat and the next decision after ten seconds?). Neither can be automated.

## What is real and what is not
Real and tested: the registry, validation, reconciliation, maturity and mix checks, Wilson ranges, decision brief, causal examinations, audit export and replay. Not real: the language understanding is a rule-based planner with a fixed vocabulary (no LLM); the SQL is generated for display and the engine runs in memory; the data is synthetic; causal questions are examined descriptively, not estimated.

## Release review (2026-12-22)
About 40 questions outside the advertised examples were run through the planner and engine. Several returned a confident answer to a different question, and are fixed: unknown cuts, filters and years were silently dropped ("by country" returned the overall rate, marked trusted); two named groups were pooled into one number; "why did" questions were answered as counts; ordinary months were called a real change; pass mix was blamed without evidence; a month was named the leader on 47 players with overlapping ranges.

A second pass the same day asked 44 more. It fixed the four that remained: "lowest" headlined the highest; "retains best" was refused; a word without a preposition was ignored; and "excluding" or "not" was ignored, which reversed the question.

## Known gaps
- The planner stops at words it does not know, so some harmless wordings are refused. The refusal names the word.
- It cannot leave a group out ("excluding ads"), rank past first or last ("second lowest", "top 3"), or work out averages and shares. It says so instead of trying.
- E2E runs in Chrome only, not Firefox or Safari, and at two phone widths rather than on real devices.
- No testing with a real screen reader (NVDA, JAWS, VoiceOver); announcements are verified as DOM text in a live region and by focus behaviour.
- The planner understands a fixed set of phrasings; a differently worded question may be refused. Where a question names two things at once, clarification replaces the metric list with the chosen definition.
- Day-90 retention does not yet include the November promotion cohort, which will not be old enough to measure until late January; the brief and the causal response say so.
- The bar chart is a simple HTML list for the first metric only and is `aria-hidden`; the table is the accessible source of truth.
- Cost per acquired player and payback are not in the dataset, so no result here can say whether moving acquisition budget is justified. The brief says so on every retention result.

## Accessibility notes (carried over and extended)
Skip link, labelled results region, a short `role="status"` announcement per query (instead of a live-region result card), focus moved to Results after the draft override and after a definition is chosen, status always carried by icon and text as well as colour, tables scroll inside their own wrapper, and the radio group is a labelled `fieldset` with native radios. Open: real screen-reader pass, browser zoom and text-spacing overrides on real devices.
