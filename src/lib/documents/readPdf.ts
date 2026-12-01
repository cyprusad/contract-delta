import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import path from 'node:path';
import { rectToBBox, textItemToBBox } from './geometry';
import type { PdfField, PdfFieldType, PdfPage, SourceDocument } from './types';

/** Parse an in-memory PDF. Does not upload bytes or call a model/API. */
export async function readPdf(bytes: Uint8Array, fileName = 'document.pdf'): Promise<SourceDocument> {
  GlobalWorkerOptions.workerSrc = path.join(process.cwd(), 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs');
  const task = getDocument({
    data: new Uint8Array(bytes), useSystemFonts: true,
    standardFontDataUrl: path.join(process.cwd(), 'node_modules/pdfjs-dist/standard_fonts') + path.sep,
  });
  const pdf = await task.promise;
  const pages: PdfPage[] = [];
  const fields: PdfField[] = [];
  const warnings: string[] = [];
  try {
    for (let n = 1; n <= pdf.numPages; n += 1) {
      const page = await pdf.getPage(n);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const blocks = content.items.flatMap((item) => {
        if (!('str' in item) || !item.str.trim()) return [];
        return [{ text: item.str, bbox: textItemToBBox(item, n, viewport) }];
      });
      for (const annotation of await page.getAnnotations({ intent: 'display' })) {
        if (!annotation.fieldName) continue;
        const type = normalizeFieldType(annotation);
        const fieldValue = annotation.fieldValue;
        const value = type === 'checkbox'
          ? isExportValueChecked(fieldValue, annotation.exportValue)
          : typeof fieldValue === 'string' || typeof fieldValue === 'boolean' ? fieldValue : null;
        fields.push({
          name: annotation.fieldName,
          type,
          value,
          ...(annotation.exportValue ? { exportValue: annotation.exportValue } : {}),
          ...(annotation.options?.length ? {
            availableValues: annotation.options.map((option: { exportValue: string }) => option.exportValue).filter((value: string) => value.length > 0),
          } : {}),
          bbox: rectToBBox(annotation.rect as [number, number, number, number], n, viewport),
        });
      }
      pages.push({
        n, width: round(viewport.width), height: round(viewport.height), rotation: page.rotate,
        textChars: blocks.reduce((sum, block) => sum + block.text.length, 0),
        status: blocks.length ? 'parsed' : 'needs_ocr', blocks,
      });
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }

  const allText = pages.flatMap((page) => page.blocks.map((block) => block.text)).join(' ');
  const normalizedText = allText.replace(/\s*[-–—]\s*/g, '-').replace(/\s+/g, ' ');
  const formMatch = /TREC\s+NO\.?\s*(20-19|39-11)\b/i.exec(normalizedText);
  // TREC prints the revision date in the form header without a "Revised" label.
  const versionMatch = /\b(\d{2}-\d{2}-\d{4})\b/.exec(normalizedText);
  const formId = (formMatch?.[1] as SourceDocument['formId']) ?? 'unknown';
  if (formId === 'unknown') warnings.push('TREC form number was not identified from page text.');
  if (pages.some((page) => page.status === 'needs_ocr')) warnings.push('One or more pages have no extractable text; OCR may be required.');
  return {
    id: `${formId}:${fileName}`,
    fileName,
    formId,
    formVersion: versionMatch?.[1] ?? null,
    pageCount: pdf.numPages,
    pages,
    fields,
    warnings,
  };
}

function normalizeFieldType(annotation: { fieldType?: string; radioButton?: boolean; checkBox?: boolean }): PdfFieldType {
  if (annotation.fieldType === 'Tx') return 'text';
  if (annotation.fieldType === 'Btn' && annotation.radioButton) return 'radio';
  if (annotation.fieldType === 'Btn' && annotation.checkBox) return 'checkbox';
  if (annotation.fieldType === 'Ch') return 'choice';
  return 'other';
}

function round(value: number): number { return Math.round(value * 1000) / 1000; }

/** Checkbox values are compared with the PDF's actual on-export value, not a hard-coded label. */
export function isExportValueChecked(fieldValue: unknown, exportValue: unknown): boolean {
  return exportValue !== undefined && exportValue !== null && fieldValue === exportValue;
}
