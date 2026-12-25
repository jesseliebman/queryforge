# QueryForge v2: Acceptance Criteria

Written before implementation (2026-12-21). Scenario: **Moosetail Media**, a fictional media company with a cartoon, a movie and a game (first written for a language-learning subscription, moved on 2026-12-22). All data is synthetic and seeded. Nothing comes from an employer.

**Product statement.** A growth manager asks an ambiguous question in plain words. QueryForge makes them choose an explicit governed definition, validates the analysis, and returns a decision-oriented answer: what the data establishes, what it does not, which decision it informs, and what evidence would improve that decision. Every answer can be exported as an audit record that reproduces it.

**Scope 1 limits (stated in the UI).** Rule-based planner, no LLM, no backend. One dataset. Questions outside the registry are refused or clarified, never guessed.

Test column: `U` unit, `I` integration, `E` real-browser end-to-end (Playwright, Chrome), `A` axe accessibility, `M` manual check recorded in `docs/VERIFICATION.md`.

## A. Registry and player metrics
| ID | Criterion | Test |
|---|---|---|
| AC-01 | Registry defines at least 10 metrics with id, label, description, owner, status, definition, allowed dimensions, synonyms, caveats, and decision fields (`informs`, `limits`, `evidenceNeeded`) | U |
| AC-02 | Registry loading rejects duplicates, unknown dimensions, ratios with missing components, ratios on dimensions a component lacks, and concepts that reference missing metrics | U |
| AC-03 | At least one metric is `draft`; drafts (including via components) are blocked by default and allowed only with an explicit override that adds a warning | U |
| AC-04 | Day-30 active, day-90 active, and paid-at-day-90 retention are each defined once, as ratios of counts of players old enough to measure | U |
| AC-05 | A paid-at-day-90 metric cannot be cut by plan, and the block message gives the governed reason. Free players may be shown on their own, because that compares nothing across plans. Season Pass players may not | U |
| AC-06 | The UI lists metrics with status, owner, definition, caveats, and generated SQL fragment | M/E |

## B. Synthetic data
| ID | Criterion | Test |
|---|---|---|
| AC-07 | Generator is deterministic: same seed gives identical rows; different seeds differ | U |
| AC-08 | Dataset has 8,000+ players with sign-ups across calendar 2025, 6 channels, 2 plans, 3 platforms, and an as-of date of 2025-12-31 | U |
| AC-09 | Maturity flags are consistent with the as-of date: a player is mature at day N only if signup is at least N days before as-of; active/paid flags are set only for mature players | U |
| AC-10 | Data is visibly synthetic: README and UI state it; no real brand or personal data | M/E |

## C. Question clarification
| ID | Criterion | Test |
|---|---|---|
| AC-11 | An ambiguous concept ("stick around", "stay", "retained", "retention", "churn-free") with no explicit definition returns a clarification, not a result | U/E |
| AC-12 | A clarification offers at least three governed definitions from the registry (day-30 active, day-90 active, paid at day 90), each with a plain-language description and caveat | U/E |
| AC-13 | No definition is pre-selected, and no analysis runs until the visitor chooses one | E |
| AC-14 | Choosing a definition produces a normal result; the chosen definition and the options offered are recorded in the interpretation and the audit record | U/E |
| AC-15 | A question naming an explicit definition ("day 90 retention") skips clarification | U |
| AC-16 | The clarification is operable by keyboard alone and announced to assistive technology | E/A |

## D. Validation (existing behavior preserved)
| ID | Criterion | Test |
|---|---|---|
| AC-17 | Pre-execution checks V001-V008 behave as before: empty, unknown metric, unknown dimension, disallowed dimension, invalid filter, more than 2 dimensions, draft block, draft override | U |
| AC-18 | Reconciliation (V101): grouped totals of additive metrics equal an independently computed ungrouped total; a forced mismatch fails | U |
| AC-19 | Small-sample warning (V102) uses the number of players actually measured (not rows scanned) and flags groups under 30 | U |
| AC-20 | Empty-result warning (V103) | U |
| AC-21 | Ratios are computed from summed components per group, never averaged; a test shows the two differ on this data | U |
| AC-22 | Results, SQL and lineage derive only from registry definitions | U |

