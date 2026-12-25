# Verification: the game launch and the partner pilot (2026-12-25)

- Type check: clean.
- Unit tests: 60 pass. Report and drilldown numbers are compared with counts made from the made-up rows without SQL.
- Real-browser tests, Chromium: 16 pass. The pilot and the game run at 1280, 390 and 320 pixels, and the other teams' versions and the ways to break it at 1280 and 320, with an axe audit along the way.
- The partner's PDF was opened and read by a separate PDF tool.
- Looked at by eye: Check, both versions of the pilot, the game report and the ads team's version, at desktop and phone width, and the printed pages.

**Not checked:** Firefox and WebKit (they run in the cross-browser workflow), real phones, a screen reader, and whether a first-time visitor understands it.

Results for the earlier demos are in the git history of this file.
