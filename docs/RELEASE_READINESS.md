# Release readiness, 2026-12-23

> A dated record of the 2026-12-23 release. Counts and wording below are from that day. [VERIFICATION.md](VERIFICATION.md) has the current ones.

**Verdict: ready for the owner's acceptance review.** No known defect gives a wrong number or a misleading label. Merging and deploying wait for the owner.

## What was run

| Check | Result |
|---|---|
| Type check and production build | Clean |
| Unit tests | 102 pass (99 before, 3 added) |
| Browser tests, production build, Chrome | 46 pass |
| Extra questions outside the examples | 47 run by hand through the planner and engine |
| Audit records from those questions | 20 of 20 replay to the same result |

## By area

| Area | What was tried | Result |
|---|---|---|
| Supported questions | Counts, retention, rankings, two named groups, months, quarters, everyday names such as "iPhone" | Answered, each reading listed |
| Unsupported cuts | Country, age, week, day 60, 2024, "except TV Show", percentages, churn, ROI, console | Refused by name. None fell back to a wider number |
| Ambiguous definitions | "Stick around", "stickiest", "loyal", "stay longer" | Asks which of three meanings, runs nothing until told |
| Causal questions | Ten wordings, with and without a month | Never claims a cause. One dead end, fixed below |
| Small samples | One month by channel and platform, December, Q4 | Thin groups are never ranked. One wrong label, fixed below |
| Audit export | Record contents, tampering, replay, download | Pass |
| Keyboard | Ask, choose a meaning, open the evidence, the tour | Pass |
| Layout | 320, 375, 390 and 1280px, with panels open | One overflow, fixed below |
| Accessibility | axe with contrast, every example and every tour stop | No violations |

## Confirmed defects, fixed

1. **"Trusted" on 2% of the players.** Day-90 retention for Q4 showed 53.2% as a trusted result, from 47 of 2,656 players. It now says "Result with caution" and puts the missing 2,609 in the main sentence. The number itself was right and has not changed.
2. **A cause question that ended nowhere.** "Why did retention drop in October?" replied "Name the thing that changed", which the visitor had done. It now says what it can follow, why it stopped and what to ask instead, in the same frame as every other answer.
3. **A sentence that listed every thin group.** Retention by channel and month ran through 27 group names in the main sentence. It now counts them.
4. **Sideways scroll on phones.** Opening "Query behind this" on a cause answer made the page 1,145px wide at 320px.
5. **A label that no longer existed.** Cause answers sent people to "Dig in", which had been renamed.
6. **Tables the keyboard could not scroll.** On a phone-width screen the evidence tables scroll sideways, but nothing let a keyboard reach them. Found by running axe at 320px with the evidence open, in Firefox and WebKit. They now take focus and have names.

The metric definitions, the generated data and every calculated value are unchanged.

## Left alone on purpose

- "Which channel is most profitable?" is refused as "no governed metric matched", while "profit" is refused as undefined. Both refuse. The wording differs.
- Retention by channel and month returns 72 rows. It is readable, but long on a phone.
- For January 2025 there is no earlier month. The answer says so, though the "what we do not know" card still says "the change".

## Not verified

Safari itself, real phones and a real screen reader. On Firefox 162, 44 of the 46 browser tests pass. The other two pass their keyboard step and then stop inside the axe plugin, which loses its connection to Firefox; axe run directly in Firefox on the same screen finds nothing. A scripted visit passes on Firefox and on WebKitGTK 2.52, which shares Safari's engine but is not Safari. A first-time person using it with nobody helping: that can't be automated.
