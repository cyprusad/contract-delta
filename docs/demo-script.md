# Contract Impact Explorer demo script

**Live demo:** <https://contract-impact-explorer.vercel.app>

## Before you start

- Open the app and select **S3 — Option period past closing**.
- Use **Cached** for a fast, repeatable walkthrough. It loads the saved analysis without model calls.
- If you want a fresh analysis, select **Run live** and enter the Vercel demo passcode. The saved result stays visible while it runs and remains available if the live request fails.
- Start with the **Changes** table visible. Keep the annotated PDF overlay closed until the evidence section.

## Walkthrough · about two minutes

### 0:00 — Why this matters

**Show:** The main review screen.

**Say:** “A contract amendment can change one date, while the effect shows up somewhere else in the transaction. This prototype brings the change, its source, and the deadline impact into one review.”

### 0:20 — What changed

**Show:** The S3 changed-term row and its before/after values.

**Say:** “Here, the option period changes from seven to forty-five days. The change is shown alongside the source evidence, so I can see what the amendment says and what value the system read.”

### 0:45 — What it affects

**Show:** The closing timeline and the related finding.

**Say:** “That extension moves the option deadline to September 15, one day after the September 14 closing date. The date arithmetic is handled by code, and the conflict is surfaced for review.”

### 1:10 — Where it came from

**Show:** Select the changed term to open the annotated PDF overlay. Click the **Contract** and **Amendment 1** tabs at the top.

**Say:** “I can open the source right here, without leaving the review. These tabs jump directly between the agreement and its amendment. The highlights keep the same colors: rose for the earlier value and green for the amended value. The evidence list shows the extracted text beside its location on the page.”

### 1:40 — How a reviewer uses it

**Show:** Close the overlay and return to Changes and the related finding.

**Say:** “The goal is to make review quicker while keeping the source close. When a field is unclear or a change is outside the mapped terms, it stays visible for a person to review.”

### 1:55 — Close

**Say:** “Where would this fit in your closing workflow, and which changes are hardest to catch today?”

## Likely questions

- **How does the PDF view work?** The app reads the bundled TREC contract and amendment PDFs. It reads mapped form fields and page text as separate sources and attaches their locations to the evidence. PDF upload and OCR are not part of this demo.
- **What happens when a change is unclear or unmapped?** It remains visible for human review instead of being silently converted into a structured value.
- **What does Cached mean?** It displays a saved scenario analysis and makes no model calls. Run live analyzes the selected bundled PDF documents using the configured OpenRouter models.
- **What happens to the findings if I switch documents?** The tabs switch between the agreement and each amendment; all relevant annotations for the selected document remain visible together.
- **What would you add next?** Support more form fields and document types based on the team's actual review workflow.
