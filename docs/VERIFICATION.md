# Verification: sources counted three ways, and the chance rule (2026-12-25)

- Type check: clean. Unit tests: 55 pass. Browser tests, Chrome: 15 pass.
- The rule was checked three ways: against published values for Wilson's range, right at its tipping point, and with 3,000 simulated pairs of equal groups, where it calls a false lead about 1 time in 20.
- Bar lengths are measured in the browser and compared with the numbers beside them at 1280, 390 and 320 pixels, with axe each time.
- Looked at by eye: all three ways of counting, at desktop and phone width.

**Not checked:** real phones, Safari itself, a screen reader, and whether a first-time visitor reads the thin line the way it's meant.

# Verification: both launches (2026-12-25)

- Type check: clean.
- Unit tests: 43 pass. Report numbers are compared with counts made from the made-up rows without SQL.
- Real-browser tests, Chrome: 12 pass, covering the movie and the ways to break it at 1280 and 320 pixels, and the game at 1280, 390 and 320 pixels with an axe audit of the screens along the way.
- Looked at by eye: Ask, Connect, Run, Check and Report at desktop and phone width.

**Not checked:** Firefox and WebKit (they run in the cross-browser workflow), real phones, a screen reader, and whether a first-time visitor understands it.

Results for the earlier demo are in the git history of this file.
