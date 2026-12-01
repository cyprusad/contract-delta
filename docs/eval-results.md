# Model evaluation results

Run: 2026-12-01T01-37-56-353Z. Synthetic scenarios only; this small benchmark is not evidence of production accuracy.
Each scenario ran 3 times per model. Raw responses are stored under `fixtures/eval-runs/2026-12-01T01-37-56-353Z/`.

This comparison predates the deterministic money punctuation, uniquely quoted citation recovery, and checkbox/special-provision normalization fixes. The current edge-case run is in [eval-case-results.md](eval-case-results.md); re-run the full matrix before treating these scores as the final model ranking.

| Model | Valid runs | Failed runs | Mean latency | Latency spread | Total cost | Base hallucinations | Citation validity | Rule failures | Cosmetic pass | Explanation pass | Explanation flags (numbers/legal/length/field) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| z-ai/glm-5.3-flash | 19 | 2 | 23109 ms | 9121–37413 ms | $0.0384 | 0 | 88.0% | 6 | 16 | 10 | 2/0/2/7 |
| deepseek/deepseek-v4-flash | 18 | 3 | 6467 ms | 2512–14422 ms | $0.0160 | 0 | 88.3% | 3 | 15 | 12 | 0/0/0/6 |
| google/gemini-3.1-flash-lite | 18 | 3 | 4864 ms | 3552–11323 ms | $0.1132 | 0 | 87.4% | 3 | 15 | 12 | 0/0/0/6 |

## Limits

- All documents and answer keys are synthetic; the set is small and cannot establish real-world contract accuracy.
- S1–S4 are development scenarios. S5–S7 are holdout scenarios, but running all prompts on all cases makes reported scores a diagnostic rather than a blind test.
- Explanation flags count unsupported numeric tokens, banned legal-conclusion phrases, text over 400 characters, and explanations that omit a related-field label. No LLM judge is used.
- Review raw outputs and failures by hand. Do not select a runtime model from aggregate scores alone.
