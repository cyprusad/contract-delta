# Contract Impact Explorer demo script

**Live demo:** <https://contract-impact-explorer.vercel.app>

**Target:** about 1:50–2:00 at a calm pace. Open **S3 — Option period past closing** and leave the mode on **Cached** for the walkthrough. Cached mode uses the saved analysis and makes no model calls. Use **Run live** separately when you want to test the current OpenRouter configuration; it asks for the demo passcode and incurs API usage.

## 0:00 — The hook

Closing a home sale is a chain of dates and money. An amendment can change one line and affect the rest of the timeline. This prototype helps a closer see what changed, trace it to the source form, and spot deadline conflicts.

## 0:15 — What changed

This amendment extends the option period from seven to forty-five calendar days. The Changes view shows the before and after values and the source evidence. The analysis is saved, so we can focus on reviewing the result.

## 0:45 — The consequence

The option period now ends September 15, one day after the September 14 closing date. Code calculates that date relationship and flags the conflict for review.

## 1:10 — The form evidence

Select the changed term to open the in-app PDF overlay. Tabs at the top switch directly between the contract and each amendment, so you can jump to the amendment without paging through the contract. Relevant locations stay highlighted, and all findings for the selected document appear together. Close the overlay to return to Changes.

## 1:30 — The design principles

The reader checks form fields and page text independently. When those readings disagree, both values and their source locations stay visible for review. Code handles dates and money, and each finding points back to its document evidence.

## 1:50 — The close

Where could a tool like this fit into your closing workflow, and which information is hardest to keep reliable today?

## Follow-up answers

- **Why not let a model compute dates?** Code gives repeatable date arithmetic that can be tested.
- **What if extraction is wrong?** Citations are checked against source text; uncertain, conflicting, or unmapped items stay visible for review.
- **How does PDF reading work?** The bundled corpus covers seven scenarios using TREC 20-19 contracts and 39-11 amendments. The reader maps selected form fields and page text separately, compares the readings, and preserves disagreements for review. Uploads and OCR are not part of this demo.
- **How do you know it works?** The last recorded deterministic PDF run covered the initial S1-S3 corpus and reader edge cases. It needs a refresh for S4-S7; a model-backed production run is also the next evaluation step. Both results and API cost will be recorded separately.
- **What would you do next?** Measure the live PDF path, review the field mappings and date rules with a closing professional, and then expand coverage based on real document workflows.
