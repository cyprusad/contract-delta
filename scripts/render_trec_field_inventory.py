#!/usr/bin/env python3
"""Overlay AcroForm field names on local TREC pages for manual field mapping.

The PDFs are never modified in place. Output defaults to /tmp/trec-field-inventory.
Requires pypdf and pdftoppm; no network or model calls are made.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf._page import PageObject
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

ROOT = Path(__file__).resolve().parents[1]
FORMS = ROOT / "docs/reference/trec"
DUMPS = FORMS / "inventory"
FORMS_TO_RENDER = [
    ("contract", "trec-20-19-resale-effective-2026-07-01.pdf", "contract-pdfjs-dump.json"),
    ("amendment", "trec-39-11-amendment-effective-2026-07-01.pdf", "amendment-pdfjs-dump.json"),
]


def main() -> None:
    destination = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "trec-field-inventory"
    destination.mkdir(parents=True, exist_ok=True)
    for label, filename, dump_name in FORMS_TO_RENDER:
        dump = json.loads((DUMPS / dump_name).read_text())
        reader = PdfReader(str(FORMS / filename))
        writer = PdfWriter()
        writer.append(reader)
        fields_by_page = {}
        for item in dump["fields"]:
            page_number = item["bbox"]["page"] - 2  # dumps came from the synthetic packet with its cover
            if page_number < 0 or page_number >= len(writer.pages):
                continue
            if item["type"] in {"checkbox", "radio", "text", "choice"}:
                fields_by_page.setdefault(page_number, []).append(item)
        for page_number, items in fields_by_page.items():
            page = writer.pages[page_number]
            width = float(page.mediabox.width)
            height = float(page.mediabox.height)
            overlay = PageObject.create_blank_page(None, width=width, height=height)
            font = DictionaryObject({
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            })
            font_ref = writer._add_object(font)
            overlay[NameObject("/Resources")] = DictionaryObject({
                NameObject("/Font"): DictionaryObject({NameObject("/F1"): font_ref})
            })
            commands = []
            for item in items:
                box = item["bbox"]
                x, y, w, h = box["x"], box["y"], box["w"], box["h"]
                pdf_y = height - y - h  # dump boxes use a top-left origin; PDF drawing uses bottom-left
                if item["type"] == "checkbox":
                    commands.append(f"0 0.45 0.8 RG 1.2 w {x+1:.2f} {pdf_y+1:.2f} m {x+w-1:.2f} {pdf_y+h-1:.2f} l S {x+w-1:.2f} {pdf_y+1:.2f} m {x+1:.2f} {pdf_y+h-1:.2f} l S")
                if item["type"] == "text":
                    field_label = pdf_string(item["name"])
                    commands.append(f"BT /F1 4 Tf 0.8 0.1 0.1 rg {x+1:.2f} {pdf_y+2:.2f} Td {field_label} Tj ET")
            stream = DecodedStreamObject()
            stream.set_data("\n".join(commands).encode("ascii"))
            overlay[NameObject("/Contents")] = writer._add_object(stream)
            page.merge_page(overlay, over=True)
        pdf_path = destination / f"{label}-self-labeled.pdf"
        with pdf_path.open("wb") as stream:
            writer.write(stream)
        output_prefix = destination / label
        subprocess.run(["pdftoppm", "-png", "-r", "120", str(pdf_path), str(output_prefix)], check=True)
        print(f"{label}: {len(fields_by_page)} pages with self-labeled widgets in {destination}")


def pdf_string(value: str) -> str:
    value = value.encode("ascii", "replace").decode("ascii")
    return "(" + value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)") + ")"


if __name__ == "__main__":
    main()
