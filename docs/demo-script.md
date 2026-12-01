# Contract Impact Explorer demo script

Target: about 1:50–2:00 at a calm pace. Start in cached mode with **S3 — Option period past closing**.

## 0:00 — The hook

Closing a home sale is a chain of dates and money. An amendment can change one line and affect the rest of the timeline. This prototype helps a closer spot what changed, where it came from, and which dates need attention.

## 0:15 — What changed

This amendment extends the option period from seven to forty-five calendar days. Here are the before and after values and the source text. The cached analysis is ready to review; code checks the date relationship and verifies citations.

## 0:45 — The consequence

The option period now ends September 15, one day after the September 14 closing date. That is a deterministic rule check, not an AI conclusion. It is marked critical so the conflict is easy to spot.

## 1:10 — The form evidence

Select the changed term to open its annotated PDF overlay. The contract and amendment views show the before and after source locations, with quotes and the reader method beside the page. Close the overlay to return to the changes list.

## 1:30 — The design principles

The model reads contract language; code handles dates and money. Changed terms point back to their source. When the form reading and page-text reading disagree, both values stay visible for review.

## 1:50 — The close

Where could a tool like this fit into your closing workflow, and which information is hardest to keep reliable today?

## Follow-up answers

- **Why not let a model compute dates?** Code gives repeatable date arithmetic that can be tested.
- **What if extraction is wrong?** Citations are checked against source text; uncertain or unmapped items stay visible for review.
- **How does PDF reading work?** The current reader handles the bundled TREC 20-19 and 39-11 revisions. It reads mapped form fields and page text separately, compares them, and preserves disagreements for review.
- **How do you know it works?** The deterministic PDF suite checks the three scenarios and synthetic edge cases. Model-backed PDF parity and testing with a broader document set remain future work.
