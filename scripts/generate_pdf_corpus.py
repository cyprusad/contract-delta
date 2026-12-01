#!/usr/bin/env python3
"""Generate flattened S1-S3 PDF fixtures from one JSON spec. No network/API calls."""

import json
import subprocess
import tempfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf._page import PageObject
from pypdf.generic import DecodedStreamObject, NameObject

from fill_synthetic_trec import FORMS, cover_page

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "fixtures/pdf-corpus/corpus.json"
OUTPUT = ROOT / "docs/reference/trec/synthetic/corpus"


def make_pdf(source_name: str, output: Path, fields: dict[str, str], case_id: str, flatten: bool) -> None:
    reader = PdfReader(str(FORMS / source_name))
    writer = PdfWriter()
    writer.append(reader)
    writer.insert_page(cover_page(writer), 0)
    for page in writer.pages[1:]:
        writer.update_page_form_field_values(page, fields, auto_regenerate=True, flatten=flatten)
    writer.add_metadata({
        "/Title": f"Synthetic sample: {case_id}",
        "/Subject": "Invented demo data; not for execution",
    })
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("wb") as stream:
        writer.write(stream)


def render(pdf_path: Path, output_prefix: Path) -> list[str]:
    with tempfile.TemporaryDirectory() as temp_dir:
        prefix = Path(temp_dir) / "page"
        subprocess.run(["pdftoppm", "-png", "-r", "72", str(pdf_path), str(prefix)], check=True)
        pages = sorted(Path(temp_dir).glob("page-*.png"), key=lambda p: int(p.stem.rsplit("-", 1)[1]))
        names = []
        for index, page in enumerate(pages, 1):
            destination = output_prefix.parent / f"{output_prefix.name}-p{index:02}.png"
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(page.read_bytes())
            names.append(destination.name)
        return names


def make_image_only_pdf(output: Path) -> None:
    """Make a real raster-only page to exercise the needs_ocr detection path."""
    writer = PdfWriter()
    page = PageObject.create_blank_page(None, width=612, height=792)
    image_content = DecodedStreamObject()
    image_content.set_data(b"q 612 0 0 792 0 0 cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID FF0000> EI Q")
    page[NameObject("/Contents")] = writer._add_object(image_content)
    writer.add_page(page)
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("wb") as stream:
        writer.write(stream)


def main() -> None:
    spec = json.loads(SPEC.read_text())
    index = {"version": spec["version"], "cases": []}
    for case in spec["cases"]:
        directory = OUTPUT / case["id"]
        contract = directory / "contract.pdf"
        amendment = directory / "amendment.pdf"
        contract_acroform = directory / "contract-acroform.pdf"
        amendment_acroform = directory / "amendment-acroform.pdf"
        make_pdf(case["contractForm"], contract, case["contractFields"], case["id"], flatten=True)
        make_pdf(case["contractForm"], contract_acroform, case["contractFields"], case["id"], flatten=False)
        make_pdf(case["amendmentForm"], amendment, case["amendmentFields"], case["id"], flatten=True)
        make_pdf(case["amendmentForm"], amendment_acroform, case["amendmentFields"], case["id"], flatten=False)
        contract_pages = render(contract, directory / "contract")
        amendment_pages = render(amendment, directory / "amendment")
        expected_path = (SPEC.parent / case["expected"]).resolve().relative_to(ROOT)
        index["cases"].append({
            "id": case["id"],
            "documents": [
                {"id": "contract", "file": "contract.pdf", "acroformFile": "contract-acroform.pdf", "pages": contract_pages},
                {"id": "amendment-1", "file": "amendment.pdf", "acroformFile": "amendment-acroform.pdf", "pages": amendment_pages},
            ],
            "expected": expected_path.as_posix(),
        })
    OUTPUT.mkdir(parents=True, exist_ok=True)
    edge_fixture = OUTPUT / "edge/image-only.pdf"
    make_image_only_pdf(edge_fixture)
    index["edgeFixtures"] = {"imageOnly": "edge/image-only.pdf"}
    (OUTPUT / "index.json").write_text(json.dumps(index, indent=2) + "\n")
    print(f"Generated {len(index['cases'])} synthetic PDF pairs under {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
