#!/usr/bin/env python3
"""Generate flattened S1-S3 PDF fixtures from one JSON spec. No network/API calls."""

import json
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from pypdf import PdfReader, PdfWriter
from pypdf._page import PageObject
from pypdf.generic import DecodedStreamObject, NameObject

from fill_synthetic_trec import (
    FORMS,
    add_signature_labels,
    add_text_labels,
    add_visual_checkmark,
    amendment_values_with_na,
)

ROOT = Path(__file__).resolve().parents[1]
SPEC = ROOT / "fixtures/pdf-corpus/corpus.json"
OUTPUT = ROOT / "docs/reference/trec/synthetic/corpus"
PUBLIC_IMAGES = ROOT / "public/trec-pages"


def make_filled_pdf(
    source_name: str,
    output: Path,
    fields: dict[str, str],
    case_id: str,
    signatures: list[str],
    amendment: bool = False,
) -> None:
    reader = PdfReader(str(FORMS / source_name))
    writer = PdfWriter()
    writer.append(reader)
    for page in writer.pages:
        writer.update_page_form_field_values(page, fields, auto_regenerate=True, flatten=False)
    if amendment:
        add_signature_labels(writer, 1, [(52, 177, signatures[0]), (331, 177, signatures[1])])
        # The amendment form's year is printed beside an untagged blank field.
        add_text_labels(writer, 1, [(411, 225, "26", 9)])
        add_text_labels(writer, 1, [(52, 137, "N/A", 9), (331, 137, "N/A", 9)])
    else:
        add_signature_labels(writer, 10, [(90, 465, signatures[0]), (330, 465, signatures[1])])
        add_visual_checkmark(writer, 6, 354, 451)
    writer.add_metadata({
        "/Title": f"Synthetic sample: {case_id}",
        "/Subject": "Invented demo data; typed signature placeholders; not for execution",
    })
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open("wb") as stream:
        writer.write(stream)


def flatten_pdf(source: Path, output: Path, values: dict[str, str]) -> None:
    ghostscript = shutil.which("gs")
    if not ghostscript:
        raise RuntimeError("Ghostscript (gs) is required to create and verify flattened PDF variants.")
    subprocess.run([
        ghostscript, "-q", "-dNOPAUSE", "-dBATCH", "-sDEVICE=pdfwrite", "-dShowAnnots=true",
        f"-sOutputFile={output}", str(source),
    ], check=True)

    flattened = PdfReader(str(output))
    if flattened.get_fields():
        raise RuntimeError(f"Flattening left interactive form fields in {output}.")
    visible_text = "".join(page.extract_text() or "" for page in flattened.pages)
    normalized_text = re.sub(r"[^a-z0-9]", "", visible_text.lower())
    missing = [value for value in values.values() if value and not value.startswith("/")
               and re.sub(r"[^a-z0-9]", "", value.lower()) not in normalized_text]
    if missing:
        raise RuntimeError(f"Flattened page text is missing visible values in {output}: {missing}")


def render(pdf_path: Path, output_prefix: Path) -> list[str]:
    with tempfile.TemporaryDirectory() as temp_dir:
        prefix = Path(temp_dir) / "page"
        subprocess.run(["pdftoppm", "-png", "-r", "144", str(pdf_path), str(prefix)], check=True)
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
        for stale_image in directory.glob("*-p??.png"):
            stale_image.unlink()
        for prefix in ("contract", "amendment"):
            for stale_image in (PUBLIC_IMAGES / case["id"]).glob(f"{prefix}-p??.png"):
                stale_image.unlink()
        contract_fields = {**case["contractContextFields"], **case["contractFields"]}
        amendment_fields = amendment_values_with_na(
            case["amendmentForm"],
            {**case["amendmentContextFields"], **case["amendmentFields"]},
        )
        signers = case.get("signers", ["Jane Sample", "Alex Example"])
        make_filled_pdf(case["contractForm"], contract_acroform, contract_fields, case["id"], signers)
        make_filled_pdf(case["amendmentForm"], amendment_acroform, amendment_fields, case["id"], signers, amendment=True)
        flatten_pdf(contract_acroform, contract, contract_fields)
        flatten_pdf(amendment_acroform, amendment, amendment_fields)
        contract_pages = render(contract, PUBLIC_IMAGES / case["id"] / "contract")
        amendment_pages = render(amendment, PUBLIC_IMAGES / case["id"] / "amendment")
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
    print(f"Generated {len(index['cases'])} flattened PDF pairs and 144-DPI page images under {PUBLIC_IMAGES.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
