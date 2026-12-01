# TREC PDF reader spike (P2.0)

**Status: passed with PDF.js; use the TypeScript reader path.** The spike uses `pdfjs-dist@6.5.438` from Node and makes no model or network calls. Regenerate the dumps with:

```sh
node scripts/pdf-ingestion-spike.mjs
```

The committed inputs are the synthetic S3 contract and amendment in `../synthetic/`; both are based on the locally stored TREC 20-19 and 39-11 forms. The PDFs include a synthetic cover, so the dump's one-based physical page number includes that cover.

| Synthetic filled AcroForm input | Pages | AcroForm fields | Static page text characters | Rotation |
| --- | ---: | ---: | ---: | --- |
| TREC 20-19 contract | 13 | 280 | 43,979 | 0° on all pages |
| TREC 39-11 amendment | 2 | 51 | 3,084 | 0° on all pages |

`contract-pdfjs-dump.json` and `amendment-pdfjs-dump.json` contain page dimensions, positioned text items, field names and types, values, export values, and widget rectangles. PDF.js successfully distinguishes checked checkboxes from unchecked ones using each widget's export value. For example, the S3 amendment's `Text5.1` and `Text4.1` fields contain the two option-period lines, and checkbox `10` is checked for Other Modifications.

## Reader implications

- Static page text and AcroForm widget values arrive through separate PDF.js APIs. The filled AcroForm source keeps widgets; the flattened corpus removes all widgets and bakes their visible appearances into page content for the independent text path.
- `page.view`, text transforms, and annotation rectangles provide PDF-point boxes with one-based pages and bottom-left origin. P11 checks a 90-degree rotated viewport; CropBox-specific cases remain to add before claiming broad rotated/CropBox support.
- The spike includes the synthetic cover pages. Production `SourceDocument` conversion must identify the TREC form and its printed version from the source pages rather than mistake the cover for a form page.

The official TREC form pages were rechecked on December 1, 2026: TREC lists 20-19 and 39-11 as effective July 1, 2026. See the links in [`../README.md`](../README.md).

## P2.1 verified field inventory (initial mapping complete; coverage in progress)

PDF.js page numbers below are physical one-based page numbers. The synthetic cover is page 1, so mapped form coordinates retain the physical PDF page number for reliable source citations.

| DealTerms field | Form field name | Physical page | Mapping notes |
| --- | --- | ---: | --- |
| `cashPortionCents` | `undefined_3` | 2 | Section 3A cash amount; empty stays unspecified. |
| `financedPortionCents` | `undefined_4` | 2 | Section 3B financing amount; empty stays unspecified. |
| `salesPriceCents` | `undefined_5` | 2 | Section 3 total sales price. |
| `earnestMoneyCents` | `as earnest money to`, `earnest money of` | 3 | Sums the initial and additional earnest money amounts when present. |
| `optionFeeCents` | `as earnest money to 2` | 3 | Position verified as the option-fee amount, despite the misleading field name. |
| `optionPeriod` | `the Title Company and Buyers lenders Check one box only` | 3 | The box is positioned in Paragraph 5B's blank day count. Reads an integer as calendar days after the Effective Date. |
| `titlePolicyPaidBy` | `Sellers_2`, `Buyers expense no later` | 3 | Choice labels verified by checkbox position next to Seller/Buyer. Both checked is flagged as unclear. |
| `hasHoa` | `1Within`, `2 Within` | 4 | Checkbox labels verified against the HOA paragraph; both checked is flagged as unclear. |
| `closingDate` | `A The closing of the sale will be on or before`, `20` | 7 | Composite value is mapped only when the year field contains four digits and the combined date parses. |
| `sellerConcessionsCents` | `acknowledged by Seller and Buyers agreement to pay Seller 1` | 7 | Paragraph 12A(1)(b) amount cap; mapped as the seller-paid buyer expense cap. |

Party names and property address remain in the raw `SourceDocument.fields` inventory but are outside the current `DealTerms` schema. Effective date, financing type, possession, repair cap, and survey payer are not mapped. The synthetic contracts are unsigned, so the PDF path leaves effective date unspecified instead of inferring it. Several field names are misleading or duplicate; no mapping is inferred from a name alone. The supported earnest money, option fee, seller-concession, and option-period fields are listed above.

The `mapAcroForm` implementation is deliberately partial. Version-specific field tables live in `src/lib/documents/mappings/`; the current tables accept only TREC 20-19 and 39-11 revision 05-04-2026. A blank form field does not produce a value. Checkbox conflicts produce warnings rather than a selected value. PDF.js page text and annotation values remain separate inputs and are reconciled before the live analysis proceeds.

| DealTerms field | 39-11 selector and value field | Physical page | Mapping notes |
| --- | --- | ---: | --- |
| `salesPriceCents` | `1 The Sales Price in Paragraph 3 of the contract is` + `undefined_3` | 2 | Only maps when section (1) is checked. |
| `closingDate` | `3 The date in Paragraph 9 of the contract is changed to` + `date 5` + `20_25` | 2 | Only maps when section (3) is checked and year is four digits. |
| `sellerConcessionsCents` | `4 The amount in Paragraph 12A(1)(b) of the contract is changed to` + `undefined_4` | 2 | Only maps when section (4) is checked. |

