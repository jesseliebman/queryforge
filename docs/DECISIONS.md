# Decisions (ADRs)

> ADR-035 replaced the product these decisions were first written for. ADR-001 to ADR-034 describe the earlier "which players stick around" demo. It runs again at `second-version/` (ADR-064). ADR-008 (no framework), ADR-024 (family look) and ADR-031 (a release runs every check) still apply.

## ADR-001: Static, client-side app
- **Options:** (a) Python/FastAPI backend + DB, (b) Node server, (c) static app with in-browser engine.
- **Chosen:** (c).
- **Why:** Free hosting, instant public demo, no secrets, no way to touch external systems. Strongest fit for the IP-safety goal.
- **Cost:** Not a real database; scale is toy-sized. The SQL shown is generated but not executed. Documented honestly in the README and UI.

## ADR-002: Structured query spec, no free-form SQL
- **Why:** Guarantees every number comes from a registry definition. Makes validation total, and makes injection impossible by construction.
- **Cost:** Less flexible than "ask anything". That limitation is the product's point.

## ADR-003: Rule-based planner behind an interface
- **Options:** Call an LLM API; bundle a small model; deterministic rules.
- **Chosen:** Rules, with a `Planner` interface.
- **Why:** A public demo with no key, no cost, no flakiness, and reproducible tests. The trust story (guardrails) is the same either way.
- **Cost:** A fixed vocabulary. The UI states plainly that it is not an LLM, to avoid overclaiming.

## ADR-004: Refuse rather than guess
- Undefined terms ("profit", "margin", ...) and unmatched questions are refused with suggestions. A wrong confident number is worse than no number for a governance product.
- **Cost:** Some answerable questions get refused; the suggestion list mitigates this.

## ADR-005: Draft metrics are blocked, with an explicit override
- Draft status propagates through ratio components. An override exists so the demo shows the control and the warning, but it is never set by the planner.

## ADR-006: Ratios are computed from summed components
- Averaging per-group ratios is a classic reporting error. Ratio metrics reference component metrics and are evaluated as total/total. A test proves the difference on this data.

## ADR-007: Reconciliation uses an independent path
- The ungrouped total is computed in a separate accumulation from the grouped path, so the check can catch grouping bugs instead of being tautological. Honest limitation: it shares the same per-row contribution function, so a wrong metric definition would not be caught here (that is what the hand-computed-total tests are for).

## ADR-008: Vanilla TypeScript UI, no framework
- Small surface, tiny bundle (about 10 kB gzipped JS), few dependencies, easy to audit. DOM built with a helper that uses `textContent` only.
- **Cost:** Manual rendering code; would revisit with React if the UI grows.

## ADR-009: Amounts stored as dollars (floats) with a tolerance
- Cents-as-integers would be exact but complicates display and SQL. Reconciliation uses a 1-cent / 1e-9 relative tolerance.

## ADR-010: Small-sample threshold of 30
- A conventional rule of thumb, not a statistical guarantee. Rows under it are flagged, not hidden.

## ADR: End-to-end tests drive the installed Chrome against the production build
- Rejected: downloading Playwright's bundled browsers (large; Chrome is already on developers' machines and CI runners) and testing the dev server (visitors get the built artifact). Real Chrome gives colour contrast and layout, which jsdom cannot. Chrome is still the default. Firefox and WebKit run in CI (ADR-031).

## ADR-012: Subscription dataset replaces the retail orders table
- A visitor-facing demo has to ask the questions a growth manager really asks. The retail orders table had no players, sign-ups, retention or promotions, so the questions the product claims to answer could not run. Rebuilt on a synthetic subscription business (since replaced by Moosetail Media, ADR-023), with the existing validation and reconciliation behavior preserved and re-tested.
- **Cost:** The old orders examples and tests are gone. The engine was generalized from `OrderRow` to generic rows with multi-condition counts.

## ADR-013: The visitor chooses the definition (clarification, not guessing)
- "Stick around" maps to three governed metrics; none is preselected; nothing runs until one is chosen. A planner that silently picked "day 90" would produce a confident answer to a question the visitor may not have asked.
- **Cost:** An extra step. The rule-based planner clarifies on trigger words ("stick around", "stay", "retention"); explicit definitions ("day 90 retention") skip it.

## ADR-014: Immature players are excluded, not counted as inactive
- Retention is a ratio of players old enough to measure. The draft metric "Day-90 activity rate, all sign-ups" counts recent players as inactive and exists to show why it is blocked. V201 reports how many players were excluded; when none are old enough, the value is n/a, never 0%.

