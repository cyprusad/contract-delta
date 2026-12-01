# TREC PDF reader spike (P2.0)

**Status: passed with PDF.js; use the TypeScript reader path.** The spike uses `pdfjs-dist@6.5.438` from Node and makes no model or network calls. Regenerate the dumps with:

```sh
node scripts/pdf-ingestion-spike.mjs
```

The committed inputs are the synthetic S3 contract and amendment in `../synthetic/`; both are based on the locally stored TREC 20-19 and 39-11 forms. They begin on the original TREC form page; no synthetic cover page is inserted.

| Synthetic filled AcroForm input | Pages | AcroForm fields | Static page text characters | Rotation |
| --- | ---: | ---: | ---: | --- |
| TREC 20-19 contract | 12 | 280 | 43,810 | 0° on all pages |
| TREC 39-11 amendment | 1 | 51 | 2,996 | 0° on all pages |

`contract-pdfjs-dump.json` and `amendment-pdfjs-dump.json` contain page dimensions, positioned text items, field names and types, values, export values, and widget rectangles. PDF.js successfully distinguishes checked checkboxes from unchecked ones using each widget's export value. For example, the S3 amendment's `Text5.1` and `Text4.1` fields contain the two option-period lines, and checkbox `10` is checked for Other Modifications.

## Reader implications

- Static page text and AcroForm widget values arrive through separate PDF.js APIs. The filled AcroForm source keeps widgets; the flattened corpus removes all widgets and bakes their visible appearances into page content for the independent text path.
- `page.view`, text transforms, and annotation rectangles provide PDF-point boxes with one-based pages and bottom-left origin. P11 checks a 90-degree rotated viewport; CropBox-specific cases remain to add before claiming broad rotated/CropBox support.
- PDF page numbers match the original TREC form pages. Production `SourceDocument` conversion must identify the TREC form and its printed version from the source pages.

The official TREC form pages were rechecked on December 1, 2026: TREC lists 20-19 and 39-11 as effective July 1, 2026. See the links in [`../README.md`](../README.md).

## P2.1 verified field inventory (initial mapping complete; coverage in progress)

PDF.js page numbers are physical one-based page numbers and align directly with the printed TREC pages, so source citations open at the correct form page.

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
| `closingDate` | `A The closing of the sale will be on or before`, `20` | 7 | Combines the typed year digits with the form's printed `20`; accepts a two- or four-digit widget value when the combined date parses. |
| `sellerConcessionsCents` | `acknowledged by Seller and Buyers agreement to pay Seller 1` | 7 | Paragraph 12A(1)(b) amount cap; mapped as the seller-paid buyer expense cap. |

Party names and property address remain in the raw `SourceDocument.fields` inventory but are outside the current `DealTerms` schema. Effective date, financing type, possession, repair cap, and survey payer are not mapped. The PDFs display typed party-name signature placeholders and execution dates; the reader leaves `effectiveDate` unspecified because it is not mapped. Several field names are misleading or duplicate; no mapping is inferred from a name alone.

The `mapAcroForm` implementation is deliberately partial. Version-specific field tables live in `src/lib/documents/mappings/`; the current tables accept only TREC 20-19 and 39-11 revision 05-04-2026. Blank mapped fields remain unspecified. Checkbox conflicts produce warnings rather than a selected value. PDF.js page text and annotation values remain separate inputs and are reconciled before the live analysis proceeds.

| DealTerms field | 39-11 selector and value field | Physical page | Mapping notes |
| --- | --- | ---: | --- |
| `salesPriceCents` | `1 The Sales Price in Paragraph 3 of the contract is` + `undefined_3` | 1 | Only maps when section (1) is checked. |
| `closingDate` | `3 The date in Paragraph 9 of the contract is changed to` + `date 5` + `20_25` | 1 | Only maps when section (3) is checked and the typed year digits combine with the printed `20` to form a valid year. |
| `sellerConcessionsCents` | `4 The amount in Paragraph 12A(1)(b) of the contract is changed to` + `undefined_4` | 1 | Only maps when section (4) is checked. |

The amendment's Other Modifications free-text widgets are not mapped as structured AcroForm fields. The independent page-text mapping reads the specified S3 option-period change from the flattened page content.

The current S3 sample parses its populated cash portion ($82,500) and sales price ($412,500) through the 20-19 mapping. The field inventory has also verified party names and property address fields, but those values are not part of the existing `DealTerms` schema and remain available in the document field list for now.

## P2.2 synthetic PDF corpus (S1-S7 bundled)

