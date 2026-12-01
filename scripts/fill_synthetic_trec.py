#!/usr/bin/env python3
"""Create a clearly labeled, unsigned synthetic packet from local TREC PDFs.

This script performs deterministic AcroForm field filling only. It makes no
network or model API calls. Requires pypdf (see requirements-docs.txt).
"""

from pathlib import Path

from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parents[1]
FORMS = ROOT / "docs/reference/trec"
OUTPUT = FORMS / "synthetic"
SYNTHETIC = {
    "buyer": "Taylor Sample",
    "seller": "Morgan Example",
    "address": "123 Demo Street, Austin, TX 78701",
    "closing_date": "December 21, 2026",
    "loan_amount": "$330,000",
    "cash_amount": "82,500",
    "sales_price": "412,500",
    "rate_cap": "7.25",
}


def fill_pdf(source_name: str, output_name: str, field_values: dict[str, str]):
    source = FORMS / source_name
    reader = PdfReader(str(source))
    writer = PdfWriter()
    writer.append(reader)
    for page in writer.pages:
        writer.update_page_form_field_values(
            page,
            field_values,
            auto_regenerate=True,
            flatten=True,
        )
    writer.add_metadata(
        {
            "/Title": f"Synthetic sample: {output_name}",
            "/Subject": "Invented demo data; not for execution",
        }
    )
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with (OUTPUT / output_name).open("wb") as stream:
        writer.write(stream)


def main():
    address = SYNTHETIC["address"]
    fill_pdf(
        "trec-20-19-resale-effective-2026-07-01.pdf",
        "SYNTHETIC-resale-contract.pdf",
        {
            "1 PARTIES The parties to this contract are": SYNTHETIC["seller"],
            "Seller and": SYNTHETIC["buyer"],
            "Texas known as": address,
            "Address of Property": address,
            "undefined_3": SYNTHETIC["cash_amount"],
            "B Sum of all financing described in the attached": "/On",
            "undefined_5": SYNTHETIC["sales_price"],
        },
    )
    fill_pdf(
        "trec-40-11-third-party-financing-effective-2025-01-03.pdf",
        "SYNTHETIC-third-party-financing.pdf",
        {
            "Street Address and City": address,
            "Address of Property": address,
            "1 Conventional Financing": "/On",
            "a A first mortgage loan in the principal amount of": "/On",
            # TREC's AcroForm field label is misleading: its widget is placed
            # in the principal-amount blank, as confirmed by rendering.
            "years with interest not to exceed": SYNTHETIC["loan_amount"],
            "per annum for the first": SYNTHETIC["rate_cap"],
        },
    )
    fill_pdf(
        "trec-39-11-amendment-effective-2026-07-01.pdf",
        "SYNTHETIC-amendment.pdf",
        {
            "Street Address and City": address,
            "3 The date in Paragraph 9 of the contract is changed to": "/On",
            "date 5": SYNTHETIC["closing_date"].rsplit(" ", 1)[0],
            "20_25": SYNTHETIC["closing_date"].rsplit(" ", 1)[1],
        },
    )


if __name__ == "__main__":
    main()
