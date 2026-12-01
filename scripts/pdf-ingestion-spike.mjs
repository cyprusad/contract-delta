#!/usr/bin/env node
/** P2.0: inspect local synthetic TREC PDFs with PDF.js, with no network/API calls. */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const examples = [
  ['contract', 'SYNTHETIC-S3-resale-contract.pdf', path.join(root, 'docs/reference/trec/synthetic')],
  ['amendment', 'SYNTHETIC-S3-amendment.pdf', path.join(root, 'docs/reference/trec/synthetic')],
];
const corpusIndexPath = path.join(root, 'docs/reference/trec/synthetic/corpus/index.json');
try {
  const corpusIndex = JSON.parse(await readFile(corpusIndexPath, 'utf8'));
  for (const scenario of corpusIndex.cases) {
    for (const document of scenario.documents) {
      examples.push([`${scenario.id}-${document.id}`, document.acroformFile ?? document.file, path.join(root, 'docs/reference/trec/synthetic/corpus', scenario.id)]);
    }
  }
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const outputDirectory = path.join(root, 'docs/reference/trec/inventory');

await mkdir(outputDirectory, { recursive: true });
for (const [kind, filename, directory] of examples) {
  const filenameOnDisk = path.join(directory, filename);
  const data = new Uint8Array(await readFile(filenameOnDisk));
  const loadingTask = getDocument({
    data, isEvalSupported: false, useSystemFonts: true,
    standardFontDataUrl: path.join(root, 'node_modules/pdfjs-dist/standard_fonts') + path.sep,
  });
  const pdf = await loadingTask.promise;
  const pages = [];
  const fields = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 1 });
    const width = viewport.width;
    const height = viewport.height;
    const content = await page.getTextContent();
    const blocks = content.items
      .filter((item) => 'str' in item && item.str.trim())
      .map((item) => {
        return {
          text: item.str,
          bbox: textItemBox(item, pageNumber, viewport),
        };
      });
    const annotations = await page.getAnnotations({ intent: 'display' });
    for (const annotation of annotations) {
      if (!annotation.fieldName) continue;
      const [x0, y0, x1, y1] = annotation.rect;
      fields.push({
        name: annotation.fieldName,
        type: normalizeFieldType(annotation),
        value: annotation.checkBox ? annotation.fieldValue === annotation.exportValue : annotation.fieldValue ?? null,
        exportValue: annotation.exportValue ?? undefined,
        availableValues: annotation.options?.map((option) => option.exportValue).filter(Boolean),
        bbox: pageRectBox([x0, y0, x1, y1], pageNumber, viewport),
      });
    }
    pages.push({
      n: pageNumber,
      width: round(width),
      height: round(height),
      rotation: page.rotate,
      textChars: blocks.reduce((count, block) => count + block.text.length, 0),
      status: blocks.length ? 'parsed' : 'needs_ocr',
      blocks,
    });
    page.cleanup();
  }
  await loadingTask.destroy();

  const dump = { source: filename, pageCount: pages.length, pages, fields, warnings: [] };
  const outputName = kind === 'contract' ? 'contract' : kind === 'amendment' ? 'amendment' : kind;
  const output = path.join(outputDirectory, `${outputName}-pdfjs-dump.json`);
  await writeFile(output, `${JSON.stringify(dump, null, 2)}\n`);
  console.log(`${filename}: ${pages.length} pages, ${fields.length} fields, ${pages.reduce((sum, page) => sum + page.textChars, 0)} text chars`);
  console.log(`  ${output}`);
  console.log(`  first text: ${pages.find((page) => page.blocks.length)?.blocks.slice(0, 4).map((block) => block.text).join(' | ') ?? '(none)'}`);
  console.log(`  sample fields: ${fields.slice(0, 4).map((field) => `${field.name} [${field.type}]`).join(', ') || '(none)'}`);
}

function normalizeFieldType(annotation) {
  if (annotation.fieldType === 'Tx') return 'text';
  if (annotation.fieldType === 'Btn' && annotation.radioButton) return 'radio';
  if (annotation.fieldType === 'Btn' && annotation.checkBox) return 'checkbox';
  if (annotation.fieldType === 'Ch') return 'choice';
  return 'other';
}

function textItemBox(item, page, viewport) {
  const [a, b, c, d, e, f] = item.transform;
  const xLength = Math.hypot(a, b) || 1;
  const yLength = Math.hypot(c, d) || 1;
  const width = item.width;
  const height = item.height || yLength;
  const ux = a / xLength;
  const uy = b / xLength;
  const vx = c / yLength;
  const vy = d / yLength;
  return pointsBox([
    [e, f],
    [e + ux * width, f + uy * width],
    [e + vx * height, f + vy * height],
    [e + ux * width + vx * height, f + uy * width + vy * height],
  ], page, viewport);
}

function pageRectBox([x0, y0, x1, y1], page, viewport) {
  return pointsBox([[x0, y0], [x0, y1], [x1, y0], [x1, y1]], page, viewport);
}

function pointsBox(points, page, viewport) {
  const matrix = viewport.transform;
  const converted = points.map(([x, y]) => {
    const screenX = matrix[0] * x + matrix[2] * y + matrix[4];
    const screenY = matrix[1] * x + matrix[3] * y + matrix[5];
    return [screenX, viewport.height - screenY];
  });
  const xs = converted.map(([x]) => x);
  const ys = converted.map(([, y]) => y);
  const left = Math.min(...xs);
  const bottom = Math.min(...ys);
  return {
    page,
    x: round(left),
    y: round(bottom),
    w: round(Math.max(...xs) - left),
    h: round(Math.max(...ys) - bottom),
  };
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}
