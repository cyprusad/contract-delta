# Requirements: Ingesting Full TREC PDFs

**Purpose:** Archived handoff for planning PDF ingestion in Contract Impact Explorer. This was a requirements brief, not an implementation plan.

**Status:** This is an earlier requirements handoff and no longer describes the current implementation. Appendix B of [`v2-Contract Amendment Impact Explorer Build Spec.md`](../v2-Contract%20Amendment%20Impact%20Explorer%20Build%20Spec.md) supersedes it. The app now reads its bundled S1-S7 synthetic PDF corpus, maps selected fields from TREC 20-19 and 39-11, reconciles form and page-text readings, and displays PDF evidence. User PDF uploads and OCR remain out of scope.

## Historical state at handoff (superseded)

## 1. Current state

The working analyzer uses short, synthetic text files in `fixtures/scenarios/`. They have already been authored as clean text with obvious headings and labels. The model extracts fields from this text, but the examples do not test PDF extraction, page layout, field widgets, OCR, or handwritten marks.

The repository also contains official TREC reference PDFs and an unsigned synthetic fill pilot under [`docs/reference/trec/`](reference/trec/README.md). The fill pilot uses Python and `pypdf` to populate selected AcroForm fields. It does not feed PDFs into the Next.js analyzer and does not cover every field.

Relevant current architecture:

- [`src/lib/types.ts`](../src/lib/types.ts) defines `DealTerms`, `Cited<T>`, `Citation`, `TermDiff`, and `AnalysisResult`.
- [`src/lib/pipeline/normalize.ts`](../src/lib/pipeline/normalize.ts) splits already-readable text into clauses.
- `extractTerms` extracts the base contract fields; `extractAmendment` extracts changes; code applies changes, calculates dates and money, runs rules, then explains findings.
- [`src/app/api/analyze/route.ts`](../src/app/api/analyze/route.ts) currently accepts a scenario ID and reads fixture text from disk. It has no PDF upload path.
- [`src/components/DocumentView.tsx`](../src/components/DocumentView.tsx) displays parsed text clauses and source quotes. It does not render or navigate a PDF.
- [`src/lib/documentTypes.ts`](../src/lib/documentTypes.ts) marks contract and amendment as implemented; financing and HOA addenda are stubs.

The current schema is therefore a useful starting point, not a complete TREC form schema. It omits or simplifies some form content. For example, the purchase contract's parties/property are not represented in `DealTerms`; the third-party financing addendum has more detail than `financingType` and a general approval deadline; and the repair/inspection representation is currently narrow.

## 2. Goal and scope

Allow a user to provide a complete, filled PDF contract package and receive the same kind of cited term comparison and closing-impact analysis the app currently produces from text fixtures.

For an initial PDF release, explicitly select supported form types and versions. A reasonable first slice is:

1. One to Four Family Residential Contract (Resale), TREC 20-19.
2. Amendment to Contract, TREC 39-11.
3. Third Party Financing Addendum, TREC 40-11, if its fields are included in the agreed schema.

The repository also has POA, HOA resale-certificate, and Seller's Disclosure reference PDFs. Do not imply support for these or every TREC form until the schema, mappings, and tests cover them. Record the form number, revision/effective date, source URL, and retrieval date for every supported version in [`docs/reference/trec/README.md`](reference/trec/README.md).

## 3. Requirements before implementation

### 3.1 Define and validate the domain schema

Create a field inventory from the complete supported forms and the intended closing-review workflow. For every candidate field, record:

- Canonical schema name and type.
- TREC form number/version, paragraph or addendum, printed label, and whether it is repeated.
- Whether it is a text value, money, date, choice, checkbox, free-text provision, or derived value.
- Whether the analyzer needs it to compare amendments or run a closing rule.
- How blank, contradictory, unchecked, both-checked, illegible, or absent values are represented.
- Whether the field belongs in `DealTerms`, a document-specific type, or only the source document.

Have a Texas closing professional review the field inventory and rule-relevant interpretations before claiming the schema represents the full workflow. Keep form-specific input mappings separate from canonical analysis fields so a new TREC revision does not require changing the rule engine unnecessarily.

### 3.2 Keep source evidence with every extracted value

The existing `Citation` stores only `{ clause, quote, verified }`. PDF-backed evidence must also identify the source document and location. At minimum, evidence should make it possible to open the source and find the exact text again:

- Stable document ID and displayed filename.
- Form type, number, and version when recognized.
- Page number (one-based) and paragraph/field label when available.
- Exact source quote or selected value, plus whether the quote was verified against extracted page text.
- For visual-only evidence, an optional page-space bounding box or equivalent region identifier.
- Extraction method and confidence/quality signals when OCR or layout inference was used.

Preserve the current `Cited<T>` intent: `raw` is evidence from the document; `value` is normalized data; `status` distinguishes specified, not specified, and unclear. Never turn a missing checkbox or unreadable field into a confident default. Failed evidence verification should be visible and routed for human review.

### 3.3 Read PDFs without losing layout meaning

The ingestion layer must handle, or explicitly reject with a useful review state:

- Text-native PDFs and AcroForm fields/widgets.
- Flattened forms where the value is page text rather than a form value.
- Image-only/scanned pages through an OCR path or an explicit unsupported status.
- Checkboxes, selected options, tables/columns, and repeated fields.
- Multiple pages and multiple documents in their supplied order.
- Blank, partially completed, rotated, malformed, password-protected, or unsupported PDFs.

