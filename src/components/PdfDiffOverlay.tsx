'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Citation, DealTerms, Finding, TermDiff } from '@/lib/types';
import type { BBox, SourceRef } from '@/lib/documents/types';
import { formatValue, termLabel } from './format';

type CitedValue = { value: unknown; citations: Citation[] };
type PdfPage = { n: number; width: number; height: number; status: 'parsed' | 'needs_ocr'; imageUrl: string };
type PdfSummaryDocument = {
  id: string;
  formId: string;
  formVersion: string | null;
  pageCount: number;
  pages: PdfPage[];
  fieldCount: number;
  mappedFieldCount: number;
  pagesWithText: number;
  pagesNeedingReview: number[];
  disagreements: string[];
  warnings: string[];
  notAnalyzedFields: Array<{ name: string; page: number; populated: boolean; value: string | boolean | null }>;
  formTerms: Partial<Record<keyof DealTerms, CitedValue>>;
  textTerms: Partial<Record<keyof DealTerms, CitedValue>>;
};
export type PdfSummaryData = { documents: PdfSummaryDocument[] };

type EvidencePoint = {
  id: string;
  fieldPath: keyof DealTerms | 'finding';
  fieldLabel: string;
  documentId: string;
  documentLabel: string;
  page: number;
  bbox: BBox;
  method: 'acroform' | 'page_text' | 'manual';
  side: 'before' | 'after';
  quote: string;
  value: unknown;
};