## E. Cohort comparability checks
| ID | Criterion | Test |
|---|---|---|
| AC-23 | Cohort maturity (V201): retention metrics count only players old enough; the result states how many were excluded and why | U/E |
| AC-24 | A query whose selected players are all too recent returns n/a with a warning, not 0% | U |
| AC-25 | Composition check (V202): when comparing groups, warns if a group's mix of sign-up quarter or plan differs from the overall mix by more than 15 percentage points (skipping any covariate being grouped or filtered on), naming the group and the difference | U |
| AC-26 | Ratio results show a 95% range (Wilson interval) computed from the component counts | U |

## F. Decision-oriented reporting
| ID | Criterion | Test |
|---|---|---|
| AC-27 | Every executed result has a decision brief with four labelled parts: what the data establishes, what it does not establish, which decision it can inform, what additional evidence would improve that decision | U/E |
| AC-28 | "Establishes" statements cite numbers and sample sizes taken from the result, and never rank groups with fewer than 30 measured players | U |
| AC-29 | "Does not establish" is built from metric limits plus the checks that fired (thin groups, excluded recent players, composition differences, association not cause) | U |
| AC-30 | Retention results carry an explicit caution that retention alone does not justify reallocating acquisition budget, and name the evidence needed (cost per acquired player, payback) | U/E |
| AC-31 | Blocked and refused outcomes explain why and what to do next | U/E |

## G. Causal questions
| ID | Criterion | Test |
|---|---|---|
| AC-32 | A causal question ("did X cause Y", "because of", "impact of") returns a four-part response: what we know, what we don't know, what would establish causality, what we can examine now. The screen says it short, as clues, what would settle it and what we don't know. The record has it in full | U/E |
| AC-33 | "What we know" and each "what we can examine now" item are computed with the governed engine over the data (before/after levels, other channels over the same period, pass mix, downstream retention), not written as static text | U |
| AC-34 | The response never states or implies that the promotion caused the change | U |
| AC-35 | A causal question with no identifiable period or metric is refused with guidance, not guessed | U |

## H. Audit export
| ID | Criterion | Test |
|---|---|---|
| AC-36 | Each executed result offers audit export as JSON and as readable Markdown | E |
| AC-37 | The record contains: question, clarification (options and choice), interpretation and assumptions, spec, SQL, lineage and definitions, per-row calculations (numerator, denominator, range), checks, decision brief, limitations, planner label, and data provenance (dataset, seed, row count, as-of date, registry fingerprint) | U/E |
| AC-38 | Replaying a record against the regenerated data reproduces the same result; a tampered record is detected | U |
| AC-39 | Causal responses are exportable the same way | U/E |

## I. Planner (rule-based, accurately labeled)
| ID | Criterion | Test |
|---|---|---|
| AC-40 | Rule-based planner maps plain questions to a spec using registry synonyms; it is labeled "rule-based, no LLM" in the UI, README and audit record | U/M |
| AC-41 | Undefined terms (LTV, CAC, conversion, revenue, churn rate) are refused with suggestions, not guessed | U |
| AC-42 | Planner output passes through the same validation as manual queries; the planner never sets the draft override | U |
| AC-43 | The planner interface remains swappable; output (spec) is data, never SQL text | U |

## J. Examples and the portfolio promise
| ID | Criterion | Test |
|---|---|---|
| AC-44 | Every advertised example question runs in the deployed build and behaves as documented (clarify, clean, warning, blocked, draft override, causal, refused) | U/E |
| AC-45 | At least 8 examples, covering each outcome type above | U |

