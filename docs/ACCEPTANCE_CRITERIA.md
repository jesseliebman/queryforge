# QueryForge MVP: Acceptance Criteria

Scenario: **Lumen Outfitters**, a fictional online retailer. All data is synthetic and seeded.
Every criterion is testable. "Test" column names where it is verified (`U` unit, `I` integration, `M` manual browser check).

## A. Metric registry
| ID | Criterion | Test |
|---|---|---|
| AC-01 | Registry defines at least 7 metrics, each with id, label, description, owner, status (`certified`/`draft`), definition, allowed dimensions, synonyms, caveats | U |
| AC-02 | Registry loading rejects duplicates, unknown dimensions, ratios referencing missing metrics | U |
| AC-03 | At least one metric is `draft` to demonstrate governance | U |
| AC-04 | UI lists metrics with status badge, definition, owner, and generated SQL fragment | M |

## B. Synthetic data
| ID | Criterion | Test |
|---|---|---|
| AC-05 | Generator is deterministic: same seed gives identical rows | U |
| AC-06 | Dataset covers calendar 2025, at least 4 regions, 3 channels, 5 categories, 5,000+ orders | U |
| AC-07 | Data is visibly synthetic: README and UI state it; no real brand or personal data | M |

## C. Validation engine
| ID | Criterion | Test |
|---|---|---|
| AC-08 | Pre-execution checks produce coded results (`V###`) with severity `error`/`warn` and a human message | U |
| AC-09 | Errors block execution: unknown metric, unknown dimension, dimension not allowed for metric, invalid filter value, empty metric list, more than 2 dimensions | U |
| AC-10 | `draft` metrics are blocked by default and allowed only with an explicit override that adds a warning | U |
| AC-11 | Post-execution checks: reconciliation (additive metrics' grouped totals equal ungrouped total), small-sample warning (cell under 30 orders), empty-result warning | U/I |
| AC-12 | Every result carries a checks list shown to the user, with pass/warn/fail status | I/M |

## D. Execution and transparency
| ID | Criterion | Test |
|---|---|---|
| AC-13 | A structured query spec (metrics, dimensions, filters, time grain) executes over the dataset | U |
| AC-14 | Ratio metrics are computed from summed components per group, never by averaging per-row or per-group ratios | U |
| AC-15 | Each result displays the equivalent SQL, generated from registry definitions | U/M |
| AC-16 | Each result displays lineage: metric definitions used, owners, status, row count scanned | M |

## E. Assistant (planner)
| ID | Criterion | Test |
|---|---|---|
| AC-17 | A rule-based planner turns a plain-English question into a query spec using registry synonyms | U |
| AC-18 | Questions naming metrics the registry does not define (e.g. "profit") are refused with suggestions, not guessed | U |
| AC-19 | The planner shows its interpretation (what it understood, what it assumed) before and with results | M |
| AC-20 | UI labels the assistant as rule-based, with an interface allowing an LLM implementation later | M |
| AC-21 | Planner output always passes through the same validation engine as manual queries | I |

## F. Interactive demo
| ID | Criterion | Test |
|---|---|---|
| AC-22 | Hero flow works: pick an example question, see interpretation, result table, chart, SQL, checks | M |
| AC-23 | At least 6 example questions, including one that is refused and one that triggers a warning | M |
| AC-24 | Manual query builder (metric, dimension, filter controls) is available as an alternative to free text | M |
| AC-25 | Keyboard operable, visible focus, color never the only status signal, AA contrast | M |
| AC-26 | User text is never injected as HTML | U |
| AC-27 | Works at 375px and 1280px widths | M |

## G. Engineering
| ID | Criterion | Test |
|---|---|---|
| AC-28 | `npm test`, `npm run typecheck`, `npm run build` all pass | CI |
| AC-29 | README with setup, architecture, security notes; `docs/ARCHITECTURE.md`; `docs/DECISIONS.md` | M |
| AC-30 | CI workflow runs on push/PR; Pages deploy workflow present | M |

## Out of scope (Later list)
User-written SQL, authentication, real database, LLM calls, saved dashboards, exports, multi-table joins.

## Sign-off rule
A criterion is "met" only with a passing test or a recorded manual check in `docs/VERIFICATION.md`.
