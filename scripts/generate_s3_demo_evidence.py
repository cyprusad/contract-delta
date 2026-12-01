#!/usr/bin/env python3
"""Generate the local, synthetic S3 PDF evidence used by the demo UI.

The page highlight is positioned from the TREC form's AcroForm widget boxes.
This is a demo fixture, not PDF extraction, and makes no network/API calls.
Requires pypdf and pdftoppm.
"""

import json
import subprocess
import tempfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter

from fill_synthetic_trec import (
    FORMS,
    add_signature_labels,
    add_text_labels,
    add_visual_checkmark,
    amendment_values_with_na,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/evidence/s3-option-past-closing"
SYNTHETIC_DIR = ROOT / "docs/reference/trec/synthetic"


def create_packet(source_name: str, output_name: str, fields: dict[str, str]) -> Path:
    reader = PdfReader(str(FORMS / source_name))
    writer = PdfWriter()
    writer.append(reader)
    values = dict(fields)
    if output_name == "SYNTHETIC-S3-amendment.pdf":
        values.update({"DATE OF FINAL ACCEPTANCE": "20", "20_4": "August"})
        values = amendment_values_with_na(source_name, values)
    for page in writer.pages:
        writer.update_page_form_field_values(page, values, auto_regenerate=True, flatten=True)
    if output_name == "SYNTHETIC-S3-resale-contract.pdf":
        writer.update_page_form_field_values(writer.pages[9], {
            "EXECUTED the": "1", "day of": "August", "20_2": "26",
        }, auto_regenerate=True, flatten=True)
        add_signature_labels(writer, 10, [(90, 465, "Jane Sample"), (330, 465, "Alex Example")])
        add_visual_checkmark(writer, 6, 354, 451)
    else:
        add_signature_labels(writer, 1, [(52, 177, "Jane Sample"), (331, 177, "Alex Example")])
        add_text_labels(writer, 1, [(411, 225, "26", 9)])
        add_text_labels(writer, 1, [(52, 137, "N/A", 9), (331, 137, "N/A", 9)])
    writer.add_metadata({"/Title": f"Synthetic sample: {output_name}", "/Subject": "Invented demo data; not for execution"})
    target = SYNTHETIC_DIR / output_name
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("wb") as stream:
        writer.write(stream)
    return target


def render(pdf: Path, prefix: str) -> list[str]:
    with tempfile.TemporaryDirectory() as temp_dir:
        subprocess.run(["pdftoppm", "-png", "-r", "142", str(pdf), str(Path(temp_dir) / "page")], check=True)
        generated = sorted(Path(temp_dir).glob("page-*.png"), key=lambda path: int(path.stem.rsplit("-", 1)[1]))
        names = []
        for page_number, image in enumerate(generated, 1):
            name = f"{prefix}-p{page_number:02}.png"
            (OUT / name).write_bytes(image.read_bytes())
            names.append(name)
        return names


def widget_name(widget) -> str:
    name = widget.get("/T")
    parent = widget.get("/Parent")
    while name is None and parent is not None:
        parent = parent.get_object()
        name = parent.get("/T")
        parent = parent.get("/Parent")
    return str(name or "")


def find_highlight(pdf: Path) -> dict:
    reader = PdfReader(str(pdf))
    page_number = 1
    page = reader.pages[page_number - 1]
    boxes = []
    for ref in page.get("/Annots", []):
        widget = ref.get_object()
        if widget.get("/Subtype") != "/Widget":
            continue
        names = [widget_name(widget)]
        parent = widget.get("/Parent")
        while parent is not None:
            parent = parent.get_object()
            names.append(str(parent.get("/T", "")))
            parent = parent.get("/Parent")
        if any(name in {"Text5", "Text4"} for name in names):
            boxes.append([float(value) for value in widget["/Rect"]])
    if len(boxes) < 2:
        raise RuntimeError(f"Expected both Other Modifications text boxes, found {len(boxes)}")
    x0 = min(box[0] for box in boxes)
    y0 = min(box[1] for box in boxes)
    x1 = max(box[2] for box in boxes)
    y1 = max(box[3] for box in boxes)
    width = float(page.mediabox.width)
    height = float(page.mediabox.height)
    return {
        "fieldPath": "optionPeriod",
        "docId": "amendment-1",
        "page": page_number,
        "box": {
            "left": round(x0 / width * 100, 3),
            "top": round((1 - y1 / height) * 100, 3),
            "width": round((x1 - x0) / width * 100, 3),
            "height": round((y1 - y0) / height * 100, 3),
        },
        "label": "Option period extension",
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    address = "789 Sample Road, Austin, TX 78703"
    contract = create_packet(
        "trec-20-19-resale-effective-2026-07-01.pdf",
        "SYNTHETIC-S3-resale-contract.pdf",
        {
            "1 PARTIES The parties to this contract are": "Alex Example",
            "Seller and": "Jane Sample",
            "Texas known as": address,
            "Address of Property": address,
            "undefined_3": "82,500",
            "B Sum of all financing described in the attached": "/On",
            "undefined_5": "412,500",
        },
    )
    amendment = create_packet(
        "trec-39-11-amendment-effective-2026-07-01.pdf",
        "SYNTHETIC-S3-amendment.pdf",
        {
            "Street Address and City": address,
            "10": "/On",
            "Text5.1": "Option period is extended to forty-five calendar days after the Effective Date.",
            "Text4.1": "The Closing Date remains September 14, 2026.",
        },
    )
    contract_pages = render(contract, "contract")
    amendment_pages = render(amendment, "amendment")
    data = {
        "scenarioId": "s3-option-past-closing",
        "documents": [
            {"id": "contract", "label": "TREC 20-19 (synthetic)", "pages": contract_pages},
            {"id": "amendment-1", "label": "TREC 39-11 (synthetic)", "pages": amendment_pages},
        ],
        "evidence": [find_highlight(amendment)],
    }
    (OUT / "evidence.json").write_text(json.dumps(data, indent=2) + "\n")
    print(f"Generated {len(contract_pages)} contract pages, {len(amendment_pages)} amendment pages")
    print(json.dumps(data["evidence"][0], indent=2))


if __name__ == "__main__":
    main()
