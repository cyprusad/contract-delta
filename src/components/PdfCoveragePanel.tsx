"use client";

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { DealTerms, AnalysisResult, Citation } from '@/lib/types';
import type { BBox, SourceRef } from '@/lib/documents/types';
type DateTerm = NonNullable<DealTerms['closingDate']['value']>;

type PdfSummary = {
  documents: Array<{
    id: string;
    formId: string;
    formVersion: string | null;
    pageCount: number;
    pages: Array<{ n: number; width: number; height: number; status: 'parsed' | 'needs_ocr'; imageUrl: string }>;
    fieldCount: number;
    mappedFieldCount: number;
    pagesWithText: number;
    pagesNeedingReview: number[];
    supportedTerms: string[];
    notSpecifiedTerms: string[];
    mappedTerms: string[];
    formTerms: Partial<DealTerms>;
    textTerms: Partial<DealTerms>;
    disagreements: string[];
    populatedFieldCount: number;
    unmappedPopulatedCount: number;
    unmappedPopulatedFields: Array<{ name: string; value: string | boolean; page: number }>;
    notAnalyzedFields: Array<{ name: string; page: number; populated: boolean; value: string | boolean | null }>;
    warnings: string[];
  }>;
};
type PdfLinks = { id: string; label: string; url: string }[];

export function PdfCoveragePanel({ summary, links, result, selectedField }: { summary: PdfSummary | null; links?: PdfLinks; result: AnalysisResult; selectedField: string | null }) {
  const [selection, setSelection] = useState<{ docId: string; page: number; term: string; citations: Citation[] } | null>(null);
  useEffect(() => {
    if (!summary || !selectedField) return;
    for (const document of summary.documents) {
      if (!document.mappedTerms.includes(selectedField)) continue;
      const key = selectedField as keyof DealTerms;
      const sources = [...(document.formTerms[key]?.citations ?? []), ...(document.textTerms[key]?.citations ?? [])]
        .map((citation) => citation.source).filter((source): source is SourceRef => Boolean(source));
      const page = sources.find((source) => source.bbox)?.page ?? sources[0]?.page;
      const analysisTerm = document.id === 'contract'
        ? result.versions[0]?.terms[key]
        : result.versions.find((version) => version.label === 'Amendment 1')?.terms[key];
      if (page) {
        setSelection({
          docId: document.id,
          page,
          term: selectedField,
          citations: [...(document.formTerms[key]?.citations ?? []), ...(document.textTerms[key]?.citations ?? []), ...(analysisTerm?.citations ?? [])],
        });
        return;
      }
    }
  }, [summary, selectedField, result]);
  if (!summary?.documents.length) return null;
  return <section aria-label="PDF extraction coverage" className="mb-4 space-y-3">
    <div className="flex flex-wrap gap-2">{links?.map((pdf) => <a key={pdf.id} href={pdf.url} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">{pdf.label} ↗</a>)}</div>
    <div className="grid gap-3 md:grid-cols-2">{summary.documents.map((pdf) => {
      const isContract = pdf.id === 'contract';
      return <article key={pdf.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">TREC {pdf.formId}{pdf.formVersion ? ` · ${pdf.formVersion}` : ''}</h3><span className="rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">{pdf.pagesWithText}/{pdf.pageCount} pages read</span></div>
        <p className="mt-2">{pdf.mappedFieldCount} of {pdf.fieldCount} form fields mapped; {pdf.mappedTerms.length} of {pdf.supportedTerms.length} scoped terms read. {pdf.populatedFieldCount} fields are populated; {pdf.unmappedPopulatedCount} populated values are outside the mapping.</p>
        {pdf.pagesNeedingReview.length > 0 && <p className="mt-1 text-amber-900">Pages needing review: {pdf.pagesNeedingReview.join(', ')}.</p>}
        {pdf.notSpecifiedTerms.length > 0 && <p className="mt-1 text-slate-500">Not specified or unchecked: {pdf.notSpecifiedTerms.join(', ')}.</p>}
        {pdf.mappedTerms.length > 0 && <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2">{pdf.mappedTerms.map((fieldPath) => {
          const key = fieldPath as keyof DealTerms;
          const formValue = pdf.formTerms[key]?.value;
          const textValue = pdf.textTerms[key]?.value;
          const analysisTerm = isContract
            ? result.versions[0]?.terms[key]
            : result.versions.find((version) => version.label === 'Amendment 1')?.terms[key];
          const analysisValue = analysisTerm?.value;
          const hasForm = formValue !== null && formValue !== undefined;
          const hasPageText = textValue !== null && textValue !== undefined;
          const both = hasForm && hasPageText;
          const agree = both && sameTermValue(formValue, textValue);
          const documentValue = hasPageText ? textValue : formValue;
          const matchesAnalysis = documentValue !== null && documentValue !== undefined && analysisValue !== null && analysisValue !== undefined && sameTermValue(documentValue, analysisValue);
          const pdfUrl = links?.find((link) => link.id === pdf.id)?.url;
          const refs = [...(pdf.formTerms[key]?.citations ?? []), ...(pdf.textTerms[key]?.citations ?? [])]
            .concat(analysisTerm?.citations ?? [])
            .map((citation) => citation.source).filter((source): source is SourceRef => Boolean(source));
          const page = refs.find((source) => source.bbox)?.page ?? refs[0]?.page;
          const analysisUnclear = analysisTerm?.status === 'unclear';
          const status = analysisUnclear ? 'Needs review' : agree ? 'Both agree' : both ? 'Disagree' : hasForm ? 'Form only' : hasPageText ? 'Text only' : 'Not mapped';
          const style = agree && !analysisUnclear ? 'bg-emerald-50 text-emerald-800' : both || analysisUnclear ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600';
          return (
            <li key={fieldPath} className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  if (page) setSelection({
                    docId: pdf.id,
                    page,
                    term: fieldPath,
                    citations: [...(pdf.formTerms[key]?.citations ?? []), ...(pdf.textTerms[key]?.citations ?? []), ...(analysisTerm?.citations ?? [])],
                  });
                }}
                className="text-left font-medium text-blue-800 underline decoration-dotted underline-offset-2"
              >{fieldPath}: {formatValue(hasForm ? formValue : textValue)}</button>
              <div className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 font-semibold ${style}`}>{status}</span>
                {pdfUrl && page && <a href={`${pdfUrl}#page=${page}`} target="_blank" rel="noreferrer" className="font-semibold text-blue-800 underline">Open PDF p. {page} ↗</a>}
              </div>
              {both && !agree && <span className="w-full text-amber-900">Form: {formatValue(formValue)} · Page text: {formatValue(textValue)}</span>}
              {analysisUnclear && <span className="w-full text-amber-900">Analysis: {analysisTerm.raw ?? 'The model and form readings could not be reconciled.'}</span>}
              {hasPageText && !analysisUnclear && <span className={`w-full ${matchesAnalysis ? 'text-slate-500' : 'text-amber-900'}`}>{matchesAnalysis ? 'Analysis agrees.' : `Analysis: ${formatValue(analysisValue)}`}</span>}
            </li>
          );
        })}</ul>}
        {selection?.docId === pdf.id && <PdfPageViewer document={pdf} selection={selection} onNavigate={(page) => setSelection({ ...selection, page })} pdfUrl={links?.find((link) => link.id === pdf.id)?.url} />}
        <details className="mt-2"><summary className="cursor-pointer font-medium">Show fields not analyzed · {pdf.notAnalyzedFields.length}</summary><ul className="mt-2 max-h-48 space-y-1 overflow-auto">{pdf.notAnalyzedFields.map((field, index) => <li key={`${field.name}-${index}`} className="break-words">p. {field.page} · {field.name} · {field.populated ? `filled: ${String(field.value)}` : 'blank'}</li>)}</ul></details>
        {pdf.warnings.length > 0 && <p className="mt-2 text-amber-900">{pdf.warnings.join(' ')}</p>}
      </article>;
    })}</div>
  </section>;
}