## K. Complete visitor journey
| ID | Criterion | Test |
|---|---|---|
| AC-46 | In a real browser: ask the ambiguous retention question, see the clarification, choose "active at day 90", see the result with checks, read the decision brief (four parts), download the audit record, and confirm the record's numbers match the screen | E |
| AC-47 | The same journey is completable with the keyboard only | E |

## L. Quality and engineering
| ID | Criterion | Test |
|---|---|---|
| AC-48 | Zero axe violations (WCAG 2.x A/AA and best practices) in every state, including clarification, decision brief, causal response, and audit controls; contrast checked in real Chrome | A/E |
| AC-49 | No horizontal overflow at 320 and 375 px; works at 1280 px | E |
| AC-50 | User text is never injected as HTML; no network requests and no storage during use | U/E |
| AC-51 | `npm test`, `npm run typecheck`, `npm run build`, `npm run e2e` all pass; CI runs them | CI |
| AC-52 | README, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, `docs/VERIFICATION.md` updated; real vs simulated stated plainly | M |

## M. Executive-first presentation (added after hands-on review; source: the owner's review brief)
Principle: the amount of detail follows the reader's intent. Level 1 is the answer, Level 2 is context a reader needs before acting, Level 3 is evidence and reproducibility. Every calculation, warning, validation rule and audit capability above is preserved. The earlier all-in-one layout stays available as a comparison view.

| ID | Criterion | Test |
|---|---|---|
| AC-53 | Level 1 shows one finding, the two numbers that matter, and a visible "Result with caution" or "Trusted result" status, with no scrolling past process detail | U/E |
| AC-54 | Level 1 states the single most consequential limitation in one sentence. The next decision is in the working | U/E |
| AC-55 | Measurement, comparability and decision readiness are shown separately, in the working; there is no single confidence score and the phrase "high confidence" does not appear | U/E |
| AC-56 | Level 2 shows each relevant caution (cohort maturity, comparability, sample size, causality, decision readiness) as a plain-language line, one press under a visible count of cautions, with the reason it matters behind an expander. The status "Result with caution" and the main limit are always on the answer | U/E |
| AC-57 | Groups with too few players measured appear on the chart, marked, and are never ranked or named in the headline | U/E |
| AC-58 | Level 3 holds the result table, interpretation, governed definitions, method, cohort composition, validation checks, SQL and audit export, and is closed until opened; the four-part decision brief still exists and is kept in the audit record | U/E |
| AC-59 | Cohort composition is computed from the players actually measured | U |
| AC-60 | Causal answers lead with what changed and "not why", plus the audit still replays | U/E |
| AC-61 | Every answer passes axe (including contrast) and reflows at 320 px with everything open. There is one layout, with no switch between views | A/E |
| AC-62 | The audit record still reproduces the displayed numbers | E |
| AC-63 | A comparison between two groups is shown as people out of ten with the exact rounded rate beside them | U/E |
| AC-64 | The comparison is told as And / But / So, and states whether the gap survives among Free and Season Pass players separately, computed through the governed engine | U/E |
| AC-65 | Next steps are in proportion to the evidence: economics, then cohort refresh, then an evaluation; no budget test is proposed before economics | U/E |
| AC-66 | The visual in the middle follows the question (people, bars over time, timeline, numbers, blocked cut); counts get no people and no compare-only story | U/E |
| AC-67 | A too-early result says when it can first and fully be measured, and is n/a, not 0% | U/E |
| AC-69 | Every answer, including a causal one, uses the same frame in the same order: finding, visual, And / But / So, then one fold holding what holds up, what's unknown, three steps and the rows of working. A causal answer holds four clues and what would settle it in place of the takeaways and steps. A question that is refused or blocked has no answer to frame, so it follows AC-86 instead | U/E |
| AC-68 | A gap inside sampling noise is called too close to call, not a leader | U |

## N. Questions nobody scripted (added in release review)
Found by asking about 40 questions outside the advertised examples. Each one used to return a confident answer to a slightly different question.

