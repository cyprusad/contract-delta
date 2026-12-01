# TREC reference forms

These official TREC PDFs are the current forms listed for the resale workflow
when downloaded on November 30, 2026. “Current” means the latest version TREC
lists for each named form; this is a focused set, not every TREC form or every
document a particular transaction may require.

| Local file | TREC version / effective date | Official source |
| --- | --- | --- |
| `trec-20-19-resale-effective-2026-07-01.pdf` | 20-19, 07/01/2026 | [One to Four Family Residential Contract (Resale)](https://www.trec.texas.gov/forms/one-four-family-residential-contract-resale) |
| `trec-39-11-amendment-effective-2026-07-01.pdf` | 39-11, 07/01/2026 | [Amendment to Contract](https://www.trec.texas.gov/forms/amendment) |
| `trec-40-11-third-party-financing-effective-2025-01-03.pdf` | 40-11, 01/03/2025 | [TREC contracts and addenda inventory](https://www.trec.texas.gov/node/34) |
| `trec-36-11-poa-addendum-effective-2026-07-01.pdf` | 36-11, 07/01/2026 | [TREC contracts and addenda inventory](https://www.trec.texas.gov/node/34) |
| `trec-37-5-hoa-resale-certificate-current.pdf` | 37-5, 02/10/2014 (version currently listed) | [TREC contracts and addenda inventory](https://www.trec.texas.gov/node/34) |
| `trec-55-1-sellers-disclosure-effective-2026-05-28.pdf` | 55-1, 05/28/2026 | [TREC contracts and addenda inventory](https://www.trec.texas.gov/node/34) |

The PDFs are downloaded from TREC's official `sites/default/files/pdf-forms`
links. TREC says its forms are intended primarily for trained real-estate
licensees and that nonlicensees assume the risks of use; see its [forms FAQ](https://www.trec.texas.gov/public/frequently-asked-questions).

The 20-19 and 39-11 form IDs and July 1, 2026 effective dates were rechecked
against the official TREC form pages on December 1, 2026. The local PDF reader
spike and its field/text inventories are in [`inventory/README.md`](inventory/README.md).

## Synthetic fill pilot

`synthetic/` contains an invented, unsigned sample resale contract, third-party
financing addendum, and amendment. Each PDF starts with a notice page stating
that it is synthetic and not for execution. The data use fictitious names and a
demo address. The script `scripts/fill_synthetic_trec.py` fills AcroForm fields
locally with `pypdf`; it does not call a model or an external API. To regenerate:

```sh
python3 -m pip install -r requirements-docs.txt
python3 scripts/fill_synthetic_trec.py
```

The fill pilot only demonstrates selected fields. It does not complete every
field, represent a real transaction, or prepare a legally usable contract.

The S1-S7 filled and flattened PDF corpus is generated from one explicit field
specification at `fixtures/pdf-corpus/corpus.json` using
`scripts/generate_pdf_corpus.py`. It includes page PNGs and links to the existing
expected analysis fixtures. The same corpus is bundled with the Vercel demo; no
PDF upload is required. See [`inventory/README.md`](inventory/README.md) for
scenario coverage, reader mappings, and evaluation scope.
