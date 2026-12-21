# Decisions (ADRs)

## ADR-001: Static, client-side app
- **Options:** (a) Python/FastAPI backend + DB, (b) Node server, (c) static app with in-browser engine.
- **Chosen:** (c).
- **Why:** Free hosting, instant public demo, no secrets, no way to touch external systems. Strongest fit for the IP-safety goal.
- **Cost:** Not a real database; scale is toy-sized. The SQL shown is generated but not executed. Documented honestly in the README and UI.

## ADR-002: Structured query spec, no free-form SQL
- **Why:** Guarantees every number comes from a registry definition. Makes validation total, and makes injection impossible by construction.
- **Cost:** Less flexible than "ask anything". That limitation is the product's point.

## ADR-003: Rule-based planner behind an interface
- **Options:** Call an LLM API; bundle a small model; deterministic rules.
- **Chosen:** Rules, with a `Planner` interface.
- **Why:** A public demo with no key, no cost, no flakiness, and reproducible tests. The trust story (guardrails) is the same either way.
- **Cost:** A fixed vocabulary. The UI states plainly that it is not an LLM, to avoid overclaiming.

## ADR-004: Refuse rather than guess
- Undefined terms ("profit", "margin", ...) and unmatched questions are refused with suggestions. A wrong confident number is worse than no number for a governance product.
- **Cost:** Some answerable questions get refused; the suggestion list mitigates this.

## ADR-005: Draft metrics are blocked, with an explicit override
- Draft status propagates through ratio components. An override exists so the demo shows the control and the warning, but it is never set by the planner.

## ADR-006: Ratios are computed from summed components
- Averaging per-group ratios is a classic reporting error. Ratio metrics reference component metrics and are evaluated as total/total. A test proves the difference on this data.

## ADR-007: Reconciliation uses an independent path
- The ungrouped total is computed in a separate accumulation from the grouped path, so the check can catch grouping bugs instead of being tautological. Honest limitation: it shares the same per-row contribution function, so a wrong metric definition would not be caught here (that is what the hand-computed-total tests are for).

## ADR-008: Vanilla TypeScript UI, no framework
- Small surface, tiny bundle (about 10 kB gzipped JS), few dependencies, easy to audit. DOM built with a helper that uses `textContent` only.
- **Cost:** Manual rendering code; would revisit with React if the UI grows.

## ADR-009: Amounts stored as dollars (floats) with a tolerance
- Cents-as-integers would be exact but complicates display and SQL. Reconciliation uses a 1-cent / 1e-9 relative tolerance.

## ADR-010: Small-sample threshold of 30
- A conventional rule of thumb, not a statistical guarantee. Rows under it are flagged, not hidden.

## ADR: End-to-end tests drive the installed Chrome against the production build
- Rejected: downloading Playwright's bundled browsers (large; Chrome is already on developers' machines and CI runners) and testing the dev server (visitors get the built artifact). Real Chrome gives colour contrast and layout, which jsdom cannot. Cost: Chrome only.

## Later list
LLM planner; real SQL engine (e.g. DuckDB-WASM); saved views; export; multi-table joins; Firefox and Safari E2E; user-defined metrics.