| ID | Criterion | Test |
|---|---|---|
| AC-70 | A cut, filter or year the data does not have (country, Germany, 2024, an unknown channel) is refused by name. It is never dropped in favour of a wider number | U/E |
| AC-71 | Naming two groups compares them; a value already fixed by a filter is not also a grouping | U |
| AC-72 | "Why did..." is a causal question. The answer keeps four things apart: the counted change; whether it is more than chance usually makes (counts treated as Poisson: past 1.96 wobbles it is, and up to 3 it is worded softly); whether the month is a new high or low, or back within 10% of the average before the month it moved from; and that the cause is unknown. The second is asked of every month, not only records. With fewer than three earlier months, no record, average or normal range is claimed. Nothing is called "real" | U/E |
| AC-73 | No month is named the leader when ranges overlap; pass mix is not blamed without evidence; a single rate from under 30 players is not the headline | U |

## O. The question asked is the question answered (added after owner feedback)

| ID | Criterion | Test |
|---|---|---|
| AC-74 | A question about the lowest, fewest or worst leads with the lowest group in the headline, picture, chart order and SQL. Exact counts rank every group, however small; rates still leave out groups under 30 | U/E |
| AC-75 | Everyday names ("the cartoon", "iPhone", "paid social") and phrasings ("retains best", "keep playing", "last month", "January to March") resolve to the governed value, and the reading is listed under the evidence | U |
| AC-76 | A word the planner cannot act on stops the question and is named, with or without a preposition. It is never skipped | U |
| AC-77 | Exclusions, shares of a count, month and quarter together, and "the lowest" with nothing to rank are refused with what would work instead | U |
| AC-78 | A first-time visitor can finish the path by pressing one blue button at a time, without scrolling back up. The second question is always the other meaning of the first (AC-85) | E |
| AC-79 | Pressing any control on the opening screen changes something visible where it was pressed. "Get an answer" with an empty box runs the example shown in it | E |
| AC-80 | One thing at a time: the opening questions step aside for the answer, and "Start over" or the browser's Back brings them back. There is no tour. Nothing is stored | E |
| AC-81 | A result that leaves out more than half of its players for being too new is "Result with caution", never "Trusted result", and its headline sentence says how many are missing | U |
| AC-82 | When more than two groups are too new to read, the sentence counts them instead of listing them | U |
| AC-83 | A cause question the data cannot take names what was asked and offers questions that work | U/E |
| AC-84 | No answer scrolls sideways at 320px or 375px, with every panel open | E |

## P. The meaning decides the winner, and every screen has an address (added 2026-12-24)