## ADR-015: Decision brief is generated from registry fields plus the checks that fired
- Each metric declares what decision it informs, what it cannot establish, the evidence needed and any caution. The brief adds numbers and sample sizes from the result and the warnings that fired, and never ranks groups under 30 measured players. Retention metrics carry "retention alone does not justify reallocating acquisition budget" because this dataset has no cost or payback.

## ADR-016: Causal questions get a structured response, not a refusal
- A bare "I can't say that" ends the conversation. The response gives what we know, what we don't, what would establish causality, and what can be examined now. The examinations run through the governed engine, and the text is tested not to assert a cause. This is descriptive, not causal inference.

## ADR-017: Audit records are replayable and tamper-evident
- The record stores the spec, SQL, per-row numerators and denominators, checks, brief, limits and provenance (seed, generator version, row count, as-of date, registry fingerprint). `replayAudit` regenerates the data and compares; a changed number or registry is detected.
- **Honest limit:** the data is synthetic and regenerable, so replay works. With a real database, provenance would need a data snapshot id instead of a seed.

## ADR-018: No LLM and no backend in this phase
- Rule-based planner, labeled as such everywhere. An LLM would not make arbitrary questions answerable without supported metrics and safe query construction, and a static public demo cannot hold an API key. The `Planner` seam is preserved.

## ADR-019: Executive-first results with progressive disclosure
- A technically complete result read like a diagnostic. Detail now follows the reader's intent: Level 1 answer (finding, two numbers, a visible caution status, the single most consequential limitation, the next decision), Level 2 context (each caution as a visible line, the reason behind an expander), Level 3 evidence (table, definitions, method, cohort composition, checks, SQL, audit).
- **No single confidence score.** Measurement (how precisely the rate is estimated), comparability (are the groups like for like) and decision readiness (is the evidence enough to act) are shown separately, because confidence in a rate is not confidence in a business decision. "High confidence" is never used.
- **Critical limits are never hidden behind an interaction.** Only the explanations are collapsible.
- The earlier layout is kept as a "Full detail (previous layout)" view, selectable in the UI or with `?view=classic`, so the two can be compared.
- **Cost:** two layouts to maintain. Intended to be temporary.

## ADR-020: The presentation follows the question
- The earlier executive layout still read like a diagnostic. Communication principles (one clear thing, two kinds of takeaway, three steps; and / but / so; people before percentages; synthesis across dimensions) now drive the result, but as a discipline, not a template.
- `buildExecutive` classifies each result (`compare`, `single`, `count`, `time`, `early`, plus causal, blocked and refused in the UI) and each kind has its own form. A comparison uses people out of ten, a story line, a keep/open pair and three steps. A too-early result shows a timeline to the first valid date. A blocked cut says why and offers the nearest cut that can run. Counts get a plain chart and no story.
- **Symphony:** the "what holds up" card is computed by re-running the same governed query across plan (channel x plan), not asserted.
- **Proportionate steps** live in the registry (`nextSteps`, `story`) beside each metric, so wording is governed with the metric. No step proposes a budget test before acquisition economics exist.
- **One frame, one visual that varies.** A first version let the whole layout vary by question, so the second and third questions felt like different products. Every result now shares one frame: finding, visual, And / But / So, two takeaway cards, three steps, "See the evidence behind this answer". Only the visual changes. Causal, blocked and refused answers have their own frame content (`causal.ts`, `frame.ts`), written in the same voice.
- Rates are rounded on the answer and exact in the table and the audit record.
- **Cost:** presentation logic grows by one form per kind. The shared machinery (metrics, validation, calculations, audit) is unchanged.

## ADR-021: Refuse what was asked for and is not there
- The planner matched the words it knew and ignored the rest, so "retention by country" returned the overall rate with a "Trusted result" label. A right number for the wrong question is the failure this product exists to prevent.
- After matching, the planner looks for an unrecognized word after "by", "for", "in" and similar, for a short list of cuts the data lacks, and for years other than 2025. If it finds one it refuses and names the word.
- **Tradeoff:** it will sometimes refuse a harmless phrasing. That costs a rewording; the alternative costs a wrong decision.

## ADR-022: Every word counts, or the question stops
- ADR-021 checked words after "by", "for" and "in", plus a short list of missing cuts. "Day 90 retention Germany" still returned the overall rate, and "excluding Social Ads" returned Social Ads alone. Both are confident answers to a different question.
- Now every word must be one the planner acts on or one on a short list that changes nothing ("the", "show me", "players"). Anything else stops the question and is named in the refusal.
- "Lowest", "fewest" and "worst" set `rank: "lowest"` on the query spec, so the headline, picture, chart, SQL and audit record all agree.
- **Tradeoff:** more refusals of harmless wording. A refusal costs a rewording. The skipped word costs a wrong decision.

