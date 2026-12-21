# Verification Log

Date: 2026-12-21 · Build: v0.1.0 (uncommitted at time of writing)

## Automated
| Gate | Result |
|---|---|
| `npm test` | 42 tests passing (`tests/core.test.ts`) |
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
| AC-25 | **Partial** | Native buttons/inputs/labels, skip link, visible focus style, status shown with icon + text. **Not yet done:** formal contrast measurement and a screen-reader pass |
| AC-26 | Met | Probe string with `<img onerror>` produced no element and no script execution; DOM builder uses `textContent` |
| AC-27 | Met (manual) | 375px: no horizontal page overflow after fix (scrollWidth 375). 1280px viewed. Found and fixed an overflow bug at 375px |
| AC-28 | Met locally | All three commands pass; CI will confirm on first push |
| AC-29 | Met | README, ARCHITECTURE, DECISIONS present |
| AC-30 | Present, unverified | Workflows written; not yet run on GitHub |

## Known gaps
- No automated browser E2E (planned Phase 7).
- Accessibility audit incomplete (AC-25).
- Hosted URL not yet live.
- Chart is a simple HTML bar list for the first metric only and is `aria-hidden`; the table is the accessible source of truth.