function PdfPageViewer({
  document,
  selection,
  onNavigate,
  pdfUrl,
}: {
  document: PdfSummary['documents'][number];
  selection: { docId: string; page: number; term: string; citations: Citation[] };
  onNavigate: (page: number) => void;
  pdfUrl?: string;
}) {
  const page = document.pages.find((item) => item.n === selection.page);
  if (!page) return null;
  const citations = selection.citations;
  const boxes = citations.flatMap((citation) => citation.source?.bbox ? [{ bbox: citation.source.bbox, method: citation.source.method }] : []);
  return <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <div><p className="font-semibold text-slate-900">{selection.term} · page {page.n} of {document.pageCount}</p><p className="text-[11px] text-slate-500">Blue: Form field · amber: Page text</p></div>
      <div className="flex gap-1"><button type="button" disabled={page.n <= 1} onClick={() => onNavigate(page.n - 1)} className="rounded border px-2 py-1 disabled:opacity-40">Previous</button><button type="button" disabled={page.n >= document.pageCount} onClick={() => onNavigate(page.n + 1)} className="rounded border px-2 py-1 disabled:opacity-40">Next</button></div>
    </div>
    <div className="relative mx-auto w-full max-w-[760px] overflow-hidden border border-slate-300 bg-white shadow-sm">
      <img src={page.imageUrl} alt={`TREC ${document.formId} page ${page.n}`} className="block h-auto w-full" />
      {boxes.filter(({ bbox }) => bbox.page === page.n).map(({ bbox, method }, index) => <div key={`${method}-${index}`} aria-label={`${method} citation highlight`} className={`pointer-events-none absolute border-2 ${method === 'acroform' ? 'border-sky-600 bg-sky-300/20' : 'border-amber-500 bg-amber-300/20'}`} style={bboxStyle(bbox, page.width, page.height)} />)}
    </div>
    {boxes.length === 0 && <p className="mt-2 text-amber-900">The citation has no page geometry to highlight.</p>}
    {pdfUrl && <a href={pdfUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-blue-800 underline">Open original PDF ↗</a>}
  </div>;
}

function bboxStyle(bbox: BBox, width: number, height: number): CSSProperties {
  return {
    left: `${bbox.x / width * 100}%`,
    top: `${(1 - (bbox.y + bbox.h) / height) * 100}%`,
    width: `${bbox.w / width * 100}%`,
    height: `${bbox.h / height * 100}%`,
  };
}

function sameTermValue(a: unknown, b: unknown): boolean {
  if (isDateTerm(a) && isDateTerm(b)) {
    if (a.kind !== b.kind) return false;
    if (a.kind === 'absolute' && b.kind === 'absolute') return a.iso === b.iso;
    if (a.kind === 'relative' && b.kind === 'relative') {
      return a.days === b.days && a.dayType === b.dayType && a.direction === b.direction && a.anchor === b.anchor;
    }
    return false;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

function isDateTerm(value: unknown): value is DateTerm {
  return typeof value === 'object' && value !== null && 'kind' in value;
}

function formatValue(value: unknown): string {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value);
}