## ADR-023: A game fed by a show, a movie and ads
- The subscription company was a tidy example from a business the owner has not worked in. The scenario is now a fictional media company whose cartoon, movie trailer, ads and friends all send players to one game, and the question is which of them send players who stay.
- The engine, checks and seeded patterns are unchanged. Channel, player type and platform names, wording and the share of free players who pay were changed.
- Names, numbers and patterns are invented. Nothing comes from an employer.

## ADR-024: One family look across the portfolio
- The three apps and the portfolio share a typeface (Overpass, with Source Serif italic for quiet lines), ink, bone and yellow, and the same header. Each app keeps one colour of its own; QueryForge's is blue. A visitor should know it is one person's work and still know which app they are in.

## ADR-025: "Trusted" needs most of the players
- "Day 90 retention in Q4" was marked trusted while leaving out 98% of the players it was about, because every counted player was counted correctly. V201 now warns when more than half are too new. The calculation has not changed, only what the result is called.
- **Cost:** 50% is a judgment, not a statistical threshold. It is one constant, `MOSTLY_NEW`.

## ADR-026: The tour is optional
- The page used to open on a tour. The first reviewer closed it and still did not know what to press, so the labels carry the meaning now and the tour waits to be asked for.
- Taken out of the "what do you mean?" choices: the metric's registry name in brackets. It repeated the plain wording in jargon. The name is still on the answer, the evidence and the audit record.

## ADR-027: One thing on the screen at a time
- The answer sat under the opening questions, with two takeaways, three steps and the evidence stacked below it: 4.9 screens on a phone. Now the questions step aside, and everything behind the answer is in one fold: 2.3 screens.
- Typing your own question, the other examples, the query builder and the definitions are together under "Ask your own question".
- Removed: the tour (this replaces ADR-026) and the switch to the previous layout. The four-part brief is still in the audit record. Cost: nobody can compare the two layouts any more.

## ADR-028: The path shows the winner changing
- The definition choice is the point of the app, but one choice shows one answer. The second question on the path is now the other meaning, and its screen puts the leader under each meaning side by side.
- The two channels are found by the engine, not named in the code. If the same channel led both ways, the comparison would not appear.
- The evidence and the audit record still cover one result, and say so. Rejected: putting both results in one record, which would change what a record is and how it replays.
- **Cost:** a question typed with exactly the same words as a path question gets the comparison too.

## ADR-029: The address is the state
- The question, the chosen meaning, and any "run it without" or draft choice are in the part of the address after "#", which browsers don't send to a server. No cookies or storage.
- An address can only ask for what the app would have offered. It can't drop a cut the registry allows, so a link can't quietly show a wider number than its question.
- **Cost:** a typed question is readable by anyone who gets the link. The footer says so.
- The in-page button is called "Start over", because it goes to the start. "Back" is the browser's.

## ADR-030: A refusal is one sentence and questions that work
- Refusals used the same frame as answers, with an evidence button and steps such as "add it to the registry", which a visitor can't do. This narrows AC-69 to answers.
- What gets refused has not changed. "Top 3" and two retention days in one question are still refused, with the nearest question that works, because a parser that guesses gives confident wrong answers.

## ADR-031: A release runs every check
- The deploy workflow runs the type check, unit tests, build and browser tests, then uploads the same `dist/` the browser tests used.
- Firefox and WebKit run in their own workflow. A failure is visible there but is not a required check.

## ADR-032: Size, record and cause are separate statements
- "The change is real" used to mean "outside the range so far". A small dip to a new low was real, and a 37% fall that landed inside the range was not unusual. `causal.ts` now asks every month whether the move is more than chance usually makes, and reports a record separately.
- The wobble is the square root of the two counts added together. It treats sign-ups as independent, so it is the least wobble to expect. Moves between 1.96 and 3 wobbles are worded as a hint. The 3, the 10% for "back near the average" and the three earlier months are judgments, each one constant.
- The average for "back near" leaves out the month before, so a spike doesn't raise the level it is judged against.
- The two clues about shares, who joined and who stuck around, use the same two lines (1.96 and 3) on the gap between two shares. They used to call any gap past 10 or 5 points a change, however few players were behind it.
- "Did other channels move too?" uses the lines twice: on the other channels' own move, and on the gap between the two rates of change (the log of each ratio). It used to compare percentages alone, so it said "Just Podcast" from three sign-ups while everyone else rose 22%.

