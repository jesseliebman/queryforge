# Verification: one path, four steps (2026-12-26)

- Type check: clean. Unit tests: 268 pass. Browser tests, Chrome: 129 pass, 88 of them the earlier version's, at 1440, 1280, 390, 345 and 320 pixels with axe.
- At 345 pixels wide the first screen went from 1,915 to 1,084 pixels tall and from 246 to 147 words. The report, reached by going through the steps, is 2,059 pixels tall.
- Looked at by eye at 345x740 and 1440x900: all four steps, the run page in each of its states with a bad file among them, the partner pilot, the source screen and "Which players stay?" That caught the "Hand the file back" button sitting behind the bottom bar on a phone. It's fixed and tested.
- Tests that changed: the six steps are four, the pilot and "Which players stay?" are reached from the end of the report, and the first screen has fewer things to Tab through. No check was dropped.

**Not checked:** Firefox and WebKit, real phones, a screen reader, and whether a first-time visitor finds it simpler.

# Verification: "Which players stay?" in the app (2026-12-25)

- Type check: clean. Unit tests: 268 pass. Browser tests, Chrome: 127 pass, 88 of them the earlier version's.
- The new screen was tested at 1440, 390, 345 and 320 pixels with axe: the opening picture, a number's working, the passes taken out, a question that needs a meaning, an answer, three refusals, "too early to tell", and a 200-letter word.
- Looked at by eye at 345x740 and 1440x900: the first screen, the new screen, nine typed questions and the end of the report.
- Tests that changed: the first screen has one more Tab stop, the earlier version's label leads to the new screen, and the test of the links to the earlier version is replaced by one for the new screen's links.

**Not checked:** Firefox and WebKit, real phones, a screen reader, and whether a first-time visitor understands that this is a different game.

# Verification: the answer first, and the family frame (2026-12-25)

- Type check: clean. Unit tests: 261 pass. Browser tests, Chrome: 125 pass, both versions included, at 1440, 1280, 390, 345 and 320 pixels with axe.
- The closed report at 345 pixels wide is 2,158 pixels tall when opened from a link, with the line to the earlier version in it. It was 3,784.
- Looked at by eye at 345x740 and 1440x900: the first screen, the refusal, the source screen, all six steps, the ads team's version, and both of the pilot's steps. That caught one thing the tests had missed: a new style hid the numbers in the pilot's weekly table on a wide screen. It's fixed and tested.
- The axe checks now use a window as tall as the page, because a button half behind the bottom bar reads as too small.

**Not checked:** Firefox and WebKit, real phones, a screen reader, and whether a first-time visitor understands it.

# Verification: the earlier version beside the current one (2026-12-25)

- Type check: clean. Unit tests: 258 pass, 152 of them the earlier version's. Browser tests, Chrome: 117 pass, 88 of them the earlier version's.
- The build check was made to fail three ways: the two apps swapped, the earlier one missing, and the wrong title.
- Walked through the earlier version at 345x740 and 1440x900: who stays (TV Show, 60% to 34%), who still pays (Social Ads, 50% to 32%), then the two side by side. A typed count was answered. A typed question about profit was refused, with three that work.
- Asked why sign-ups changed in each month from March to December. The small moves (March, April, May, June, July and September) are all "No. Leave it." October is "Maybe". August, November and December are "Yes. Look into it."
- Looked at by eye: those screens, and both links in the current report, at both sizes.

**Not checked:** real phones, a screen reader, and whether a first-time visitor understands how the two versions relate.

# Verification: how it checks and explains its numbers (2026-12-25)

- Type check: clean. Unit tests: 106 pass. Browser tests, Chrome: 25 pass, at 1280, 390, 345 and 320 pixels with axe.
- The credit test failed on the old queries, in both of them, before the fix.
- The pilot's planted fall was compared at seven sizes, for this pilot and 40 other made-up ones.
- The odd-day check was run on 60 other made-up launches as well as this one.
- Looked at by eye at 345x740 and 1440x900: the game's check and report, with and without an odd day, the pilot's files, a wrong pick, and both copies of its report. That caught two things the tests had missed: the file card still cut off its total, and the weekly table's labels were clipped. Both are fixed and tested.