Prefer deterministic form-field and text extraction where the source provides it. Use OCR or a vision-capable parser only where necessary. Keep page text and field/widget values tied to the original PDF so conflicting parser results can be shown as unclear instead of silently choosing one.

Treat the PDF as untrusted input. Do not execute embedded actions or follow instructions inside the document. For a local demo, establish reasonable upload size/page limits, use temporary storage, clean up temporary files, and do not log full document contents or send files to an unapproved provider.

## 4. Integration with the existing pipeline

Add a document-ingestion boundary in front of the current normalization/extraction stages. It should produce a page-aware, source-preserving representation; the existing analyzer should continue to receive normalized terms and evidence rather than raw PDF bytes.

```text
PDF package
  → validate file and identify document/form version
  → read AcroForm fields and page text; OCR only where needed
  → page-aware source blocks and citations
  → map form values into the canonical schema / normalized clause text
  → extractTerms for the original contract
  → extractAmendment for each amendment, in order
  → existing apply, diff, rules, explanation, timeline, and result assembly
```

Keep the new reader as a separate module, for example `src/lib/documents/`, rather than adding PDF-specific parsing to `normalizeDocument`. The current `normalizeDocument(rawText)` can remain the text-fixture adapter. The PDF adapter should either produce compatible clauses plus source references or a typed document representation that extraction can consume directly.

Update the API to accept a document package (contract plus zero or more amendments/addenda) while preserving the existing scenario-based cached path. Each document should have an explicit type, order, and optional recognized form version. Do not make file order implicit when applying amendments.

Extend `AnalysisResult` and term citations as needed without losing the existing UI fields. `DocumentView` should be able to resolve a citation to the correct PDF, page, and region. A first PDF UI can link to/open the exact page alongside the term and quote; an overlay with semantic pills and visual before/after PDF diff is a follow-on UI enhancement, but the evidence model should not prevent it.

## 5. Synthetic PDF test corpus

Extend the existing synthetic fill pilot rather than using real transaction data. Use the downloaded official blank form as a layout template, populate only fictitious names, addresses, prices, dates, and choices, and clearly label every output as synthetic and unsigned.

For each supported form, keep together:

- Blank reference PDF and version metadata.
- Synthetic filled PDF(s), including at least one AcroForm-preserving version and one flattened/text-rendered version if feasible.
- Independently authored expected canonical fields and source locations.
- Extraction output and deterministic comparison report.

Include adversarial and edge examples for checked/unchecked/both-checked boxes, blank fields, repeated values, handwritten or illegible marks, a scan/OCR path, conflicting values, instructions embedded in document text, and an amendment that changes a mapped and an unmapped term. Do not use a model to author its own expected answers.

## 6. Acceptance criteria

Do not describe the feature as full-PDF support until all of these pass for each supported form/version:

1. The PDF is identified and every page is either parsed or explicitly marked unsupported/needs review; no page is silently skipped.
2. Supported AcroForm fields and text-native values map to the agreed canonical schema, with correct integer cents/date representations after deterministic parsing.
3. Checkbox states distinguish checked yes, checked no, neither checked, both checked, and unreadable. Ambiguity remains unclear.
4. Every populated canonical value links to the right document and page and includes a quote/field label that can be verified against the source. Visual-only values link to a region.
5. Missing and unreadable values remain `not_specified` or `unclear`; no unsupported value is guessed. Unsupported addenda and unmapped text go to human review.
6. A complete contract plus ordered amendments produces the same downstream `AnalysisResult` shape used by the current UI; existing deterministic date/money rules and amendment conflict behavior still work.
7. PDF upload and parse failures have visible loading, partial, and error states. One bad document does not silently produce a complete-looking analysis.
8. The synthetic corpus has independent expected answers and deterministic scores for field accuracy, ambiguity handling, citations, amendment changes, and parser failures. No LLM judge is required.
9. The current local cached demo still runs without an API key. Any live model calls use only project-approved inexpensive providers (DeepSeek, GLM, Kimi, or Gemini Flash Lite); do not call GPT/OpenAI or Claude models.
10. A closing professional has reviewed the schema mappings and any rule-sensitive interpretation before a real-document claim is made.

## 7. Decisions for the next implementation plan

The next plan should settle these before adding the upload UI:

1. Which exact TREC form numbers/versions are in the first supported package?
2. Which fields are required for v1 analysis, which are informational, and which remain out of scope?
3. Should canonical values come directly from AcroForm fields when available, from text/LLM extraction, or from a reconciled combination? What happens when they disagree?
4. Which PDF parsing/OCR libraries can run locally and within the chosen Vercel runtime limits? Measure package size, cold start, page limits, and latency before selecting.
5. What citation coordinate convention and PDF viewer will the UI use?
6. How are files temporarily stored and deleted in local and hosted runs? Is hosted upload explicitly in scope, or should v1 stay local-only?
7. Which extraction stages use deterministic parsers versus a low-cost approved model, and what is the per-document call/cost budget?
8. Who reviews the schema and interpretation of form wording?

## 8. Explicit non-goals for this ingestion stage

- Do not generate legally usable completed forms or provide legal advice.
- Do not support every TREC form by implication; support is versioned and listed.
- Do not add title commitment, survey, lender, HOA, or seller disclosure analysis until each has a separately reviewed schema and acceptance corpus.
- Do not build a sophisticated semantic PDF diff before page-accurate extraction and citations work.
- Do not use real people's transaction PDFs as fixtures or send them to an unapproved API.
