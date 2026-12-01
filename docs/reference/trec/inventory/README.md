# TREC PDF reader spike (P2.0)

**Status: passed with PDF.js; use the TypeScript reader path.** The spike uses `pdfjs-dist@6.5.438` from Node and makes no model or network calls. Regenerate the dumps with:

```sh
node scripts/pdf-ingestion-spike.mjs
```

The committed inputs are the synthetic S3 contract and amendment in `../synthetic/`; both are based on the locally stored TREC 20-19 and 39-11 forms. The PDFs include a synthetic cover, so the dump's one-based physical page number includes that cover.

| Synthetic input | Pages | AcroForm fields | Page text characters | Rotation |
| --- | ---: | ---: | ---: | --- |
| TREC 20-19 contract | 13 | 280 | 43,876 | 0° on all pages |
| TREC 39-11 amendment | 2 | 51 | 2,935 | 0° on all pages |

`contract-pdfjs-dump.json` and `amendment-pdfjs-dump.json` contain page dimensions, positioned text items, field names and types, values, export values, and widget rectangles. PDF.js successfully distinguishes checked checkboxes from unchecked ones using each widget's export value. For example, the S3 amendment's `Text5.1` and `Text4.1` fields contain the two option-period lines, and checkbox `10` is checked for Other Modifications.

## Reader implications

- Static page text and AcroForm widget values arrive through separate PDF.js APIs. `getTextContent()` does not include the visible widget values. Keep path A fields and path B text blocks separate; do not silently treat field values as independent page-text readings.
- `page.view`, text transforms, and annotation rectangles provide enough geometry for PDF-point boxes. P2.5 still needs rotation and CropBox regression cases before claiming rotated-page support.
- The spike includes the synthetic cover pages. Production `SourceDocument` conversion must identify the TREC form and its printed version from the source pages rather than mistake the cover for a form page.

The official TREC form pages were rechecked on December 1, 2026: TREC lists 20-19 and 39-11 as effective July 1, 2026. See the links in [`../README.md`](../README.md).

## P2.1 verified field inventory (in progress)

PDF.js page numbers below are physical one-based page numbers. The synthetic cover is page 1, so mapped form coordinates retain the physical PDF page number for reliable source citations.

| DealTerms field | Form field name | Physical page | Mapping notes |
| --- | --- | ---: | --- |
| `cashPortionCents` | `undefined_3` | 2 | Section 3A cash amount; empty stays unspecified. |
| `financedPortionCents` | `undefined_4` | 2 | Section 3B financing amount; empty stays unspecified. |
| `salesPriceCents` | `undefined_5` | 2 | Section 3 total sales price. |
| `titlePolicyPaidBy` | `Sellers_2`, `Buyers expense no later` | 3 | Choice labels verified by checkbox position next to Seller/Buyer. Both checked is flagged as unclear. |
| `hasHoa` | `1Within`, `2 Within` | 4 | Checkbox labels verified against the HOA paragraph; both checked is flagged as unclear. |
| `closingDate` | `A The closing of the sale will be on or before`, `20` | 7 | Composite value is mapped only when the year field contains four digits and the combined date parses. |

The parties, property address, earnest money, option fee, seller concessions, option period, financing type, possession, repair cap, and survey payer remain in the raw `SourceDocument.fields` inventory but are not yet mapped into `DealTerms`. Several field names are misleading or duplicate; no mapping is inferred from a name alone. The 39-11 amendment field inventory is captured in `amendment-pdfjs-dump.json`, but its changes are not yet mapped into amendment clauses.

The `mapAcroForm` implementation is deliberately partial. A blank form field does not produce a value. Checkbox conflicts produce warnings rather than a selected value. PDF.js page text and annotation values remain separate inputs, so a later reconciliation step must preserve that distinction.