## ADR-033: The reversal is explained by taking the passes out
- Social Ads leads on paying because 45% of its players bought a prepaid pass. The third result counts free players only, and TV Show is ahead.
- The registry still blocks comparing paying across player types. It now allows a filter to free players alone (`allowedFilters`), so this result goes through the same checks, SQL and audit record as any other. Rejected: a separate "free players" metric, which would repeat a definition.
- In the generator a free player pays only while still playing, at one rate for every channel. So the result was built in, and the evidence and the record say so.
- **Cost:** the registry fingerprint changed, so audit records saved before this say the registry has changed when replayed.

## ADR-034: The next question comes before the evidence
- On a phone it sat under the evidence button, off the first screen. It moved at every width, so the reading order and the keyboard order stay the same. At the end of the path the evidence comes first and the ways on come last.

## ADR-035: The picture of a year uses the month-before rule
- "Is this unusual?" got a sentence. The picture shows each month against the counts that rule calls ordinary, found by solving the same inequality. `readMonth` in `causal.ts` serves the picture and the written answer, so they can't disagree.
- The bar is "normal monthly ups and downs", not "the normal range". It moves with the month before, so December's bar sits high because November was high. AC-72 also bars a normal range from fewer than three months.
- Rejected: one fixed band across the year. It would need a second rule, and would call some months unusual that the written answer calls ordinary.
- Months run down the page, so every label fits beside its own row at 320px.
- **Cost:** the answer is longer, so on a phone the next question after a "why" is further down.

## ADR-036: Every channel sits under the reversal, not in it
- The reversal shows two channels and must fit a phone with the next button (AC-97). The picture of all six comes after that button and before the evidence.
- Both pictures are plain elements and CSS. No charting library: they add about 2 kB gzipped of script.
- The switch replaces the address instead of adding to history, so Back still leaves the screen in one press.
- **Cost:** the picture uses four queries, and the evidence and the record still cover one result, as ADR-028 says.

## ADR-037: The visitor brings the cost
- Answers ended with "find the cost" and stopped. The data still has none, so the visitor types it, and the app only divides by the share kept that is already on screen. The boxes start empty, because an example would be read as a fact.
- "Wins under" uses the ends of the likely ranges, the rule every other lead uses. So a channel can look cheaper and still be too close to call, and typing one cent under the limit always makes it win.
- Typed costs may be somebody's real ones. They are an exception to ADR-029: not in the address, so a reload or a shared link starts empty.
- **Cost:** cheapest per player kept isn't the same as worth it. What a player brings in is still unknown, and the page says so.

## Later list
LLM planner; multiple datasets and a real dataset-selection step; cost and payback metrics; real SQL engine (e.g. DuckDB-WASM); saved views; multi-table joins; user-defined metrics.

## The working is a list of rows, with the SQL first

"The working" was one fold holding eleven sections, and the SQL for a why question sat behind four small links near the bottom. A visitor opened it and didn't find the SQL. It's now a short list of rows, each named for what it holds, opened one at a time. The long wording for a why question is in the saved record only, because the clues already say it.

## ADR-035: The demo shows the process, not one check inside it
- The earlier demo was about choosing a definition for "stick around". The capability it stands for is wider: fit separate sources together, say what can't be connected, hand over queries, check what comes back, and report it. This demo walks through that whole path.
- **Cost:** the old demo, its engine and its tests are gone from the app. Old links open the first step.

## ADR-036: Connections are worked out from the columns
- Each column says what it identifies. A shared id (visitor, click, subscriber) joins. A shared group (day, store, campaign) only lines up in total. A refused question names the fields it needs, and a test checks they really are missing.
- **Limit:** the explanations beside each link are written by hand.

## ADR-037: A real database for the SQL tool
- sql.js (SQLite in WebAssembly) runs whatever is in the box, so the SQL shown is the SQL that runs. It loads from this site, only when first needed. This reverses the "generated but not executed" cost in ADR-001.
- **Cost:** about 330 kB more to download, compressed, at the Run step.

## ADR-038: The run stamp comes from the queries
- The run id is a hash of the queries and settings. Any change gives a new id, so an old download is refused. The same run always has the same id, so a shared report link can be rebuilt.
- **Limit:** in real use the data also changes between pulls, so a real run id would need a time in it.

## ADR-039: A failed check stops the report
- There is no "run it anyway". A small group is a warning and shows on the report.

