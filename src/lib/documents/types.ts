import type { DealTerms } from '../types';

export type BBox = { page: number; x: number; y: number; w: number; h: number };
export type PdfTextBlock = { text: string; bbox: BBox };
export type PdfPage = {
  n: number;
  width: number;
  height: number;
  rotation: number;
  textChars: number;
  status: 'parsed' | 'needs_ocr';
  blocks: PdfTextBlock[];
};
export type PdfFieldType = 'text' | 'checkbox' | 'radio' | 'choice' | 'other';
export type PdfField = {
  name: string;
  type: PdfFieldType;
  value: string | boolean | null;
  exportValue?: string;
  availableValues?: string[];
  bbox: BBox;
};
export type SourceDocument = {
  id: string;
  fileName: string;
  formId: '20-19' | '39-11' | 'unknown';
  formVersion: string | null;
  pageCount: number;
  pages: PdfPage[];
  fields: PdfField[];
  warnings: string[];
};
export type SourceRef = {
  documentId: string;
  page: number;
  method: 'acroform' | 'page_text' | 'manual';
  fieldName?: string;
  label?: string;
  bbox?: BBox;
};
export type Reading = {
  terms: Partial<DealTerms>;
  sources: Record<string, SourceRef[]>;
  warnings: string[];
};