| ID | Criterion | Test |
|---|---|---|
| AC-85 | After an answer about who stays, by channel, the blue button asks the other meaning (playing leads to paying, paying to playing, 30 days to paying). The next screen shows the leader under each meaning, side by side, under both. Every number comes from the engine, nothing is claimed if the leader does not change, and the page says which single result the evidence and audit record cover | U/E |
| AC-86 | A question that is refused gives one plain sentence naming the word it stopped at, and two or three questions that run. A blocked cut or draft keeps its governed reason and its own button. Neither shows an evidence button, And / But / So, or advice to define, certify or register anything | U/E |
| AC-87 | Each question, chosen meaning and result has its own address, held only after the "#". Back, Forward, reload and a copied link all show the same thing. A damaged or unknown address opens the start screen. Focus moves to the new content after every press, and the skip link leaves the address alone | U/E |
| AC-88 | The first layer uses everyday names. Registry names stay in the evidence and the audit record. No gap is called more certain than the method note allows | U/E |
| AC-89 | At 345px, opening the evidence adds at most 1,500px, and each caution is said once before anything else is opened. Everything else is still there, one press further in | E |
| AC-90 | At 345x740 the opening shows one blue button, a control at least 44px tall for your own question, and one link to the case study, in the line that says whose demo it is (AC-95) | E |
| AC-91 | "Who is worth paying for?" is refused, naming cost as what is missing. No opening text promises worth, value or return | U/E |
| AC-92 | A shared link has a picture, a title and a description that are true of the app, and the tab has an icon | U |
| AC-93 | Every answer with evidence has a "See the SQL" row, first in a list of rows that open one at a time. One press shows every query, with nothing else to open and no sideways scrolling | E |
| AC-94 | From the reversal, one press on "Take out the prepaid passes" shows who still pays among free players: every channel, with counts and ranges, and small channels marked "Too few". It says a prepaid pass counts as paying even for someone who has quit. It is offered only if the result really turns round with the two ranges clear of each other. The evidence says the result was built into the made-up data | U/E |
| AC-95 | Every screen, including one opened from a shared link, says whose demo this is, what it shows and how it was made, linking to the case study. At 345 and 390px it shows without scrolling, takes at most two lines at 320, 345, 375 and 390px, and leaves the first button on screen | E |
| AC-96 | "Result with caution" is followed by one sentence naming the caution that matters most. Refusals and example notes use no inside terms | U/E |
| AC-97 | The next question comes straight after the answer, before the evidence. At 390x844 it is on screen without scrolling on the first result and on the reversal | E |
| AC-98 | "Did they stick around?" says "Too few players to tell." when either month has fewer than 30 players measured. A group is called the only one with enough players only when it is | U/E |
| AC-99 | "Did different people join?" and "Did they stick around?" follow the rule sign-ups follow (AC-72). A gap within chance is never given as a change: it reads "about the same", or "The gap could be chance." when it looks wide. Up to 3 wobbles it says "Probably". With fewer than 30 players in either month, both say "Too few players to tell." | U/E |
| AC-100 | "Did other channels move too?" follows the same rule. It says they moved only when that is more than chance, and "Just" one channel only when that channel moved more than chance and by more than the others. With fewer than 30 players in any of the four counts, it says "Too few players to tell." | U/E |

## Q. Pictures that end in a decision

| ID | Criterion | Test |
|---|---|---|
| AC-101 | A "why" answer asks "Is this month unusual?" and shows all 12 months, each against the range chance allows from the month before. A month is labelled exactly when AC-72 calls its move more than chance: "Well" above or below when clear, "Just" when slight. The answer is "Yes. Look into it.", "Maybe. It's only a hint." or "No. Leave it." January has no range. The bar is named as normal monthly ups and downs, not as a normal range for the year (AC-72). Labels and shapes carry the meaning without colour, every value is text, and there is a table | U/E |
| AC-102 | Under the reversal, "Who stays, and who pays?" shows every channel on both measures, with ranges and player counts. Channels under 30 players say "Too few players to compare." with no rate. A switch leaves prepaid passes out, and its paying numbers are the ones in AC-94. A channel is named as most only when its range is clear of every other one. It ends with which measure to choose, and why. The switch is in the address without adding a step to Back, and it follows the next question (AC-97) | U/E |
| AC-103 | Under an answer about who stays or pays, by channel, "What would a player have to cost?" lets the visitor type a cost per player for each channel. Boxes start empty, no example cost is shown as a fact, and the page says the data has none. It shows the cost per player kept with its range, and the cost under which each channel would win. It also says that cheapest isn't always worth it, because the data can't say what players bring in. A winner is named, as "Your numbers", only when its range is clear of every other one. Zero works, blank is left out, and anything unclear, negative or over $1,000,000 gets a message, not a guess. Channels under 30 players get no box. Typed costs are never put in the address, the record or storage | U/E |

## Out of scope for this phase
LLM planner, backend or API keys, multiple datasets, joins, user-written SQL, authentication, saved dashboards, cost/payback metrics, real statistical causal inference.

## Sign-off rule
A criterion is met only with a passing test or a recorded manual check. The rebuild is complete only when AC-46 (full journey in a real browser) passes.