**Not checked:** Firefox and WebKit, real phones, a screen reader, and whether a first-time visitor understands it.

# Verification: the source question and the newest players (2026-12-25)

- Type check: clean. Unit tests: 83 pass. Browser tests, Chrome: 23 pass, at 1280, 390 and 320 pixels with axe.
- Looked at by eye: the source picture and the pilot's first chart, at desktop and phone width.

**Not checked:** real phones, a screen reader, and whether a first-time visitor understands it.

# Verification: who acts, and what carries over (2026-12-25)

- Type check: clean. Unit tests: 82 pass. Browser tests, Chrome: 23 pass, at 1280, 390 and 320 pixels with axe.
- Looked at by eye: the changed screens of both launches, at desktop and phone width.

**Not checked:** real phones, a screen reader, and whether a first-time visitor can say what it does after a minute.

# Verification: what each finding claims (2026-12-25)

- Type check: clean. Unit tests: 80 pass. Browser tests, Chrome: 23 pass, at 1280, 390 and 320 pixels with axe.
- Both demos were walked start to finish at 1280 and 390 pixels, on the live site before and on this build after. Every sentence naming a winner, a cause or a next step was checked against the rows.
- "Costs least" was checked for every range of dates, channel and cut by campaign or ad.
- Looked at by eye: both copies of the pilot, its drilldown, the game report with its follow-ups, and the ads team's version, at desktop and phone width.

**Not checked:** Firefox and WebKit, real phones, a screen reader, and whether a first-time visitor understands it.

# Verification: the pilot as its own demo (2026-12-25)

- Type check: clean. Unit tests: 75 pass. Browser tests, Chrome: 22 pass, at 1280, 390 and 320 pixels with axe.
- Every inside number on our own copy matches a count made by hand. Each of the three mistakes is stopped by one ordinary check, and the other files pass.
- Looked at by eye: both steps, both copies, the stop and the catch, at desktop and phone width.

**Not checked:** real phones, a screen reader, and whether a first-time visitor finds the two demos different.

# Verification: less to read, a way back, and an end (2026-12-25)

- Type check: clean. Unit tests: 72 pass. Browser tests, Chrome: 22 pass, at 1280, 390 and 320 pixels with axe.
- Words on the screen when each step opens: the game's went from 74 to 41 (Ask), 177 to 103 (Connect) and 483 to 311 (Report).
- Looked at by eye: every step, at desktop and phone width.

**Not checked:** real phones, a screen reader, and whether a first-time visitor finds it easier.

# Verification: sources counted three ways, and the chance rule (2026-12-25)

- Type check: clean. Unit tests: 72 pass. Browser tests, Chrome: 19 pass. These are for this together with the partner pilot below.
- The rule was checked three ways: against published values for Wilson's range, right at its tipping point, and with 3,000 simulated pairs of equal groups, where it calls a false lead about 1 time in 20.
- Bar lengths are measured in the browser and compared with the numbers beside them at 1280, 390 and 320 pixels, with axe each time.
- Looked at by eye: all three ways of counting, at desktop and phone width.

**Not checked:** real phones, Safari itself, a screen reader, and whether a first-time visitor reads the thin line the way it's meant.

# Verification: the game launch and the partner pilot (2026-12-25)

- Type check: clean.
- Unit tests: 60 pass. Report and drilldown numbers are compared with counts made from the made-up rows without SQL.
- Real-browser tests, Chromium: 16 pass. The pilot and the game run at 1280, 390 and 320 pixels, and the other teams' versions and the ways to break it at 1280 and 320, with an axe audit along the way.
- The partner's PDF was opened and read by a separate PDF tool.
- Looked at by eye: Check, both versions of the pilot, the game report and the ads team's version, at desktop and phone width, and the printed pages.

**Not checked:** Firefox and WebKit (they run in the cross-browser workflow), real phones, a screen reader, and whether a first-time visitor understands it.

Results for the earlier demos are in the git history of this file.
