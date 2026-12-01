# Model evaluation results

Run: 2026-12-01T22-30-21-506Z. Synthetic scenarios only; this small benchmark is not evidence of production accuracy.
Each scenario ran 1 times per model. Raw responses are stored under `fixtures/eval-runs/2026-12-01T22-30-21-506Z/`.

| Model | Valid runs | Failed runs | Mean latency | Latency spread | Total cost | Base hallucinations | Citation validity | Rule failures | Cosmetic pass | Explanation pass | Explanation flags (numbers/legal/length/field) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| deepseek/deepseek-v4-flash | 7 | 0 | 16096 ms | 6595–24877 ms | $0.0050 | 0 | 100.0% | 1 | 6 | 5 | 0/0/0/2 |
| z-ai/glm-5.3-flash | 6 | 1 | 13510 ms | 9517–21909 ms | $0.0124 | 0 | 100.0% | 1 | 5 | 3 | 2/0/0/2 |
| google/gemini-3.1-flash-lite | 6 | 1 | 4412 ms | 3542–5319 ms | $0.0377 | 0 | 100.0% | 1 | 5 | 4 | 0/0/0/2 |

Across the seven scenarios, change outcomes were DeepSeek **7 TP / 1 FP / 0 FN**, GLM **7 / 1 / 0**, and Gemini **6 / 2 / 1**. All three produced one false positive on S4's cosmetic change. GLM's S7 explanation exhausted retries after empty responses; Gemini's S3 amendment extraction exhausted retries on an invalid `optionPeriod` value. DeepSeek had no failed runs. The valid runs had no confident base-field hallucinations and 100% citation validity under the deterministic checker.

The matrix ran once per model per scenario using the Vercel Production environment variables via `vercel env run`. The evaluation harness itself ran locally and sent calls to OpenRouter; this is separate from the hosted runtime check below.

## Production Vercel runtime check

The deployed `/api/analyze` endpoint completed S3 with the production model pair (DeepSeek V4 Flash extraction, GLM 5.3 Flash explanation) after its function timeout was raised to 120 seconds. The response reported **$0.00654**, **77,174 tokens**, and **82.1 seconds**. It also warned that source locations could not be found for several text citations and that the form and page-text readings disagreed on `titlePolicyPaidBy`; those items need review.

The first S3 request, under the former 60-second timeout, timed out before returning an analysis result. Its partial API cost was not returned and is excluded from the totals below. **Recorded costs:** model matrix $0.05508 + edge cases $0.00903 + successful Vercel S3 run $0.00654 = **$0.07065**, plus any unreported partial cost from the timed-out request. The PDF corpus checks make no model calls.

## Limits

- All documents and answer keys are synthetic; the set is small and cannot establish real-world contract accuracy.
- S1–S4 are development scenarios. S5–S7 are holdout scenarios, but running all prompts on all cases makes reported scores a diagnostic rather than a blind test.
- Explanation flags count unsupported numeric tokens, banned legal-conclusion phrases, text over 400 characters, and explanations that omit a related-field label. No LLM judge is used.
- Review raw outputs and failures by hand. Do not select a runtime model from aggregate scores alone.
