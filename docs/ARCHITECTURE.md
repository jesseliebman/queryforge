# QueryForge Architecture

```
question ──► Planner ──► ok ───────────► QuerySpec ──► validateSpec ──fail──► blocked (no result)
 (text)      (rules;     clarify ─► visitor picks a        │ pass/warn
             swappable)   governed definition ─► ok         ▼
                         causal ──► analyzeCausal    execute over rows ──► validateResult ──► QueryResult
                         refused                       │                  (V101-103, V201-202)  │
manual builder ──────────────────► QuerySpec           └─ lineage, ranges   ▼                   ▼
                                                                       buildBrief ──► DecisionBrief
                                                                          audit record (JSON / Markdown) ◄── replayAudit
```

## Principles
1. **The registry is the only place metrics are defined.** SQL, execution, lineage, UI listings, the clarification options and the decision brief's limits all derive from it. There is no second definition to drift.
2. **A query is data, not text.** The planner and the manual builder both emit a `QuerySpec`. Nothing downstream accepts raw SQL.
3. **Validation is independent of the planner.** Whether a spec came from rules, a human, or a future LLM, `validateSpec` and `validateResult` judge it identically.
4. **Ambiguity is resolved by the visitor, not the planner.** A concept ("sticking around") maps to several governed metrics; none is preselected and nothing runs until one is chosen.
5. **Pure core, thin UI.** `src/core` has no DOM access and is fully unit tested.

## Modules
| Module | Responsibility |
|---|---|
| `registry.ts` | Loads `metrics.json`; rejects duplicates, unknown dimensions, missing or nested ratio components, ratio/component dimension mismatches, bad concepts; fingerprints the registry for audit records |
| `data.ts` | Seeded generator (mulberry32) for the `players` table. Maturity flags derive from the as-of date. Deterministic |
| `validate.ts` | `V001-V008` pre-execution, `V010-V013` pass entries, `V101-V103` and `V201-V202` post-execution |
| `execute.ts` | Groups rows, accumulates leaf metrics, evaluates ratios from totals, Wilson ranges, effective sample size, maturity and composition findings, lineage |
| `sql.ts` | Renders SQL from definitions (display only; the engine executes in memory) |
| `planner.ts` | `Planner` interface (`plan`, `resolve`); `RuleBasedPlanner` with registry synonyms, concept triggers, causal triggers, an explicit unsupported-terms list |
| `brief.ts` | Builds the four-part decision brief from the result, its checks and the registry's `informs` / `limits` / `evidenceNeeded` / `decisionCaution` |
| `causal.ts` | Four-part causal response; every number from governed queries (timing, other channels, pass mix, day-30 retention) |
| `compare.ts` | The leader under each meaning of "stick around", measured both ways, then paying among free players only. Returns nothing if the leader does not change |
| `nearest.ts` | Questions close to a refused one. They are offered as buttons, never run in its place |
| `frame.ts` | The And / But / So frame, and the plain reason a blocked query was not run |
| `src/core/cost.ts` | Reads a typed cost and divides it by the share kept. Holds no cost of its own |
| `src/ui/pictures.ts` | The 12-month, every-channel and cost pictures. Draws what `causal.ts`, `compare.ts` and `cost.ts` return, and decides nothing |
| `src/ui/dom.ts` | The small element helper. Text only, never HTML |
| `src/ui/route.ts` | Reads and writes the address. Anything it can't read becomes the start screen |
| `audit.ts` | Audit record, Markdown rendering, replay against regenerated data, tamper detection |