## ADR-040: Every number comes from the ledger
- The report and the email ask the ledger for numbers by name, and a missing name is an error. The email box flags any number that isn't in the ledger.
- **Limit:** it can tell that a number exists in the report, not that it is used for the right thing.

## ADR-041: The person picks what matters
- No email is drafted until someone chooses what it should lead with, and nothing is sent. The drafts are prepared ahead in a plain, invented voice. They don't use a real person's voice profile.

## ADR-042: The second launch is new content on the same engine
- A launch is one object with its sources, queries, rows, math and words. The connecting, linting, bundling, intake, ledger and email check don't know which launch they're running. The movie was chosen because it looks nothing like the game: different sources, units, joins and report.
- Adding it needed three small shared additions: new kinds of column (trailer, seller, region), a shared file for counts, shares and rates, and a separate scale for each chart when the units differ.

## ADR-043: "About the same" is an answer
- Weeks within 10% of each other are called the same, and the draft says no change is needed. The 10% is a judgment, held in one constant.

## ADR-044: Five levels of text, and one press for the rest
- Nearly all the text was between 15 and 18 pixels in one typeface, so nothing said what to read first. Now there are five levels that look different: the finding, the one line to remember (blue serif italic), section headings, reading text, and quiet notes (gray serif italic). This is the portfolio's own type system, which the rebuild had skipped.
- On the report, what it can't tell you comes straight after the main picture. The other findings are headings in a list, and each table opens under its own finding. A section somebody just asked for starts open.
- **Cost:** the supporting numbers are one press further away.

## ADR-045: The second launch shows a different job, not a different subject
- The movie ran the same report on new nouns. The partner pilot replaces it, because what changes in real work is where the data comes from and who reads the result. ADR-042 and ADR-043 still hold for how a launch is built. The movie is in the git history.

## ADR-046: Files somebody sends are checked like query results
- They have no run stamp, so they are known by the title inside, then checked on what a person would check: the columns, every day, and the file's own total.
- The PDF is a real one, written and read by about 50 lines. Rejected: a PDF library, which would add far more than the whole app to read one known layout.
- **Limit:** a compressed PDF, or one laid out differently, isn't recognized. The page treats it as a stranger's file.

## ADR-047: Inside-only follows the number, not the page
- A source is marked inside only, and every number made from it inherits that through its own list of sources. The partner's copy, and the words in its email, are checked against that. Leaving a section out by hand would depend on somebody remembering.
- **Limit:** a private number that happens to equal a shareable one passes in free text, because the text alone can't tell them apart.

## ADR-048: A drilldown is a new page for each choice
- Each filter works the numbers out again and makes a new ledger, through the same function as the report. People count once, on their first day, so days add up. What a source can't split says so instead of showing a total that looks filtered.

## ADR-049: By hand first, then a brief
- A one-off report shows whether anyone needs it before a team builds the pipes. The brief is written from the run itself, so it can't describe something else.

## ADR-050: A lead has to be bigger than luck
- The report said "Email does better per click" from 40 against 35 in 100, on 621 and 1,242 clicks. Two sources that were really the same would look that far apart more than 1 time in 20. The rebuild had dropped the chance rule the earlier demo held to (ADR-032). The game's data has changed since. Email now leads 41 to 34, which is more than luck would make, so the report says so.
- `chance.ts` holds one line, 1.96 standard errors, for the picture, the headline, the findings and the email. Shares use Wilson's range and the usual two-share test.
- It is used where the report says one thing does better, or asks what to put more into. "Cometcart gets the most clicks" is a full count of what happened in the window, so it stays as it is.
- Ranges go only on counts where one row is one person or one click. Tickets and pre-orders come in bundles, so they have none.
- The pilot's "does better per person" and the ads team's "costs least per person" hold to the same rule. A cost is judged by how many people each dollar brought, so a cheap ad with few people behind it isn't called a winner.
- **Limit:** it treats people as independent, so it is the least wobble to expect. It compares the front one with each of the others and doesn't correct for the number of comparisons. It says nothing about bias or cause.

## ADR-051: One question, counted three ways
- Social ads brought the most link clicks by far, tied for the most people at a store, and came last per click. That is the best example here of a definition changing a decision, and it was in a closed table.
- It opens on the obvious answer, and the visitor changes what is counted. One name keeps the blue, so the eye follows it from first to last.
- Rejected: three charts at once. On a phone the first is off the screen by the time you reach the third.
- It replaces the sources table, which had the same numbers.
- **Limit:** the pattern was put in the data on purpose, as the footer says. Only the ads have a cost, so it can't say what every source is worth.

