#!/usr/bin/env python3
"""Create a clearly labeled, unsigned synthetic packet from local TREC PDFs.

This script performs deterministic AcroForm field filling only. It makes no
network or model API calls. Requires pypdf (see requirements-docs.txt).
"""

from pathlib import Path

from pypdf import PageObject, PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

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


def add_signature_labels(writer: PdfWriter, page_number: int, labels: list[tuple[float, float, str]]) -> None:
    """Draw clearly fictional, typed signature placeholders on synthetic samples."""
    add_text_labels(writer, page_number, [(x, y, label, 16) for x, y, label in labels], italic=True)


def add_text_labels(
    writer: PdfWriter,
    page_number: int,
    labels: list[tuple[float, float, str, int]],
    italic: bool = False,
) -> None:
    page = writer.pages[page_number - 1]
    overlay = PageObject.create_blank_page(None, float(page.mediabox.width), float(page.mediabox.height))
    font = DictionaryObject({
        NameObject("/Type"): NameObject("/Font"),
        NameObject("/Subtype"): NameObject("/Type1"),
        NameObject("/BaseFont"): NameObject("/Times-Italic" if italic else "/Helvetica"),
    })
    font_ref = writer._add_object(font)
    overlay[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/Fsig"): font_ref}),
    })
    commands = ["BT"]
    for x, y, label, size in labels:
        escaped = label.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        commands.append(f"/Fsig {size} Tf 1 0 0 1 {x:.1f} {y:.1f} Tm ({escaped}) Tj")
    commands.append("ET")
    stream = DecodedStreamObject()
    stream.set_data("\n".join(commands).encode("ascii"))
    overlay[NameObject("/Contents")] = writer._add_object(stream)
    page.merge_page(overlay)


def add_visual_checkmark(writer: PdfWriter, page_number: int, x: float, y: float) -> None:
    """Draw one checkmark into page content when the source widget map is unreliable."""
    page = writer.pages[page_number - 1]
    overlay = PageObject.create_blank_page(None, float(page.mediabox.width), float(page.mediabox.height))
    stream = DecodedStreamObject()
    stream.set_data(
        f"q 1.6 w 1 J 1 j {x:.1f} {y:.1f} m {x + 3:.1f} {y - 3:.1f} l "
        f"{x + 9:.1f} {y + 5:.1f} l S Q".encode("ascii")
    )
    overlay[NameObject("/Contents")] = writer._add_object(stream)
    page.merge_page(overlay)


def amendment_values_with_na(source_name: str, field_values: dict[str, str]) -> dict[str, str]:
    """Mark unused amendment text boxes N/A while preserving unchecked choices."""
    values = dict(field_values)
    reader = PdfReader(str(FORMS / source_name))
    # This widget overlaps the printed broker instruction; it is not an
    # applicable amendment data field despite its text-field type.
    non_data_widgets = {"BROKER FILL IN THE", "Text7 1"}
    for name, field in (reader.get_fields() or {}).items():
        if field.get("/FT") == "/Tx" and name not in values and name not in non_data_widgets:
            values[name] = " N/A" if name == "Text1" else "N/A"
    return values


def fill_pdf(source_name: str, output_name: str, field_values: dict[str, str]):
    source = FORMS / source_name
    reader = PdfReader(str(source))
    writer = PdfWriter()
    writer.append(reader)
    signatures = [SYNTHETIC["buyer"], SYNTHETIC["seller"]]
    if output_name == "SYNTHETIC-resale-contract.pdf":
        field_values = {
            **field_values,
            "EXECUTED the": "21",
            "day of": "December",
            "20_2": "26",
        }
    elif output_name == "SYNTHETIC-amendment.pdf":
        field_values = {
            **field_values,
            "DATE OF FINAL ACCEPTANCE": "10",
            "20_4": "December",
        }
        field_values = amendment_values_with_na(source_name, field_values)
    for page in writer.pages:
        writer.update_page_form_field_values(
            page,
            field_values,
            auto_regenerate=True,
            flatten=True,
        )
    if output_name == "SYNTHETIC-resale-contract.pdf":
        add_signature_labels(writer, 10, [(90, 465, signatures[0]), (330, 465, signatures[1])])
        add_visual_checkmark(writer, 6, 354, 451)
    elif output_name == "SYNTHETIC-amendment.pdf":
        add_signature_labels(writer, 1, [(52, 177, signatures[0]), (331, 177, signatures[1])])
        add_text_labels(writer, 1, [(411, 225, "26", 9)])
        add_text_labels(writer, 1, [(52, 137, "N/A", 9), (331, 137, "N/A", 9)])
    writer.add_metadata(
        {
            "/Title": f"Synthetic sample: {output_name}",
            "/Subject": "Invented demo data; typed signature placeholders; not for execution",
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
            "A The closing of the sale will be on or before": "December 21",
            "20": "26",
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
            "20_25": "26",
        },
    )


if __name__ == "__main__":
    main()
