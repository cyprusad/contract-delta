# Contract Impact Explorer demo script

Target: about 1:50–2:00 at a calm pace. Use cached mode and select **S3 — Option period past closing**.

## 0:00 — The hook

Closing a home sale is a chain of dates and money. An amendment changes one line, and the consequences can land in other clauses. I built this small prototype to explore how a closer could review those changes faster. The examples are synthetic, and this is not legal advice.

## 0:15 — What changed

This amendment extends the option period from seven to forty-five calendar days. Here are the before and after values and the source text. The analysis itself uses cached text examples. Code checks the date relationship and verifies citations; it flags anything that needs a person to review.

## 0:45 — The consequence

The option period now ends September 15, one day after the September 14 closing date. That is a deterministic rule check, not an AI conclusion. It is marked critical so the conflict is easy to spot.

## 1:10 — The form evidence

Here is the corresponding place on the synthetic TREC amendment. I mapped this location by hand for the demo. The app does not read the PDF automatically. The next phase is to compare structured form fields with independently read page text and send disagreements to a person.

## 1:30 — The design principles

Code handles dates and money. Changes cite their source. Anything the system cannot map goes to human review instead of being guessed. The examples are synthetic, so I would validate the rules with closing professionals before relying on them.

## 1:50 — The close

Where could a tool like this fit into your closing workflow, and which information is hardest to keep reliable today?

## Follow-up answers

- **Why not let a model compute dates?** Code gives repeatable date arithmetic that can be tested.
- **What if extraction is wrong?** Citations are checked against source text; uncertain or unmapped items stay visible for review.
- **How would you handle real PDFs?** Read form fields and page text independently, compare the results, then send conflicts to a reviewer.
- **How do you know it works?** The current eval measures performance on synthetic fixtures. Real documents and professional review are still needed.