## ADR-052: Less to read, a way back, and an end
- Jesse used it and said there was a lot of copy, no way back once a file was in, an odd "Save it as a PDF" button, and no end. All four were true.
- Explanations that repeated a heading are gone, and so are the subheadings on the first screen. Passed checks, "Try to break it" and what people might ask next are one line each until opened.
- A follow-up used to send people through three steps again. Now it's run for them and they land on the answer. The six steps have already been shown once by then. This changes how ADR-049's asks are shown, not what they do.
- The save button only opened the browser's print window, so it's gone. Printing from the browser still gives a clean page.
- The report ends in a dark block. It offers the other launch once, then the other two apps, as the portfolio's rule says each app should.
- The ads team's version is a tab on the report from the start, like the pilot's two versions, and the build brief has its own button. Both were closed lines at first, where people would have missed them.

## ADR-053: The pilot is a different thing to do
- Jesse said the game launch and the partner pilot felt like the same thing. They did: the same six steps, the same screens, and nearly the same question. This was the second time, after the movie (ADR-045). Both times the subject changed and what the visitor does didn't.
- The game keeps the six steps. The pilot now asks what we can send the partner, in two steps. In the first you catch the wrong file. In the second you flip one page between two readers.
- The files are real and the checks are the ordinary ones. The mistakes go from one you can see to one you can't, which is the reason to have checks.
- Rejected: folding it into the game as a third version of the report. Simpler, but the files and the partner would have been one tab among three.
- **Cost:** the pilot no longer shows its SQL steps, takes a visitor's own file, or offers the build brief. The game still does all three.
- **Limit:** the preview shows the end of each file, so the first two mistakes are easier to spot than in real work.

## ADR-054: A finding says exactly what was counted
- Both demos were read start to finish and every finding was checked against the rows. Some were true of a different number than the one a reader would take from them.
- "More click through on a computer" was a share. By count, more were on a phone (762 against 689). "Most come from Social ads" was 48%. The pilot's headline was one week and its channel table was three, with nothing to say so.
- The pilot's ad spend was shown as Social ads' spend. Its source has no channel, so now it can't be split, like Skyhoof's cost. The game's ad spend can be, because its campaigns carry the channel.
- "Costs least" left out ads with fewer than 30 people and the links with no campaign. Either could hide a cheaper ad. A winner now has to hold against both. Dog lovers no longer beats Space fans, because 30 people with no campaign could close the gap. Search by name still wins.
- The pilot's weeks now use the chance rule. This replaces the 10% judgment in ADR-043.
- Next steps no longer assume the cause. "See what gets in the way" is now "see if anything gets in the way".
- **Limit:** giving every loose person to the rival is the worst case, so it will sometimes hold back a true winner.
- **Cost:** finishing the level isn't in the channel table any more. It pushed the rate off a phone's screen. The drilldown still has it for each channel.

## ADR-055: Say who acts, and what carries over
- The first screen gave the problem but not what the app does about it. One sentence now says what comes out.
- Only the footer mentioned AI. Each step now has a few words on who acts: AI, a rule or a person. AI's part is in the past tense, because nothing here is live. They replace the lines they repeat where they can.
- The pilot skips the steps it shares with the game, so a visitor couldn't see they were shared. A small picture shows what stayed the same and what changed, once the files pass. Rejected: putting it first, where it would push the files down, and going back to six steps (ADR-053).
- Files are said to pass, not to be right. The checks can't know that a number is true.
- Comparing sources per click now says it's a gap, not a cause, as the pilot and the ads team's version already did.

## ADR-056: A question the data can answer, and a count that isn't final
- "Which source would you put more into?" needs a cost for every source, and only the ads have one. It now asks which source brings people to a store. ADR-051's three ways of counting and its twist are the same.
- Some of the pilot's players go to a store the day after they start, so the newest ones haven't had their chance. The page, the drilldown and the email now say so. Rejected: leaving the last day out, because the week would no longer match Skyhoof's.

## ADR-057: The newest version decides, then the credit
- Both credit queries dropped uncredited rows before looking for the newest version, so an old credited row outlived a correction that took the credit away. Now the newest version is picked first and credit is filtered second.
- An assist can share a version with the credited row. The credited row goes first on purpose. If the newest version has no credited row at all, nobody gets the credit.
- The cleanup rules now stop the old form of the query, and any filter on the table before the newest version is picked.
- **Limit:** the made-up rows hold no such correction, so no number on the page moved. The tests add one.

