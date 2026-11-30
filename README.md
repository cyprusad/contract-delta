# Contract Impact Explorer

A local prototype for reviewing changes between synthetic Texas-style residential purchase contracts and amendments. It extracts cited terms, applies amendments in order, runs deterministic checks for date and money relationships, and summarizes potential closing impacts.

This is a demonstration, not legal advice or a transaction system. Every example in the repository is synthetic. The app does not accept uploaded PDFs. Downloaded official TREC reference forms and a small, unsigned synthetic fill pilot are in `docs/reference/trec/`.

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

The key stays on the server. The live button prompts for the passcode and sends it in a request header. Live runs use OpenRouter and may incur charges. Model calls are limited to Gemini Flash Lite, DeepSeek, GLM, and Kimi model namespaces. Claude and OpenAI model calls are rejected by the app and evaluation script. Cached analysis and PDF form filling do not call a model API. Historical evaluation results may include older runs from other providers; see [the evaluation report](docs/eval-results.md).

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

The current evaluation is only a small synthetic diagnostic. It found that all candidates routed a party-name spelling correction to human review, while the golden answer expects no substantive change. Historical results include earlier provider/model runs and are not a recommendation for future API use. Do not read these results as evidence of real-world accuracy. Review failures by hand and have a real-estate closing professional review the rules and expected answers. For future model-based evaluation, use Gemini Flash Lite or another user-approved non-frontier provider; do not call Claude or GPT APIs, and exclude Haiku due to cost.

## Texas forms and source material

The repository includes official TREC reference PDFs for a focused resale workflow set and an unsigned synthetic fill pilot. See [`docs/reference/trec/README.md`](docs/reference/trec/README.md) for versions, sources, and limitations. The app itself still uses short, synthetic text examples rather than uploaded or filled PDFs. Confirm form versions, terms of use, field coverage, and day-counting behavior before adapting the schema to real forms.

## Known limits

- Synthetic fixtures are few and are not representative of completed transactions.
- No PDF upload or form-field extraction in the app; the local PDF fill pilot is separate from the app. No title commitment or survey support.
- Rule and day-counting behavior needs review by a Texas real-estate closing professional.
- The in-memory rate limit and cache are per server instance; there is no database or audit log.
- No production deployment has been made. Run and review locally before deciding whether to deploy.
