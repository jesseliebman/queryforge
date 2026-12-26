# QueryForge

It fits separate data sources together, says what can't be matched, and drafts a checked report. The company and data are made up. The rules are in `src/core/`, each launch's data and words in `src/launches/`, and the screens in `src/ui/`.

## The job
- This is a round of small, specific changes. Don't rebuild a screen, rename a product or add a concept unless the task says to.
- Start a new branch from the latest `main`. One pull request per session. Don't merge it: a push to `main` deploys the site.

## Facts
- Never invent a fact about Jesse, a job or a result. If one is missing, leave the line out and list it at the end.
- Never name an employer.
- If Jesse pastes a block of facts, never commit the block. Nothing marked DON'T PUBLISH goes in a file, a commit or a pull request.

## Words
- Plain, short, first person. Sentence case. Explain any technical term.
- Tests hold approved wording and career facts. If the task changes one, update the test and say why in the commit. Never delete or skip a test to get a pass.
- Write each real decision in `docs/DECISIONS.md`: what was chosen, what was rejected and what it cost.

## Commands
Node 22 or later.

```bash
npm ci              # install
npm run typecheck
npm test            # unit tests
npm run build       # type check, then writes dist/
npm run e2e         # builds again, then tests in installed Chrome
npm run dev         # http://localhost:5173
npm run preview     # serves dist/ at http://localhost:4173
```

To test the `dist/` you already built: `E2E_PREBUILT=1 npm run e2e`.

## Before you finish
1. Run the type check, unit tests, build and browser tests, in that order. All four have to pass.
2. Open every changed screen at 345x740 and 1440x900, and look at it.
3. End with three lists: done, not done and why, and what Jesse has to decide.

## Keep these
A change that weakens one of these needs Jesse's say.
- One version. A new idea is a path in this app, never a second app beside it.
- "What this report can't tell you."
- Numbers you can press.
- The AI / rule / person labels.
- No report when a check fails.
- The partner copy that leaves out ad spend.
- "Three files landed. One is wrong."
- Back and reload work, links can be shared, focus outlines are clear, and nothing scrolls sideways at 320px.