## ADR-058: A strange day warns, and doesn't stop
- One store's day going from 9 to 900 passed every check and changed the winner. Each day is now compared with that store's own usual range: a third of its middle day to three times it. The warning names the store, the day, the number and the range, and says who would lead without that day. It shows in the check and under the headline, and the email asks the store first.
- Rejected: stopping the report, because a strange day can be true. Rejected: a tighter range based on spread, because opening day is meant to run high and tripped it in most made-up launches I tried. This one trips in fewer than 2 in 100 store runs.
- **Cost:** a wide range catches extra zeros, not a day that merely doubles. Only pre-orders are checked, not clicks.

## ADR-059: The pilot leads with three weeks, and the fall is planted
- People going on to a store fell from 16 to 13 to 10 per 100. First week to last is bigger than luck by the rule in `chance.ts`. Neither step is. The words come from the data and change with it. The weekly table has the rate, so each number in the headline can be pressed.
- The fall was 16 to 13 to 12 at first, and nobody had planted it. Every week had the same chance, one more store visit would have put it back within luck, and the footer says the patterns are put in on purpose. Jesse chose to plant a real one. Of the people who would have gone in week one, 95 in 100 still go in week two and 80 in 100 in week three.
- The fall has its own random draws, so only store visits moved. Starts, finishes, sessions, visits and spend are the same.
- Rejected: a steeper fall. It hid the planted finding that people from email go to a store more often.
- Everyone who went did it the same day or the next, so only players from the newest day may still go: about 2 more at the usual pace, which wouldn't change the finding. If it would, the page says "but only just". This needed one more query, for how long people take.
- Our copy adds the cost per store visitor, $42.92 to $65.51, which is also bigger than luck. When it isn't, the line says so.
- **Limit:** the fall is real but not large. In 40 other made-up pilots with the same fall, the rule caught it in 10. A pilot this size will often miss a change like this.

## ADR-060: Say what would change the decision
- The game's report now says not to move money on this alone, and which answer from the leading store would change that. The store's name follows the data.

## ADR-061: The build brief says what nobody has decided
- It had sources and SQL but not who it's for or what it decides. Those are now first. How often it refreshes, who owns it, what it costs and how we'd know it worked are "To be decided", each with who should decide. Rejected: filling them in, because nobody has made those choices.

## ADR-062: The email check reads words, and says what it misses
- It now reads amounts spelled out and flags plain cause words, such as "caused" and "because". Beside the box it says what it can't catch: vague amounts, a right number used for the wrong thing, and a cause put another way.
- Rejected: working out whether a sentence denies a cause. "It didn't cause" is flagged too, which is a safer mistake than missing a claim. It's a warning, so the email can still be copied.

## ADR-063: A phone turns the weekly table on its side
- Up to nine columns can't fit a phone. Below 900 pixels the weeks go across the top and the measures down the side, so nothing is cut off on either copy. The file cards are tightened so a total shows its last digit. A wrong pick now answers inside the card that was pressed.

## ADR-064: The earlier version is back, beside the current one
- The version at commit efc26fa asks which channel's players stay, shows the winner flip when "stay" means still paying, and takes typed questions. The current one does none of that. Both now ship in one deploy, with the earlier one at `second-version/`.
- Its source, tests and browser tests live in `second-version/` and share no code with the current app. Rejected: sharing the files that are still the same, because a change to the current app could then break the earlier one. The cost is a second copy of the fonts and a few small files.
- The build stops if either app is in the wrong place. Each page is known by its title, its address and words only that app has.
- What changed in it: its address, title and share tags, a label with a link to the current one, and the paths in its tests. Its share picture is the one it had.
- The current app links to it at the end of a report and beside the source picture.
- **Limit:** links shared before the change of version pointed at the front page, and still open the current app's first screen.

## ADR-065: The answer comes first
- It took eight presses to reach the first result, and most were chores. The first screen is now the answer, and the six steps are one press behind it, for people who want to see how it was made.
- Only the two leading stores are on it, both in both pictures and each in its own color, so the switch shows. The third store is in the full report.
- The first screen makes its own clean run. Rejected: showing the visitor's own run there, because a file they broke on purpose would change the answer or block the page.
- An address with no step now opens the answer. The question that used to be there is at `#step=ask`. Every other old address opens what it did.
- **Cost:** the queries run as soon as the page opens, so the database (about 340 KB) loads for everyone, not only for people who go that far.

