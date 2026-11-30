# Model evaluation results

Run: 2026-11-30T20-39-32-115Z. Synthetic scenarios only; this small benchmark is not evidence of production accuracy.
Each scenario ran 3 times per model. Raw responses are stored under `fixtures/eval-runs/2026-11-30T20-39-32-115Z/`.

| Model | Valid runs | Failed runs | Mean latency | Valid-run spread | Total cost | Base hallucinations | Citation validity | Rule failures |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| google/gemini-2.5-flash-lite | 21 | 0 | 3174 ms | 2476–4094 ms | $0.0214 | 0 | 100.0% | 3 |
| openai/gpt-4.1-mini | 21 | 0 | 8863 ms | 6857–13749 ms | $0.0816 | 0 | 100.0% | 3 |
| anthropic/claude-haiku-4.5 | 10 | 11 | 4358 ms | 3329–8381 ms | $0.3254 | 0 | 92.9% | 3 |

## Reading this run

- Gemini 2.5 Flash Lite and GPT-4.1 Mini completed all 21 runs. Both had zero base hallucinations, 100% verified citations, and passed S1–S3 plus S5–S7 rule checks.
- All three models classified the S4 party-name spelling correction as an unmapped substantive change. This fails the synthetic expected answer and needs fixture/domain review before model selection.
- Claude Haiku 4.5 completed only 10 of 21 runs. The rest hit OpenRouter in-flight credit limits, so its comparison is incomplete and its cost/latency are not directly comparable.
- Gemini remains the provisional local-demo model because its tested quality matched GPT-4.1 Mini on the complete scenarios at lower measured cost and latency. This is not a production model choice.

## Limits

- All documents and answer keys are synthetic; the set is small and cannot establish real-world contract accuracy.
- S1–S4 are development scenarios. S5–S7 are holdout scenarios, but prompt tuning and evaluation on the same small set make these diagnostic results, not a blind test.
- Review raw outputs and failures by hand. Do not select a runtime model from aggregate scores alone.