The amendment's Other Modifications free-text widgets are not mapped as structured AcroForm fields. The independent page-text mapping reads the specified S3 option-period change from the flattened page content.

The current S3 sample parses its populated cash portion ($82,500) and sales price ($412,500) through the 20-19 mapping. The field inventory has also verified party names and property address fields, but those values are not part of the existing `DealTerms` schema and remain available in the document field list for now.

## P2.2 synthetic PDF corpus (initial S1-S3 set complete)

`fixtures/pdf-corpus/corpus.json` is the single deterministic fill specification. Regenerate the filled, flattened PDF pairs and 144-DPI page images with Python 3, `pypdf`, Poppler (`pdftoppm`), and Ghostscript (`gs`):

```sh
python3 scripts/generate_pdf_corpus.py
node scripts/pdf-ingestion-spike.mjs
```

The generated PDFs live under `../synthetic/corpus/`; `index.json` links each sample to its hand-authored expected analysis fixture. Each scenario includes an AcroForm-filled PDF and a genuinely flattened PDF. Ghostscript removes the widgets; generation fails unless the flattened file has no fields and its visible text contains the filled values. Both variants have the synthetic cover and no signatures. Page PNGs are rendered from the flattened variants at 144 DPI (1224 px wide) and committed under `public/trec-pages/` for direct static serving. No model API is involved.

| Scenario | Synthetic contract + amendment | PDF.js text chars (contract / amendment) |
| --- | --- | ---: |
| S1 closing date | Yes | 43,970 / 2,985 |
| S2 price/financing mismatch | Yes | 43,970 / 2,989 |
| S3 option period past closing | Yes | 43,970 / 3,092 |

The corpus is still synthetic and covers only the three existing demo scenarios. It is a reader and mapping fixture, not validation on executed transaction documents.

The no-model regression evaluator is:

```sh
npm run eval:pdf
```

Current result: **125/125 checks pass**, covering P01-P11 across S1-S3. Form-only mapping matched all 13 expected direct values; the deterministic page-text reader matched all 14 expected base and amendment values; and reconciliation checks cover both injected disagreement and form-only fallback. S3's amendment `optionPeriod` is text-only. The evaluator makes no model or network calls.

| Reading method | Result | What this says |
| --- | ---: | --- |
| AcroForm fields | 13/13 expected mapped values | Deterministic mappings for the selected 20-19 and 39-11 fields. |
| Flattened page text | 14/14 expected values | Deterministic layout/regex checks on the synthetic corpus; no model-based semantic accuracy claim. |
| Reconciliation | 2/2 | Injected mismatch remains unclear with both sources; a form-only value survives when the text reading has none. |
| P01-P11 corpus checks | 94/94 | Includes version gating, mapping, flattened-reader, 1200px page renders, checkbox, blank-field, image-only, citation geometry for widgets and page text, and rotated geometry checks. |

## P2.3 reader and reconciliation integration (implemented; paid-model parity not run)

`readPdf` now converts in-memory bytes to `SourceDocument`, while `toClauseText` reconstructs page text in visual order. For flattened PDFs, page text includes field appearances; for unflattened forms, PDF.js returns widget values separately. `extractPdfContract` sends only reconstructed text through the existing term extractor, attaches page citations, and reconciles it against the AcroForm reading. The PDF coverage API also reconciles the independent deterministic page-text and form readers. Live analysis currently sends flattened page text through the existing pipeline and attaches page citations, but does not yet reconcile AcroForm values into the returned `AnalysisResult` or downstream findings. `reconcileReadings` preserves matching citations and marks differing values as unclear for human review.

Live mode uses reconstructed PDF page text with the existing extraction pipeline, independently reads filled AcroForm fields, reconciles both paths before applying amendments and rules, and attaches source references to matching citations. A disagreement remains `unclear`, creates a review finding, and preserves both references. `AnalysisResult` includes source-page inventory and aggregate coverage. A fake-LLM pipeline test exercises the same integration without network calls; no paid-model parity run was made to conserve the remaining model balance. Cached mode remains available without a model call.

## P2.4 UI (implemented for the demo)

The document view reports pages parsed vs needing review, scoped terms read, fields not specified, and populated fields outside the current schema. It shows `Both agree`, `Disagree`, `Form only`, `Text only`, or `Needs review` per term. Selecting a term or a finding from the changes table opens its rendered page with form and text citation boxes; page navigation and an original-PDF link are available. A collapsed field inventory lists every AcroForm field outside the verified mapping, including blank fields, with its page and filled/blank state.

## P2.5 evaluation and claims (synthetic checks complete)

P01-P11 pass in `npm run eval:pdf`. This covers the deterministic reader and synthetic edge cases; it does not establish semantic accuracy on real PDFs. The current claim is limited to the listed TREC form revisions, mapped fields, and synthetic corpus.
