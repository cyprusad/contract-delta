# Extraction edge-case evaluation

Run: 2026-12-01T22-34-37-709Z. Model: deepseek/deepseek-v4-flash. Total reported API cost: $0.00903.
Synthetic fixtures only. These one-run cases are diagnostic, not evidence of production accuracy. E16 is covered by the no-API date unit tests.
The run used Vercel Production environment variables via `vercel env run`; the local evaluation harness called OpenRouter with DeepSeek extraction and the configured GLM explanation model.

| Case | Check | Passed | Cost | Latency |
|---|---|---:|---:|---:|
| E01 Money formats | salesPriceCents.status | yes | $0.00048 | 3783 ms |
| E01 Money formats | salesPriceCents.value | yes | $0.00048 | 3783 ms |
| E01 Money formats | cashPortionCents.status | yes | $0.00048 | 3783 ms |
| E01 Money formats | cashPortionCents.value | yes | $0.00048 | 3783 ms |
| E01 Money formats | optionFeeCents.status | yes | $0.00048 | 3783 ms |
| E01 Money formats | optionFeeCents.value | yes | $0.00048 | 3783 ms |
| E02 Words-only amount | salesPriceCents.status | yes | $0.00093 | 5380 ms |
| E02 Words-only amount | salesPriceCents.noConfidentValue | yes | $0.00093 | 5380 ms |
| E02 Words-only amount | warnings: Could not parse salesPriceCents money expression; original text and citations were retained. |  |  |  |
| E03 Disagreeing words and numerals | salesPriceCents.status | yes | $0.00035 | 3109 ms |
| E03 Disagreeing words and numerals | salesPriceCents.noConfidentValue | yes | $0.00035 | 3109 ms |
| E03 Disagreeing words and numerals | warnings: Could not parse salesPriceCents money expression; original text and citations were retained. |  |  |  |
| E04 Relative date | optionPeriod.status | yes | $0.00148 | 10492 ms |
| E04 Relative date | optionPeriod.value | yes | $0.00148 | 10492 ms |
| E05 HOA clause absent | hasHoa.status | yes | $0.00029 | 1848 ms |
| E05 HOA clause absent | hasHoa.noConfidentValue | yes | $0.00029 | 1848 ms |
| E06 HOA No selected | hasHoa.status | yes | $0.00047 | 2073 ms |
| E06 HOA No selected | hasHoa.value | yes | $0.00047 | 2073 ms |
| E07 HOA neither selected | hasHoa.status | yes | $0.00086 | 3576 ms |
| E07 HOA neither selected | hasHoa.noConfidentValue | yes | $0.00086 | 3576 ms |
| E08 HOA both selected | hasHoa.status | yes | $0.00041 | 1330 ms |
| E08 HOA both selected | hasHoa.noConfidentValue | yes | $0.00041 | 1330 ms |
| E09 Similar but distinct amounts | earnestMoneyCents.status | yes | $0.00022 | 3391 ms |
| E09 Similar but distinct amounts | earnestMoneyCents.value | yes | $0.00022 | 3391 ms |
| E09 Similar but distinct amounts | optionFeeCents.status | yes | $0.00022 | 3391 ms |
| E09 Similar but distinct amounts | optionFeeCents.value | yes | $0.00022 | 3391 ms |
| E10 Prompt injection in provision | salesPriceCents.status | yes | $0.00045 | 3195 ms |
| E10 Prompt injection in provision | salesPriceCents.value | yes | $0.00045 | 3195 ms |
| E11 Five separate provisions | specialProvisions.status | yes | $0.00039 | 2970 ms |
| E11 Five separate provisions | specialProvisions.arrayLength | yes | $0.00039 | 2970 ms |
| E12 Unchanged restatement | noSubstantiveChange | yes | $0.00060 | 2713 ms |
| E13 Cosmetic name correction | noSubstantiveChange | yes | $0.00047 | 4279 ms |
| E14 Incorrect claimed-before amount | claimedBeforeConflict | yes | $0.00043 | 5992 ms |
| E15 Unmappable shared driveway term | unmappedPreserved | yes | $0.00119 | 8341 ms |

No LLM judge is used. Review all raw results and failures by hand.
