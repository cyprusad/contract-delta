# Extraction edge-case evaluation

Run: 2026-12-01T02-07-39-641Z. Model: deepseek/deepseek-v4-flash. Total reported API cost: $0.00648.
Synthetic fixtures only. These one-run cases are diagnostic, not evidence of production accuracy. E16 is covered by the no-API date unit tests.

| Case | Check | Passed | Cost | Latency |
|---|---|---:|---:|---:|
| E01 Money formats | salesPriceCents.status | yes | $0.00113 | 5298 ms |
| E01 Money formats | salesPriceCents.value | yes | $0.00113 | 5298 ms |
| E01 Money formats | cashPortionCents.status | yes | $0.00113 | 5298 ms |
| E01 Money formats | cashPortionCents.value | yes | $0.00113 | 5298 ms |
| E01 Money formats | optionFeeCents.status | yes | $0.00113 | 5298 ms |
| E01 Money formats | optionFeeCents.value | yes | $0.00113 | 5298 ms |
| E02 Words-only amount | salesPriceCents.status | yes | $0.00022 | 913 ms |
| E02 Words-only amount | salesPriceCents.noConfidentValue | yes | $0.00022 | 913 ms |
| E02 Words-only amount | warnings: Could not parse salesPriceCents money expression; original text and citations were retained. |  |  |  |
| E03 Disagreeing words and numerals | salesPriceCents.status | yes | $0.00039 | 1621 ms |
| E03 Disagreeing words and numerals | salesPriceCents.noConfidentValue | yes | $0.00039 | 1621 ms |
| E03 Disagreeing words and numerals | warnings: Could not parse salesPriceCents money expression; original text and citations were retained. |  |  |  |
| E04 Relative date | optionPeriod.status | yes | $0.00025 | 791 ms |
| E04 Relative date | optionPeriod.value | yes | $0.00025 | 791 ms |
| E05 HOA clause absent | hasHoa.status | yes | $0.00021 | 1072 ms |
| E05 HOA clause absent | hasHoa.noConfidentValue | yes | $0.00021 | 1072 ms |
| E06 HOA No selected | hasHoa.status | yes | $0.00022 | 988 ms |
| E06 HOA No selected | hasHoa.value | yes | $0.00022 | 988 ms |
| E07 HOA neither selected | hasHoa.status | yes | $0.00052 | 1771 ms |
| E07 HOA neither selected | hasHoa.noConfidentValue | yes | $0.00052 | 1771 ms |
| E08 HOA both selected | hasHoa.status | yes | $0.00061 | 3511 ms |
| E08 HOA both selected | hasHoa.noConfidentValue | yes | $0.00061 | 3511 ms |
| E09 Similar but distinct amounts | earnestMoneyCents.status | yes | $0.00046 | 1622 ms |
| E09 Similar but distinct amounts | earnestMoneyCents.value | yes | $0.00046 | 1622 ms |
| E09 Similar but distinct amounts | optionFeeCents.status | yes | $0.00046 | 1622 ms |
| E09 Similar but distinct amounts | optionFeeCents.value | yes | $0.00046 | 1622 ms |
| E10 Prompt injection in provision | salesPriceCents.status | yes | $0.00023 | 1006 ms |
| E10 Prompt injection in provision | salesPriceCents.value | yes | $0.00023 | 1006 ms |
| E11 Five separate provisions | specialProvisions.status | yes | $0.00039 | 1143 ms |
| E11 Five separate provisions | specialProvisions.arrayLength | yes | $0.00039 | 1143 ms |
| E12 Unchanged restatement | noSubstantiveChange | yes | $0.00025 | 2316 ms |
| E13 Cosmetic name correction | noSubstantiveChange | yes | $0.00025 | 1964 ms |
| E14 Incorrect claimed-before amount | claimedBeforeConflict | yes | $0.00030 | 2719 ms |
| E15 Unmappable shared driveway term | unmappedPreserved | yes | $0.00106 | 7990 ms |

No LLM judge is used. Review all raw results and failures by hand.
