#!/usr/bin/env python3
"""Create a clearly labeled, unsigned synthetic packet from local TREC PDFs.

This script performs deterministic AcroForm field filling only. It makes no
network or model API calls. Requires pypdf (see requirements-docs.txt).
"""

from pathlib import Path

from pypdf import PageObject, PdfReader, PdfWriter
from pypdf.generic import (
    DecodedStreamObject,
    DictionaryObject,
    NameObject,
)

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


def cover_page(writer: PdfWriter):
    """Make a simple first page so the synthetic status is visible in a PDF viewer."""
    page = PageObject.create_blank_page(None, width=612, height=792)
    font = DictionaryObject(
        {
            NameObject("/Type"): NameObject("/Font"),
            NameObject("/Subtype"): NameObject("/Type1"),
            NameObject("/BaseFont"): NameObject("/Helvetica"),
        }
    )
    font_ref = writer._add_object(font)
    page[NameObject("/Resources")] = DictionaryObject(
        {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})}
    )
    stream = DecodedStreamObject()
    stream.set_data(
        b"BT /F1 22 Tf 56 690 Td (SYNTHETIC SAMPLE - NOT FOR EXECUTION) Tj "
        b"/F1 13 Tf 0 -42 Td (All names, dates, amounts, and property details are invented.) Tj "
        b"0 -28 Td (No signatures or initials are provided.) Tj "
        b"0 -50 Td (Created locally by deterministic form filling; no model API used.) Tj ET"
    )
    page[NameObject("/Contents")] = writer._add_object(stream)
    return page


def fill_pdf(source_name: str, output_name: str, field_values: dict[str, str]):
    source = FORMS / source_name
    reader = PdfReader(str(source))
    writer = PdfWriter()
    writer.append(reader)
    writer.insert_page(cover_page(writer), 0)
    for page in writer.pages[1:]:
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