## ADR-066: One press does the chores, and handing back stays
- Copy, paste, run and download are one press. Each line is ticked as it happens and says a person does it, because in real use a person does.
- The press doesn't touch the visitor's clipboard or save a file to their device. The file is made, and "Save a copy of the file" is there if they want it. The queries can still be copied, and the SQL tool still takes anything you type.
- Rejected: handing the file back in the same press. That's the moment the checks start, and where "Try to break it" is.

## ADR-067: The source reversal has its own screen
- Social ads bring the most link clicks and come last per click. It was about 1,600 pixels down the report on a phone. It's now one press from the answer, with its own address, and it opens on the count that turns the order over.
- In the report it's now a finding you open, and the heading says the result. This changes where ADR-051's picture sits, not how it counts.
- **Cost:** in the report, the picture is one press further away.

## ADR-068: What to do next is behind one line
- The email, the extra questions and the build brief are under "More from this run". The closed report went from 3,784 to 2,158 pixels tall at 345 wide. This replaces the part of ADR-052 that kept the build brief in plain sight. "What this report can't tell you" is still straight after the main picture.
- **Cost:** somebody who wants the email has to open a line to find it.

## ADR-069: The same frame as the other two apps
- The header, step list and bottom bar follow ProductFoundry's second version: Back and Next stay in one place, the steps stay in view on a phone, and there is one button that moves you on. Until it can, the bar says what has to happen first. The page is white and the blue is still QueryForge's.
- The pattern is copied, not shared, so either app can change without breaking the other. **Cost:** a change to the family frame has to be made in each one.
- The tabs for switching launches are gone. Back from either launch goes up to the first screen, which has both.

## ADR-070: "Which players stay?" is part of the app
- This replaces the links in ADR-064. The earlier version could only be reached from one line at the bottom of two screens, and "earlier version" told people to skip it. Its question is now a third card on the first screen, with its own screen at `#step=stay`.
- Two things came over: the winner that changes with the meaning, and the typed question. Left out: the November sign-ups question, the cost step, the metric list, the query builder and the saved record. All of it would have buried the main point again. A "why" question is refused, with questions that work.
- It's told as another of Moosetail's games, already out. Its players joined in 2025 and the store report is about pre-orders in March 2026, so one game would contradict itself. Rejected: joining the two into one finding about social ads, because the two sets of data were made up separately.
- The rules moved to `src/players/` and both apps use them. ADR-064 kept two copies so a change here couldn't break the earlier version. With the question in both apps, two copies could give two answers, which is worse. The cost is that a change to those rules changes both, and the earlier version's tests cover that.
- The earlier version stays at its address so shared links work, and its label now leads to the new screen.
- The next button on this screen goes to the partner pilot. The six steps show how the store report was made, not this.
- **Limit:** this screen has a card, a form and answers of its own, so the first screen is longer on a phone.

## ADR-071: One path, four steps
- Jesse said QueryForge had become more complicated than the other two apps, above all on a phone. It had three demos on its first screen and six steps behind it. The portfolio's rule is four steps or fewer, and one idea on a screen.
- The steps are now Answer, Connect, Run and Report. The answer is step one, not a screen before the steps. "Ask" is gone, because the first screen already asks the question and holds the refusal.
- The first screen has the answer and nothing else to choose. It went from 1,915 to 1,084 pixels tall at 345 wide, and from 246 to 147 words. This replaces the parts of ADR-065, ADR-067 and ADR-070 that put the pilot, the source question and "Which players stay?" there.
- **Cost:** somebody who leaves before the end of the report won't know the partner pilot or "Which players stay?" is there. The links to both still work.
- On a phone the steps show their names, like Capability Atlas, and not numbers.

## ADR-072: Making it is one page
- Jesse likes seeing how it works, and asked for those steps on one page, the way ProductFoundry reads a screenshot and then checks it. Copy, Run and Check are now one step. The page shows the queries, then the run, then what the checks found.
- Two presses are kept. Handing the file back is still its own press (ADR-066), because that's when the checks start.
- The SQL, the SQL tool and "Try to break it" are one line each. Nothing they did is gone.
- Rejected: hiding the making behind a line on the report. It's what the product does.
- **Cost:** the queries are off the screen once they've run. "See the SQL" still opens them.

## ADR-073: The pilot comes after the report, not inside it
- Rejected: moving "Three files landed. One is wrong." and the partner's copy into the store report. Nobody outside the company gets that report. The nearest thing to a partner is a store, and its copy would hold the other stores' numbers.
- So the pilot keeps its own data and two steps, and the report ends by offering it.
- **Cost:** there are still two made-up launches to understand, but never both at once.
