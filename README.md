# QueryForge

**Governed analytics and trustworthy AI-assisted reporting.** Ask a plain-English question about a fictional retailer's orders and get a result with the SQL, the metric lineage, and a visible list of validation checks. If the question can't be answered trustworthily, QueryForge says so instead of guessing.

> Portfolio project. **Fictional company ("Lumen Outfitters"), synthetic data, independently built.** No employer code, data, schemas, or branding. The "assistant" is a deterministic rule-based planner, not an LLM, and is labeled that way in the UI.

## What it demonstrates
- **Metric registry**: one governed source of truth (owner, status, definition, allowed dimensions, caveats).
- **Validation engine**: coded checks (`V001`...) before and after execution. Errors block; warnings annotate.
- **Trust UX**: every result shows interpretation, SQL, lineage, and pass/warn/fail checks.
- **Refusal over guessing**: undefined metrics ("profit"), disallowed cuts, and draft metrics are handled explicitly.
- **LLM-ready seam**: the `Planner` interface lets an LLM replace the rules; its output still hits the same validator.

## Try it
Hosted demo: https://jesseliebman.github.io/queryforge/

Locally (Node 22+):

```powershell
npm install
npm run dev      # http://localhost:5173
npm test         # core, validation and accessibility (axe) tests
npm run e2e      # 18 real-browser tests of the production build (uses your installed Chrome; E2E_CHANNEL=msedge for Edge)
npm run typecheck
npm run build    # static site in dist/
```

Suggested walkthrough (about 60 seconds): run each example in the sidebar. Note the green "all checks passed" result, the amber small-sample warning, the blocked disallowed cut, the draft metric with its explicit override, and the refused "profit margin" question.

## Project layout
```
src/core/        pure TypeScript domain logic (no DOM)
  data.ts        seeded synthetic order generator
  registry.ts    registry loader + validation of the registry itself
  validate.ts    pre/post-execution checks
  execute.ts     query execution, reconciliation inputs, lineage
  sql.ts         SQL generation from registry definitions
  planner.ts     Planner interface + rule-based implementation
src/registry/metrics.json   the metric registry
src/ui/          vanilla TS + CSS interface
tests/           Vitest suite, named by acceptance criterion
docs/            ACCEPTANCE_CRITERIA, ARCHITECTURE, DECISIONS, VERIFICATION
```

## Documentation
- [Acceptance criteria](docs/ACCEPTANCE_CRITERIA.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Decisions and tradeoffs](docs/DECISIONS.md)
- [Verification log](docs/VERIFICATION.md)

## Security and IP notes
- All user text is rendered via `textContent`; no `innerHTML` with user data, no `eval`.
- Queries compile from a structured spec; users cannot submit raw SQL.
- No network calls at runtime, no analytics, no secrets.
- Before you make this repo public: confirm no employer material was used, no real names or metrics appear, and your employment agreement allows personal projects.

## Deployment
GitHub Pages via `.github/workflows/deploy.yml` (enable Pages with "GitHub Actions" as the source). `vite.config.ts` uses a relative `base`, so no per-repo path config is needed.

## Known limitations (by design)
Single table; one year of data; rule-based language understanding (a fixed vocabulary); no saved views or exports. See "Later" in the acceptance criteria.