`fixtures/pdf-corpus/corpus.json` is the single deterministic fill specification. Regenerate the filled, flattened PDF pairs and 144-DPI page images with Python 3, `pypdf`, Poppler (`pdftoppm`), and Ghostscript (`gs`):

```sh
python3 scripts/generate_pdf_corpus.py
node scripts/pdf-ingestion-spike.mjs
```

The generated PDFs live under `../synthetic/corpus/`; `index.json` links each sample to its hand-authored expected analysis fixture. Each scenario includes an AcroForm-filled PDF for structured form reading and a flattened PDF for visible page-text reading. Ghostscript removes the widgets; generation fails unless the flattened file has no fields and its visible text contains the filled values. Both variants use original TREC pages with no cover. Typed signature placeholders use the fictional buyer and seller names. Page PNGs are rendered from flattened variants at 144 DPI (1224 px wide) and committed under `public/trec-pages/` for direct static serving. No model API is involved.

| Scenario | Synthetic contract + amendment | PDF.js text chars (contract / amendment) |
| --- | --- | ---: |
| S1 closing date | Yes | 49,617 / 3,326 |
| S2 price/financing mismatch | Yes | 49,622 / 3,328 |
| S3 option period past closing | Yes | 49,620 / 3,435 |

The generated corpus now covers all seven app scenarios and the listed form revisions. Each scenario has a filled AcroForm contract and amendment(s), a flattened counterpart for page-text reading, and rendered page images. S6 includes a second amendment. These are synthetic cases; corpus breadth does not establish accuracy on real transaction documents.

| Scenario | PDF documents |
| --- | --- |
| S1 closing date | Contract + amendment |
| S2 price/financing mismatch | Contract + amendment |
| S3 option period past closing | Contract + amendment |
| S4 cosmetic change | Contract + amendment |
| S5 unmapped provision | Contract + amendment |
| S6 reversing amendments | Contract + two amendments |
| S7 claimed-before-conflict | Contract + amendment |

The no-model regression evaluator is:

```sh
npm run eval:pdf
```

The last recorded result was **131/131 checks** on the initial S1-S3 corpus. That count predates the S4-S7 corpus expansion and needs to be refreshed with `npm run eval:pdf` before reporting a result for all seven scenarios. The earlier run covered P01-P11, 13 form-only mapped-value checks, 14 deterministic page-text values, and reconciliation cases for injected disagreement and form-only fallback. The evaluator makes no model or network calls.

| Reading method | Result | What this says |
| --- | ---: | --- |
| AcroForm fields | 13/13 expected mapped values | Deterministic mappings for the selected 20-19 and 39-11 fields. |
| Flattened page text | 14/14 expected values | Deterministic layout/regex checks on the synthetic corpus; no model-based semantic accuracy claim. |
| Reconciliation | 2/2 | Injected mismatch remains unclear with both sources; a form-only value survives when the text reading has none. |
| P01-P11 corpus checks | 131/131 on the initial S1-S3 corpus; refresh pending | Includes version gating, mapping, flattened-reader, page renders, checkbox, blank-field, image-only, citation geometry for widgets and page text, and rotated geometry checks. |

## P2.3 reader and reconciliation integration (implemented; paid-model parity not run)

`readPdf` converts in-memory bytes to `SourceDocument`, while `toClauseText` reconstructs page text in visual order. For flattened PDFs, page text includes field appearances; for unflattened forms, PDF.js returns widget values separately. Live analysis reads the page text through the existing extraction pipeline, independently maps AcroForm values, reconciles both paths before applying amendments and rules, and attaches source references to citations. Disagreements remain `unclear`, create a review finding, and preserve both references. `AnalysisResult` includes source-page inventory and aggregate coverage. A fake-LLM pipeline test exercises this integration without network calls; no paid-model parity run has been made. Cached mode remains available without a model call.

## P2.4 UI (implemented for the demo)

Selecting a changed term opens the in-app annotated PDF overlay. Tabs switch directly between the contract and each amendment; page controls stay within the selected document. The overlay shows source locations, quoted text, extraction method, and related checks while preserving the before/after annotation colors. The separate PDF coverage API reports pages parsed vs needing review, scoped terms read, fields not specified, disagreements, and populated fields outside the current mapping.

## P2.5 evaluation and claims (synthetic checks present; refresh pending)

The existing P01-P11 report covers the initial S1-S3 corpus. Rerun `npm run eval:pdf` to refresh deterministic results for S1-S7. The next production live run should also be recorded separately as a model-backed PDF check, including findings, citation verification, disagreements, and API cost. Neither synthetic checks nor one live run establish semantic accuracy on real PDFs. The current claim is limited to the listed TREC form revisions, mapped fields, and synthetic corpus.
