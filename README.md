# Contract Impact Explorer

A local prototype for reviewing changes between synthetic Texas-style residential purchase contracts and amendments. It extracts cited terms, applies amendments in order, runs deterministic checks for date and money relationships, and summarizes potential closing impacts.

This is a demonstration, not legal advice or a transaction system. Every example in the repository is synthetic. The app does not accept uploaded PDFs. It includes a rendered synthetic TREC packet for S3 as visual evidence; its highlight is hand-mapped. A local PDF.js reader and partial field mappings are being built against the generated S1-S3 corpus. Downloaded official TREC reference forms and unsigned synthetic fills are in `docs/reference/trec/`.

## Run locally

Requirements: Node.js 22.13 or later and npm.

```sh
npm install
npm run dev
```

Open <http://localhost:3000>. Cached mode works offline and requires no environment variables. Select a scenario from the dropdown to inspect the original contract, amendments, changed terms, citations, review findings, and closing timeline.

To run a fresh model analysis, create `.env.local` from `.env.example` and set:

```dotenv
OPENROUTER_API_KEY=your_openrouter_key
MODEL_EXTRACT=z-ai/glm-5.3-flash
MODEL_EXPLAIN=deepseek/deepseek-v4-flash
DEMO_PASSCODE=choose_a_local_passcode
```

The key stays on the server. The live button prompts for the passcode and sends it in a request header. Live runs use OpenRouter and may incur charges. Model calls are limited to Gemini Flash Lite, DeepSeek, GLM, and Kimi model namespaces. Claude and OpenAI model calls are rejected by the app and evaluation script. Cached analysis and PDF form filling do not call a model API. Historical evaluation results may include older runs from other providers; see [the evaluation report](docs/eval-results.md).

## How it works

```text
contract text → five focused extraction calls → typed terms with citations
amendments → extracted changes → code applies changes and checks conflicts
term diffs → deterministic rules → plain-language explanations → review UI
```

The model extracts the words and cites their clauses. Code parses money into integer cents, resolves dates, compares versions, and runs the rule checks. Missing or unclear values remain visible as missing or unclear; unmapped changes go to human review.

The UI includes a version stepper, previous/original comparison, changed-term table, source excerpts, needs-review panel, finding cards, before/after closing timelines, and a hand-mapped form evidence panel for S3. It works from committed cached results when OpenRouter is unavailable.

## Scenarios and evaluation

The sample scenarios are in `fixtures/scenarios/`; cached analyses are in `fixtures/results/`. Expected answers are hand-written synthetic fixtures. The eval harness scores base-field extraction, amendment changes, unmapped changes, citations, expected and forbidden rules, latency, cost, and repeat variance.

```sh
npm test
npm run build
npm run eval -- --models deepseek/deepseek-v4-flash,z-ai/glm-5.3-flash,google/gemini-3.1-flash-lite
npm run eval:cases
npm run eval:pdf
```

The live eval requires `OPENROUTER_API_KEY`; it runs each scenario three times per model by default, writes raw results under `fixtures/eval-runs/`, and updates `docs/eval-results.md`. Set `EVAL_REPEATS=1` for a short diagnostic run or `EVAL_SCENARIOS=s1-closing-date` to focus on one scenario. It also checks explanation grounding, legal-conclusion wording, length, and field references deterministically; it does not use a model judge. `npm run eval:cases` runs the additional E01–E15 extraction and amendment cases once against DeepSeek V4 Flash by default and writes `docs/eval-case-results.md`; E16 is covered by the date unit tests. Calls are billable, so start with one repeat and a single scenario before running the full comparison.

The evaluation is only a small synthetic diagnostic. In the latest three-repeat run, all candidates had zero confident base-field hallucinations. GLM 5.3 Flash found 21 expected amendment changes with no misses across 19 valid runs and cost $0.0384; DeepSeek V4 Flash found 18 with 3 misses across 18 valid runs and cost $0.0160; Gemini Flash Lite found 18 with 3 misses across 18 valid runs and cost $0.1132. Gemini cost more without improving the result. GLM is the default extractor for its better change coverage, while DeepSeek handles explanations because GLM returned intermittent empty explanation responses in the live check. The focused E01–E15 suite passed after deterministic parsing fixes using one DeepSeek run per case; E16 is covered by the date unit tests. The mixed configuration was verified in one local live run, but has not received a full model comparison. These are synthetic diagnostics, not evidence of real-world accuracy. Review failures by hand and have a real-estate closing professional review the rules and expected answers. The models are selected for adequate structured extraction at low cost, not frontier reasoning.

## Texas forms and source material

The repository includes official TREC reference PDFs for a focused resale workflow set, unsigned synthetic fills, and a generated S1–S3 PDF corpus. See [`docs/reference/trec/README.md`](docs/reference/trec/README.md) and the [reader inventory](docs/reference/trec/inventory/README.md) for versions, sources, mappings, and limitations. Appendix B PDF ingestion is in progress: PDF.js reads page text, AcroForm values, and source geometry locally; partial 20-19/39-11 mappings, deterministic reconciliation, page-image highlights, PDF links, coverage UI, and no-model S1–S3 checks are in place. Live runs on these three scenarios use flattened PDF page text; cached runs remain available without model calls. The live `AnalysisResult` is not yet reconciled with AcroForm readings. Confirm form versions, terms, field coverage, and day-counting behavior before adapting the schema to real forms.

## Known limits

- Synthetic fixtures are few and are not representative of completed transactions.
- No PDF upload; current AcroForm extraction is partial, OCR is detection only, and the live analysis output is not yet reconciled with the deterministic form reading. No title commitment or survey support.
- Rule and day-counting behavior needs review by a Texas real-estate closing professional.
- The in-memory rate limit and cache are per server instance; there is no database or audit log.
- No production deployment has been made. Run and review locally before deciding whether to deploy.
