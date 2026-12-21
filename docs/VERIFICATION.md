# Verification Log

Date: 2026-12-21 · Build: v0.1.0 · Live: https://jesseliebman.github.io/queryforge/

## Automated
| Gate | Result |
|---|---|
| `npm test` | 60 tests passing: 42 core (`tests/core.test.ts`) and 18 accessibility (`tests/a11y.test.ts`) |
| `npm run e2e` | 18 real-browser tests (Playwright driving Chrome against the production build) passing locally and in CI |
| `npm run typecheck` | clean (`strict`, `noUncheckedIndexedAccess`) |
| `npm run build` | succeeds; about 27 kB JS (9.9 kB gzip), 5.8 kB CSS |
| Bug found by tests during build | Ungrouped query over zero matching rows did not raise V103; fixed in `validate.ts` / `execute.ts` |

## Acceptance criteria status
| AC | Status | Evidence |
|---|---|---|
| AC-01..03 | Met | registry tests |
| AC-04 | Met (manual) | Registry panel shows status badge, description, owner, caveats, SQL fragment |
| AC-05, 06 | Met | data tests (deterministic; 2025; 12 months, 4 regions, 3 channels, 5 categories, 5,000+ rows) |
| AC-07 | Met (manual) | Pills, footer, README state synthetic/fictional |
| AC-08..12 | Met | validation and post-check tests; checks list visible in UI |
| AC-13..16 | Met | execution tests; SQL and lineage panels seen in browser |
| AC-17..21 | Met | planner tests incl. refusal and draft-override tests |
| AC-22 | Met (manual) | Browser: all 7 examples run; banner states checked |
| AC-23 | Met (manual) | 7 examples incl. refused (profit margin), warning (Accessories x month), blocked x2 |
| AC-24 | Met (manual) | Manual builder: AOV by channel for West returned correct table; zero metrics showed blocked state |
| AC-25 | Met for automated, keyboard, contrast and reflow checks; real screen-reader testing not done | See "Accessibility pass" below |
| AC-26 | Met | Probe string with `<img onerror>` produced no element and no script execution; DOM builder uses `textContent` |
| AC-27 | Met (manual) | 375px: no horizontal page overflow after fix (scrollWidth 375). 1280px viewed. Found and fixed an overflow bug at 375px |
| AC-28 | Met | All three commands pass locally and in GitHub Actions CI |
| AC-29 | Met | README, ARCHITECTURE, DECISIONS present |
| AC-30 | Met | CI and Pages deploy workflows have run successfully on GitHub; the site is live |

## Known gaps
- E2E runs in Chrome only, not Firefox or Safari, and at two phone widths rather than on real devices.
- No testing with a real screen reader (NVDA, JAWS, VoiceOver); announcements are verified only as DOM text in a live region.
- Chart is a simple HTML bar list for the first metric only and is `aria-hidden`; the table is the accessible source of truth.

## Accessibility pass (2026-12-21)
| Check | Method | Result |
|---|---|---|
| Automated audit | axe-core (WCAG 2.0, 2.1 and 2.2 A and AA, plus best practices) run in `tests/a11y.test.ts` on the initial state, panels open, all 7 examples, the draft override, and a manual query. The audit was shown to fail on a deliberately bad fragment (missing alt, label, button name, title) | 0 violations in all states |
| Colour contrast | Computed WCAG ratios for the key text and background pairs in `styles.css`: body and muted text, buttons, pills, badges, status banners, check rows, and the SQL panel (axe cannot compute contrast without a layout engine) | All pairs 5.76:1 or better (AA needs 4.5:1; large text 3:1) |
| Keyboard | Real Tab, Enter, Space and Arrow keystrokes in a browser: skip link, example buttons, Run anyway (draft override), manual builder (open panel, check metric, choose from select, run) | Fully operable; visible 2.4 px focus ring; no keyboard traps encountered (Shift+Tab not exercised) |
| Focus management | After the draft override re-renders the card, focus moves to the Results region. The skip link now lands focus on `main` | Fixed during this pass |
| Announcements | Previously the whole result card was an `aria-live` region, which would re-read every row and check on each query. Replaced with a labelled Results region plus a short `role="status"` message (for example "Trusted result: all 6 checks passed. 4 rows returned.") | Fixed during this pass; covered by tests |
| Reflow | 320 CSS px wide, with the result, panels and registry open: no horizontal page scroll (tables scroll within their own wrapper) | Pass |
| Non-colour status | Every status uses an icon and text as well as colour | Pass |
| Real-browser E2E (added later) | `npm run e2e`: skip link, typing and Enter, example buttons by Enter and Space, the draft override by keyboard with focus landing on Results, the outcome of all 7 examples as a visitor sees them (no numbers on a refusal), the manual builder; axe with colour contrast enabled in Chrome across the page and every result kind (a deliberate mutation that lightened the muted text made it fail); no horizontal scroll at 320 and 375 px for every result; no external requests, no storage, markup shown as text | Pass |
| Not done | Testing with a real screen reader and browser zoom/text-spacing overrides on real devices | Open |
