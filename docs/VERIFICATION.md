# Verification: the game only (2026-12-25)

- Type check: clean.
- Unit tests: 32 pass. Report numbers are compared with counts made from the made-up rows without SQL.
- Real-browser tests, Chrome: 10 pass, covering the ways to break it at 1280 and 320 pixels, and the whole launch at 1280, 390 and 320 pixels with an axe audit of the screens along the way.
- Looked at by eye after the movie was removed: Ask at desktop and phone width, Report at desktop width.

**Not checked:** Firefox and WebKit (they run in the cross-browser workflow), real phones, a screen reader, and whether a first-time visitor understands it.

Results for the earlier demo are in the git history of this file.
