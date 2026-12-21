# QueryForge Architecture

```
question ──► Planner ──► QuerySpec ──► validateSpec ──fail──► blocked (no result)
 (text)      (rules;      (metrics,       │ pass/warn
             swappable)   dimensions,     ▼
                          filters)     execute over rows ──► validateResult ──► QueryResult
                                          │                                     (rows, SQL,
manual builder ───────────► QuerySpec     └─ lineage from registry               lineage, checks)
```

## Principles
1. **The registry is the only place metrics are defined.** SQL, execution, lineage, and UI listings all derive from it. There is no second definition to drift.
2. **A query is data, not text.** The planner and the manual builder both emit a `QuerySpec`. Nothing downstream accepts raw SQL, so injection and ungoverned logic are structurally impossible.
3. **Validation is independent of the planner.** Whether a spec came from rules, a human, or a future LLM, `validateSpec` and `validateResult` judge it identically.
4. **Pure core, thin UI.** `src/core` has no DOM access and is fully unit tested.

## Modules
| Module | Responsibility |
|---|---|
| `registry.ts` | Loads `metrics.json`; rejects duplicate ids, unknown dimensions, missing or nested ratio components, and ratio/component dimension mismatches |
| `data.ts` | Seeded generator (mulberry32). Seasonality, category mix, discounts, refunds, new-customer share. Deterministic |
| `validate.ts` | `V001-V008` pre-execution, `V010-V013` pass entries, `V101-V103` post-execution |
| `execute.ts` | Groups rows, accumulates leaf metrics, evaluates ratios from totals, builds lineage, sorts |
| `sql.ts` | Renders SQL from definitions (display only; the engine executes in memory) |
| `planner.ts` | `Planner` interface; `RuleBasedPlanner` using registry synonyms, value matching, month/quarter parsing, and an explicit unsupported-terms list |

## Check catalogue
| Code | Severity | Meaning |
|---|---|---|
| V001 | error | No metric requested |
| V002 | error | Metric not in registry |
| V003 | error | Unknown dimension |
| V004 | error | Dimension not allowed for a metric |
| V005 | error | Filter value invalid or empty |
| V006 | error | More than 2 grouping dimensions |
| V007 | error | Draft (uncertified) metric, including via ratio components |
| V008 | warn | Draft metric run with explicit override |
| V101 | error/pass | Grouped totals of additive metrics must equal an independently computed ungrouped total |
| V102 | warn | Rows with fewer than 30 orders |
| V103 | warn | Filters matched no orders |
| V010-V013 | pass | Positive confirmations shown to the user |

## Data model
One table, `orders`: `order_id, order_date, month, quarter, region, channel, category, customer_type, units, gross_amount, discount_amount, refund_amount`. About 6,000 rows for calendar 2025.

## Metric kinds
- `sum`: signed column terms. Example: net revenue = gross - discount - refund.
- `count`: optionally with an equality condition.
- `ratio`: numerator and denominator must be `sum`/`count` metrics. Evaluated as total/total per group. This is what prevents the "average of averages" error.

## Extension points
- **LLM planner**: implement `Planner`; keep UI and validation unchanged. Recommended: constrain output to the `QuerySpec` JSON schema and pass the registry as context.
- **Real database**: replace `execute.ts` row accumulation with generated SQL; keep `validateSpec` and `validateResult`.
- **More metrics**: add to `metrics.json`; tests will catch structural mistakes at load.

## Testing strategy
Tests in `tests/core.test.ts` are grouped by acceptance-criteria ranges. Highlights: hand-computed totals, a test proving ratio-of-sums differs from average-of-ratios on this data, a direct unit test of reconciliation failure, and a test that every UI example question behaves as its label claims.