export function PdfDiffOverlay({
  summary,
  diff,
  diffs,
  findings,
  onClose,
}: {
  summary: PdfSummaryData;
  diff: TermDiff;
    diffs: TermDiff[];
  findings: Finding[];
  onClose: () => void;
}) {
  const [activeDocumentId, setActiveDocumentId] = useState('');
  const [activePage, setActivePage] = useState(1);
  const points = useMemo(() => collectEvidence(summary, diffs, findings), [summary, diffs, findings]);
  const documents = [...summary.documents].sort((left, right) => packetDocumentOrder(left.id) - packetDocumentOrder(right.id));
  const activeDocument = documents.find((document) => document.id === activeDocumentId) ?? documents[0];
  const page = activeDocument?.pages.find((item) => item.n === activePage)
    ?? activeDocument?.pages.find((item) => points.some((point) => point.documentId === activeDocument.id && point.page === item.n))
    ?? activeDocument?.pages[0];
  const pagePoints = points.filter((point) => point.documentId === activeDocument?.id && point.page === page?.n);
  const relatedFindings = findings.filter((finding) => finding.relatedFields.includes(diff.fieldPath)
    || finding.citations.some((citation) => citation.source?.documentId === activeDocument?.id && citation.source.page === page?.n));
  const before = formatValue(diff.fieldPath, diff.before);
  const after = formatValue(diff.fieldPath, diff.after);

  useEffect(() => {
    if (!activeDocument) return;
    setActiveDocumentId(activeDocument.id);
    const firstPage = points.find((point) => point.documentId === activeDocument.id)?.page ?? activeDocument.pages[0]?.n ?? 1;
    setActivePage(firstPage);
  }, [activeDocument?.id, points]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!activeDocument || !page) return null;
  const currentPageIndex = activeDocument.pages.findIndex((item) => item.n === page.n);
  const selectDocument = (document: PdfSummaryDocument) => {
    setActiveDocumentId(document.id);
    setActivePage(points.find((point) => point.documentId === document.id)?.page ?? document.pages[0]?.n ?? 1);
  };

  return <div className="fixed inset-0 z-50 flex items-stretch justify-end bg-slate-950/55" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="pdf-diff-title" className="flex h-full w-full max-w-[1180px] flex-col overflow-hidden bg-slate-50 shadow-2xl">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">PDF change review</p>
          <h2 id="pdf-diff-title" className="mt-1 text-xl font-semibold text-slate-900">All PDF evidence · {diffs.length} changes · {findings.length} findings</h2>
          <p className="mt-1 break-words text-sm"><span className="font-medium text-rose-800">Before: {before}</span><span className="px-2 text-slate-400" aria-hidden="true">→</span><span className="font-medium text-emerald-800">After: {after}</span></p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close PDF change review" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-emerald-700">Close <span aria-hidden="true">×</span></button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
            <nav className="flex min-w-0 flex-1 gap-1 overflow-x-auto" role="tablist" aria-label="Choose a document">
              {documents.map((document) => <button
                key={document.id}
                type="button"
                role="tab"
                aria-selected={document.id === activeDocument.id}
                onClick={() => selectDocument(document)}
                className={`shrink-0 border-b-2 px-3 py-2 text-sm font-semibold ${document.id === activeDocument.id ? 'border-emerald-700 text-emerald-900' : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'}`}
              >{documentLabel(document.id)}</button>)}
            </nav>
            <div className="flex w-full flex-wrap items-center justify-between gap-3 text-xs text-slate-600 sm:w-auto sm:justify-end">
              <div className="min-w-0 font-semibold text-slate-700"><span>{documentLabel(activeDocument.id)}{activeDocument.id === 'contract' ? ' · before' : ' · after'}</span><span className="ml-2 text-slate-500">TREC {activeDocument.formId}{activeDocument.formVersion ? ` · ${activeDocument.formVersion}` : ''}</span></div>
              <div className="flex items-center gap-2">
                <button type="button" disabled={currentPageIndex <= 0} onClick={() => setActivePage(activeDocument.pages[currentPageIndex - 1]?.n ?? page.n)} className="rounded-md border border-slate-300 px-3 py-2 font-semibold disabled:opacity-40">Previous page</button>
                <span className="min-w-24 text-center">Page {page.n} of {activeDocument.pageCount}</span>
                <button type="button" disabled={currentPageIndex < 0 || currentPageIndex >= activeDocument.pages.length - 1} onClick={() => setActivePage(activeDocument.pages[currentPageIndex + 1]?.n ?? page.n)} className="rounded-md border border-slate-300 px-3 py-2 font-semibold disabled:opacity-40">Next page</button>
              </div>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-6">
            <figure className="relative mx-auto w-full max-w-[820px] border border-slate-300 bg-white shadow-lg">
              <img src={page.imageUrl} alt={`TREC ${activeDocument.formId}, page ${page.n}`} className="block h-auto w-full" />
              {pagePoints.map((point, index) => <div key={point.id} aria-label={`${point.fieldLabel}, ${point.side} ${point.method} evidence: ${point.quote}`} title={`${point.fieldLabel} · ${point.side === 'before' ? 'Before' : 'After'} · ${point.method === 'acroform' ? 'Form field' : point.method === 'page_text' ? 'Page text' : 'Manual'} · ${point.quote}`} className={`pointer-events-none absolute ${point.fieldPath === diff.fieldPath ? 'border-[3px]' : 'border-2'} ${point.side === 'before' ? 'border-rose-600 bg-rose-300/20' : 'border-emerald-600 bg-emerald-300/20'}`} style={bboxStyle(expandBBox(point.bbox, page.width, page.height), page.width, page.height)}>
                <span className={`absolute -left-5 -top-2.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white px-1 text-[10px] font-bold text-white shadow ${point.side === 'before' ? 'bg-rose-700' : 'bg-emerald-700'}`}>{index + 1}</span>
              </div>)}
            </figure>
            <div className="mx-auto mt-3 flex max-w-[820px] flex-wrap gap-4 text-xs text-slate-600"><span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded-sm bg-rose-600"/>Before values</span><span className="inline-flex items-center gap-2"><i className="h-3 w-3 rounded-sm bg-emerald-600"/>Amendment values</span><span>Thicker outline marks the selected change.</span></div>
          </div>
        </div>

        <aside className="max-h-[42vh] shrink-0 overflow-y-auto border-t border-slate-200 bg-white p-4 lg:max-h-none lg:w-[350px] lg:border-l lg:border-t-0 lg:p-5">
          <h3 className="font-semibold text-slate-900">Evidence on this page</h3>
          <p className="mt-1 text-xs text-slate-500">TREC {activeDocument.formId}{activeDocument.formVersion ? ` · ${activeDocument.formVersion}` : ''} · {activeDocument.mappedFieldCount} of {activeDocument.fieldCount} form fields mapped · {activeDocument.pagesWithText}/{activeDocument.pageCount} pages read</p>
          {activeDocument.disagreements.includes(diff.fieldPath) && <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p className="font-semibold">The two readings disagree</p><p className="mt-1">Form field: {formatValue(diff.fieldPath, activeDocument.formTerms[diff.fieldPath]?.value)} · Page text: {formatValue(diff.fieldPath, activeDocument.textTerms[diff.fieldPath]?.value)}</p></div>}
          {pagePoints.length ? <ol className="mt-3 space-y-3">{pagePoints.map((point, index) => <li key={point.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex flex-wrap items-center gap-2"><span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white ${point.side === 'before' ? 'bg-rose-700' : 'bg-emerald-700'}`}>{index + 1}</span><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">{point.fieldLabel} · {point.side} · {point.method === 'acroform' ? 'Form field' : point.method === 'page_text' ? 'Page text' : 'Source text'}</span></div>
            <blockquote className="mt-2 break-words text-sm leading-5 text-slate-800">“{point.quote}”</blockquote>
            {point.value !== null && point.value !== undefined && <p className="mt-2 text-xs text-slate-500">Read value: {formatValue(diff.fieldPath, point.value)}</p>}
          </li>)}</ol> : <p className="mt-2 text-sm text-slate-600">No coordinate-level source was returned for this page.</p>}
          {relatedFindings.length > 0 && <section className="mt-5 border-t border-slate-200 pt-4"><h3 className="font-semibold text-slate-900">Related checks</h3><ul className="mt-2 space-y-2">{relatedFindings.map((finding) => <li key={finding.id} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-semibold text-slate-800">{finding.title}</p><p className="mt-1 text-slate-600">{finding.plainLanguage}</p></li>)}</ul></section>}
          {activeDocument.pagesNeedingReview.length > 0 && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-950">Pages needing review: {activeDocument.pagesNeedingReview.join(', ')}.</p>}
          <details className="mt-5 border-t border-slate-200 pt-4"><summary className="cursor-pointer text-sm font-semibold text-slate-800">Fields outside analysis scope · {activeDocument.notAnalyzedFields.length}</summary><ul className="mt-2 max-h-56 space-y-1 overflow-auto text-xs text-slate-600">{activeDocument.notAnalyzedFields.map((field, index) => <li key={`${field.name}-${index}`} className="break-words">p. {field.page} · {field.name} · {field.populated ? `filled: ${String(field.value)}` : 'blank'}</li>)}</ul></details>
          <p className="mt-5 text-[11px] leading-4 text-slate-500">Boxes are positioned from the PDF reader’s page coordinates. The source method and quoted text are shown for each point.</p>
        </aside>
      </div>
    </section>
  </div>;
}

function collectEvidence(summary: PdfSummaryData, diffs: TermDiff[], findings: Finding[]): EvidencePoint[] {
  const result: EvidencePoint[] = [];
  for (const diff of diffs) {
    for (const document of summary.documents) {
      const side = document.id === 'contract' ? 'before' : 'after';
      const label = `${document.id === 'contract' ? 'Contract' : 'Amendment'} · TREC ${document.formId}`;
      const key = diff.fieldPath;
      const readings = [document.formTerms[key], document.textTerms[key]].filter((item): item is CitedValue => Boolean(item));
      for (const reading of readings) {
        for (const [citationIndex, citation] of reading.citations.entries()) {
          const source = citation.source;
          if (!source?.bbox) continue;
          result.push(toPoint(diff.fieldPath, termLabel(diff.fieldPath), document.id, label, side, source, citation, reading.value, citationIndex));
        }
      }
    }
  }

  for (const finding of findings) {
    const fieldPath = finding.relatedFields[0] ?? 'finding';
    for (const citation of finding.citations) {
      const source = citation.source;
      if (!source?.bbox) continue;
      const document = summary.documents.find((item) => item.id === source.documentId);
      if (!document) continue;
      const side = document.id === 'contract' ? 'before' : 'after';
      result.push(toPoint(
        fieldPath,
        finding.relatedFields.length ? `${termLabel(fieldPath as keyof DealTerms)} · ${finding.title}` : finding.title,
        document.id,
        `${documentLabel(document.id)} · TREC ${document.formId}`,
        side,
        source,
        citation,
        undefined,
        result.length,
      ));
    }
  }

  const unique = new Map<string, EvidencePoint>();
  for (const point of result) {
    const box = point.bbox;
    const key = [point.documentId, point.page, point.method, box.x, box.y, box.w, box.h, point.quote].join('|');
    if (!unique.has(key)) unique.set(key, point);
  }
  return [...unique.values()];
}

function documentLabel(documentId: string): string {
  if (documentId === 'contract') return 'Contract';
  const amendment = /^amendment-(\d+)$/.exec(documentId);
  return amendment ? `Amendment ${amendment[1]}` : documentId;
}

function packetDocumentOrder(documentId: string): number {
  if (documentId === 'contract') return 0;
  const amendment = /^amendment-(\d+)$/.exec(documentId);
  return amendment ? Number(amendment[1]) : Number.MAX_SAFE_INTEGER;
}

function toPoint(
  fieldPath: keyof DealTerms | 'finding',
  fieldLabel: string,
  documentId: string,
  documentLabel: string,
  side: 'before' | 'after',
  source: SourceRef,
  citation: Citation,
  value: unknown,
  index: number,
): EvidencePoint {
  return {
    id: `${fieldPath}-${documentId}-${source.page}-${source.method}-${source.fieldName ?? index}-${source.bbox!.x}-${source.bbox!.y}`,
    fieldPath,
    fieldLabel,
    documentId,
    documentLabel,
    page: source.page,
    bbox: source.bbox!,
    method: source.method,
    side,
    quote: citation.quote,
    value,
  };
}

function bboxStyle(bbox: BBox, width: number, height: number): CSSProperties {
  return {
    left: `${bbox.x / width * 100}%`,
    top: `${(1 - (bbox.y + bbox.h) / height) * 100}%`,
    width: `${bbox.w / width * 100}%`,
    height: `${bbox.h / height * 100}%`,
  };
}

function expandBBox(bbox: BBox, pageWidth: number, pageHeight: number): BBox {
  const padX = bbox.w * 0.25;
  const padY = bbox.h * 0.25;
  const x = Math.max(0, bbox.x - padX);
  const y = Math.max(0, bbox.y - padY);
  const right = Math.min(pageWidth, bbox.x + bbox.w + padX);
  const top = Math.min(pageHeight, bbox.y + bbox.h + padY);
  return { ...bbox, x, y, w: right - x, h: top - y };
}