## Check catalogue
| Code | Severity | Meaning |
|---|---|---|
| V001 | error | No metric requested |
| V002 | error | Metric not in registry |
| V003 | error | Unknown dimension |
| V004 | error | Dimension not allowed for a metric (with the registry's reason when one exists) |
| V005 | error | Filter value invalid or empty |
| V006 | error | More than 2 grouping dimensions |
| V007 | error | Draft (uncertified) metric, including via ratio components |
| V008 | warn | Draft metric run with explicit override |
| V101 | error/pass | Grouped totals of additive metrics equal an independently computed ungrouped total |
| V102 | warn | Rows with fewer than 30 players actually measured (not rows scanned) |
| V103 | warn | Filters matched no players |
| V201 | pass/warn | Cohort maturity: players too new for the metric are excluded and counted; warns when no one is old enough (n/a, never 0%) |
| V202 | pass/warn | Comparable mix: a group's plan or sign-up-quarter mix differs from the overall mix by more than 15 points (skips a covariate the query already groups or filters on) |
| V010-V013 | pass | Positive confirmations shown to the user |

## Data model
One table, `players`: `player_id, signup_date, signup_month, signup_quarter, channel, plan, platform, mature_d30, mature_d90, active_d30, active_d90, paid_d90`. 9,557 rows, sign-ups across calendar 2025, as of 2025-12-31. Outcomes are set only for players old enough (`mature_dN`), so recent cohorts are structurally unmeasured rather than "inactive". Invented patterns (TV Show retains best, Social Ads leans annual, a November Social Ads promotion, a very small Podcast channel) exist so that each check has something real to catch.

## Metric kinds
- `count`: with optional conditions (all must hold). Example: active at day 90 = mature_d90 = 1 AND active_d90 = 1.
- `sum`: signed column terms (kept for extensibility).
- `ratio`: numerator and denominator must be `sum`/`count` metrics. Evaluated as total/total per group. For count/count ratios the result carries the numerator, denominator and a 95% Wilson range.

## Extension points (Scope 2)
- **LLM planner**: implement `Planner`; keep validation, brief and audit unchanged. Constrain output to the `QuerySpec` JSON schema and pass the registry as context. Needs a key or server-side proxy, which a static public demo cannot hold.
- **More datasets**: replace the single-table assumption (`dataset.table`) with adapters; the dataset-selection step of the journey becomes real only then.
- **Real database**: replace `execute.ts` row accumulation with generated SQL; keep `validateSpec` and `validateResult`.
- **Cost and payback metrics**: would let the brief move from "does not justify moving budget" to a quantified comparison.

## Testing strategy
`tests/core.test.ts` is grouped by acceptance-criteria ranges, with hand-computed counts and retention, a test that proves ratio-of-sums differs from average-of-ratios on this data, maturity and mix checks, brief content, causal numbers checked against the raw rows, and audit replay with tamper detection. `tests/a11y.test.ts` runs axe over every UI state in jsdom. `e2e/queryforge.spec.ts` runs the full journey, a keyboard-only journey, each outcome, axe with contrast, addresses and focus, reflow and privacy, in real Chrome by default and in Firefox and WebKit through `E2E_BROWSER`. `tests/head.test.ts` checks the title, share tags, picture and icon.

## Statistical method, and what it does not show
**Intervals.** Ratio-of-counts metrics (the three retention metrics) show a 95% Wilson score interval (z = 1.96) in `execute.ts`, computed per result row from that row's own counts: successes = the numerator count (for day-90 retention, players who are active at day 90), n = the denominator count (players at least 90 days old at the as-of date, matching the query's filters and the row's group). The interval answers one narrow question: how much would this one rate move from sampling noise alone if the players in the row were a random draw. It treats players as independent.

**Cohort exclusions are applied consistently.** The numerator and the denominator both require the maturity flag (`mature_d90 = 1`), so a player too new to have a day 90 is in neither. The sample size shown, the interval, the small-sample check (V102) and the "Recent players not counted" check (V201) all use that same measured denominator, not rows scanned.

**What the intervals do not do.**
- They are per-row, not a formal test of the difference between two groups. "The ranges do not overlap" is a rough, conventional reading: it is stronger evidence of a real gap than overlap, but it is not a hypothesis test and carries no correction for comparing six channels at once.
- They do not adjust for who joined. Non-overlapping intervals say the gap is unlikely to be sampling noise. They say nothing about why it exists.
- They do not make the comparison causal. Channels attract different people, and groups can differ in pass mix and sign-up timing. V202 flags a group whose plan or sign-up-quarter mix differs from the overall mix by more than 15 points, and the brief names it. In the synthetic data, TV Show and Social Ads also differ within each plan, but that is a property of how the data was generated and is not shown to a visitor as proof of anything.
- Retention is an association between channel and later behavior, not an estimate of what a channel causes. Nothing here estimates a causal effect. The causal response lists what would be needed (a randomized holdout or staged rollout) and examines the data descriptively.
