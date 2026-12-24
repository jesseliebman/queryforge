# QueryForge

**From an ambiguous business question to a governed, decision-ready answer.** A fictional media company makes a cartoon, a movie and a game. All of them send people to the game, and a marketer asks, in plain words, which ones send players who stick around. QueryForge notices that "stick around" is ambiguous and makes them choose a governed definition. It then validates the analysis, answers with what the data establishes, what it does not, which decision it informs and what evidence would improve that decision, and exports an audit record that reproduces the result.

> Portfolio project. **Fictional company (Moosetail Media: a cartoon, a movie and a game about a space dog), synthetic data, built from scratch.** No employer code, data, schemas, or branding. The "assistant" is a deterministic **rule-based planner, not an LLM**, and the UI, the audit record and this README say so.

## What it demonstrates
- **Question clarification.** Ambiguous words ("stick around", "retention") require an explicit governed definition (active at day 30, active at day 90, or paid at day 90) before anything is calculated. The options and the choice are recorded.
- **The winner depends on the meaning.** TV Show players are the most likely to still be playing after 90 days. Social Ads players are the most likely to still be paying. The second step of the path puts both side by side, and the third takes out the prepaid passes, which is what turned the result round. That is built into the made-up data, not a finding about real players.
- **Metric registry.** One governed definition per metric (owner, status, allowed dimensions, caveats, and the decision each metric informs and its limits).
- **Validation engine.** Coded checks before and after execution. Errors block; warnings annotate. Includes reconciliation to an independently computed total.
- **Cohort comparability.** Retention only counts players old enough to measure (and says how many were excluded); a group whose plan or sign-up-quarter mix differs from the overall mix is flagged; ratios carry a 95% Wilson range.
- **Executive-first results.** A finding, the two numbers that matter, a visible caution status, the single most consequential limitation and the next decision come first. Context (maturity, comparability, sample size, causality) is next, each caution visible with its reason one click away. The evidence (table, definitions, method, SQL, checks, audit) is underneath.
- **Decision-oriented answers.** Every result has four parts: what the data establishes, what it does not, which decision it can inform, and what additional evidence would improve that decision. Retention results state that retention alone does not justify moving acquisition budget.
- **Causal questions.** "Why did November sign-ups from ads jump?" gets what we know, what we don't, what would establish causality, and what we can examine now, with the examinations computed through the same governed engine. It never claims a cause.
- **Audit record.** Download JSON or readable Markdown: question, definition chosen, query, SQL, lineage, per-row calculations, checks, brief, limitations and data provenance. Replaying it on the regenerated data reproduces the numbers, and tampering is detected.
- **No word is skipped.** If a question contains a word the planner cannot act on ("Germany", "weekend", "second", "excluding"), it stops and names the word. A question about the lowest leads with the lowest.
- **Refusal over guessing.** Undefined terms (LTV, CAC, conversion, churn rate), misleading cuts (paid status by player type) and draft metrics are handled explicitly, with the reason in one sentence and questions that do work.
- **Every screen has an address.** Back, Forward, reload and a copied link show the same question, meaning and result. It is all after the "#", so nothing is sent or stored.
- **LLM-ready seam.** The `Planner` interface lets an LLM replace the rules; its output still hits the same validator. (Adding one would not make arbitrary questions answerable: supported metrics, data and safe query construction are still required.)

## What is real and what is simulated
| Part | Status |
|---|---|
| Registry, validation, reconciliation, maturity and mix checks, Wilson ranges, decision brief, causal examinations, audit export and replay | Real, unit-tested, run in your browser |
| Question understanding | **Rule-based.** A fixed vocabulary of synonyms and triggers; no LLM, no backend |
| SQL | Generated from the registry and shown; the engine executes in memory rather than in a database |
| Data | **Synthetic**, 9,557 players, generated from a fixed seed, as of 2025-12-31 |
| Causal inference | Descriptive examinations only. It tells you what would be needed to establish cause; it does not estimate causal effects |
| Scope | One dataset. Cost, revenue and payback are not in it, which is why the brief says retention alone cannot justify moving budget |

## Try it
Hosted demo: https://jesseliebman.github.io/queryforge/

Locally (Node 22+):

```powershell
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests: core engine, audit, addresses, share tags, and axe accessibility audits of every UI state
npm run e2e      # real-browser tests of the production build (uses your installed Chrome; E2E_CHANNEL=msedge for Edge, E2E_BROWSER=firefox or webkit)
npm run typecheck
npm run build    # static site in dist/
```

Suggested walkthrough (about a minute): press the blue button, choose "Still playing 90 days after joining", then press the next blue button and see the winner change. Open the evidence to see the SQL, read the checks and save the record. Then try the blocked "Paid at day 90 by player type".

## Project layout
```
src/core/        pure TypeScript domain logic (no DOM)
  data.ts        seeded synthetic player generator (a game fed by a TV show, a movie trailer, ads and friends)
  registry.ts    registry loader + validation of the registry itself + fingerprint
  validate.ts    pre/post-execution checks (V001-V008, V101-V103, V201-V202)
  execute.ts     query execution, reconciliation, maturity and mix checks, Wilson ranges, lineage
  sql.ts         SQL generation from registry definitions
  planner.ts     Planner interface + rule-based implementation (ok / clarify / causal / refused)
  brief.ts       decision brief (establishes / does not / informs / evidence needed)
  causal.ts      four-part causal response, computed through the engine
  compare.ts     the leader under each meaning of "stick around", side by side, then without prepaid passes
  nearest.ts     questions that work, offered when one is refused
  audit.ts       audit record, Markdown export, replay and tamper detection
src/registry/metrics.json   the metric registry (metrics, dimensions, concepts, comparability rules)
src/ui/          vanilla TS + CSS interface; route.ts keeps the screen in the address
public/          tab icon and share picture (redraw it with scripts/share-picture.mjs)
tests/           Vitest suite, named by acceptance criterion
e2e/             Playwright journey and outcome tests
docs/            ACCEPTANCE_CRITERIA, ARCHITECTURE, DECISIONS, VERIFICATION
```

## Documentation
- [Acceptance criteria](docs/ACCEPTANCE_CRITERIA.md) (written before the rebuild)
- [Architecture](docs/ARCHITECTURE.md)
- [Decisions and tradeoffs](docs/DECISIONS.md)
- [Verification log](docs/VERIFICATION.md)

## Security and IP notes
- All user text is rendered via `textContent`; no `innerHTML` with user data, no `eval`.
- Queries compile from a structured spec; users cannot submit raw SQL.
- No network calls at runtime, no analytics, no secrets, nothing stored. The question on screen is in the address after "#", which is not sent to a server.

## Deployment
GitHub Pages via `.github/workflows/deploy.yml`, which runs the type check, unit tests, build and browser tests first and uploads the build it tested (enable Pages with "GitHub Actions" as the source). `vite.config.ts` uses a relative `base`, so no per-repo path config is needed.

## Known limitations (by design)
One dataset; rule-based language understanding (a fixed set of phrasings, not an LLM); causal questions are examined descriptively, not estimated; no cost or payback data; no saved views. See "Out of scope" in the acceptance criteria.

## Copyright
© 2026 Jesse Liebman. All rights reserved. This is a portfolio project, not open source: you're welcome to try the demo and read the code, but not to reuse it. See [LICENSE](LICENSE).

The [Overpass](src/ui/fonts/OVERPASS-LICENSE.txt) and [Source Serif](src/ui/fonts/SOURCE-SERIF-LICENSE.txt) fonts keep their own licenses.
