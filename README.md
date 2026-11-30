# Contract Impact Explorer

A local prototype for reviewing changes between synthetic Texas-style residential purchase contracts and amendments. It extracts cited terms, applies amendments in order, runs deterministic checks for date and money relationships, and summarizes potential closing impacts.

This is a demonstration, not legal advice or a transaction system. Every example in the repository is synthetic. The app does not accept uploaded PDFs and does not include official TREC form PDFs.

## Run locally

Requirements: Node.js 20 or later and npm.

```sh
npm install
npm run dev
```

Open <http://localhost:3000>. Cached mode works offline and requires no environment variables. Select a scenario from the dropdown to inspect the original contract, amendments, changed terms, citations, review findings, and closing timeline.

To run a fresh model analysis, create `.env.local` from `.env.example` and set:

```dotenv
OPENROUTER_API_KEY=your_openrouter_key
MODEL_EXTRACT=google/gemini-2.5-flash-lite
MODEL_EXPLAIN=google/gemini-2.5-flash-lite
DEMO_PASSCODE=choose_a_local_passcode
```

The key stays on the server. The live button prompts for the passcode and sends it in a request header. Live runs use OpenRouter and may incur charges. The current model is provisional; see [the evaluation report](docs/eval-results.md).

## How it works

```text
contract text → five focused extraction calls → typed terms with citations
amendments → extracted changes → code applies changes and checks conflicts
term diffs → deterministic rules → hedged explanations → review UI
```

The model extracts the words and cites their clauses. Code parses money into integer cents, resolves dates, compares versions, and runs the rule checks. Missing or unclear values remain visible as missing or unclear; unmapped changes go to human review.

The UI includes a version stepper, previous/original comparison, changed-term table, source excerpts, needs-review panel, finding cards, and before/after closing timelines. It works from committed cached results when OpenRouter is unavailable.

## Scenarios and evaluation

The sample scenarios are in `fixtures/scenarios/`; cached analyses are in `fixtures/results/`. Expected answers are hand-written synthetic fixtures. The eval harness scores base-field extraction, amendment changes, unmapped changes, citations, expected and forbidden rules, latency, cost, and repeat variance.

```sh
npm test
npm run build
npm run eval -- --models google/gemini-2.5-flash-lite,openai/gpt-4.1-mini,anthropic/claude-haiku-4.5
```

The live eval requires `OPENROUTER_API_KEY`; it runs each scenario three times per model by default, writes raw results under `fixtures/eval-runs/`, and updates `docs/eval-results.md`. Set `EVAL_REPEATS=1` for a short diagnostic run or `EVAL_SCENARIOS=s1-closing-date` to focus on one scenario.

The current evaluation is only a small synthetic diagnostic. It found that all candidates routed a party-name spelling correction to human review, while the golden answer expects no substantive change. GPT and Gemini passed the other tested rule cases; Claude's run was incomplete because OpenRouter rejected later calls under its in-flight credit limit. Do not read these results as evidence of real-world accuracy. Review failures by hand and have a real-estate closing professional review the rules and expected answers.

## Texas forms and source material

The repository uses short, synthetic text examples rather than copied form language. The official [TREC One to Four Family Residential Contract (Resale)](https://www.trec.texas.gov/forms/one-four-family-residential-contract-resale) and [TREC Amendment to Contract](https://www.trec.texas.gov/forms/amendment) are references for a future form review; their PDFs are not checked into this repository. Confirm form versions, terms of use, field coverage, and day-counting behavior before adapting the schema to real forms.

## Known limits

- Synthetic fixtures are few and are not representative of completed transactions.
- No PDF upload, form-field extraction, title commitment, survey, financing addendum, or HOA addendum support.
- Rule and day-counting behavior needs review by a Texas real-estate closing professional.
- The in-memory rate limit and cache are per server instance; there is no database or audit log.
- No production deployment has been made. Run and review locally before deciding whether to deploy.
