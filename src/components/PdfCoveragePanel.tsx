import type { DealTerms, AnalysisResult } from '@/lib/types';
type DateTerm = NonNullable<DealTerms['closingDate']['value']>;

type PdfSummary = {
  documents: Array<{
    id: string;
    formId: string;
    formVersion: string | null;
    pageCount: number;
    fieldCount: number;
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
    warnings: string[];
  }>;
};
type PdfLinks = { id: string; label: string; url: string }[];

export function PdfCoveragePanel({ summary, links, result }: { summary: PdfSummary | null; links?: PdfLinks; result: AnalysisResult }) {
  if (!summary?.documents.length) return null;
  return <section aria-label="PDF extraction coverage" className="mb-4 space-y-3">
    <div className="flex flex-wrap gap-2">{links?.map((pdf) => <a key={pdf.id} href={pdf.url} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">{pdf.label} ↗</a>)}</div>
    <div className="grid gap-3 md:grid-cols-2">{summary.documents.map((pdf) => {
      const isContract = pdf.id === 'contract';
      return <article key={pdf.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold text-slate-900">TREC {pdf.formId}{pdf.formVersion ? ` · ${pdf.formVersion}` : ''}</h3><span className="rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">{pdf.pagesWithText}/{pdf.pageCount} pages read</span></div>
        <p className="mt-2">{pdf.mappedTerms.length} of {pdf.supportedTerms.length} scoped terms read across {pdf.fieldCount} form fields. {pdf.populatedFieldCount} form fields are populated; {pdf.unmappedPopulatedCount} populated values are outside the current mapping.</p>
        {pdf.pagesNeedingReview.length > 0 && <p className="mt-1 text-amber-900">Pages needing review: {pdf.pagesNeedingReview.join(', ')}.</p>}
        {pdf.notSpecifiedTerms.length > 0 && <p className="mt-1 text-slate-500">Not specified or unchecked: {pdf.notSpecifiedTerms.join(', ')}.</p>}
        {pdf.mappedTerms.length > 0 && <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2">{pdf.mappedTerms.map((fieldPath) => {
          const key = fieldPath as keyof DealTerms;
          const formValue = pdf.formTerms[key]?.value;
          const textValue = pdf.textTerms[key]?.value;
          const analysisValue = isContract
            ? result.versions[0]?.terms[key]?.value
            : result.diffs.find((diff) => diff.toIndex === 1)?.items.find((item) => item.fieldPath === key)?.after;
          const hasForm = formValue !== null && formValue !== undefined;
          const hasPageText = textValue !== null && textValue !== undefined;
          const both = hasForm && hasPageText;
          const agree = both && sameTermValue(formValue, textValue);
          const documentValue = hasPageText ? textValue : formValue;
          const matchesAnalysis = documentValue !== null && documentValue !== undefined && analysisValue !== null && analysisValue !== undefined && sameTermValue(documentValue, analysisValue);
          const pdfUrl = links?.find((link) => link.id === pdf.id)?.url;
          const page = pdf.formTerms[key]?.citations[0]?.source?.page ?? pdf.textTerms[key]?.citations[0]?.source?.page;
          const status = agree ? 'Both agree' : both ? 'Disagree' : hasForm ? 'Form only' : hasPageText ? 'Text only' : 'Not mapped';
          const style = agree ? 'bg-emerald-50 text-emerald-800' : both ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600';
          return <li key={fieldPath} className="flex flex-wrap items-center justify-between gap-2"><span className="font-medium text-slate-800">{fieldPath}: {formatValue(hasForm ? formValue : textValue)}</span><div className="flex items-center gap-2"><span className={`rounded-full px-2 py-0.5 font-semibold ${style}`}>{status}</span>{pdfUrl && page && <a href={`${pdfUrl}#page=${page}`} target="_blank" rel="noreferrer" className="font-semibold text-blue-800 underline">p. {page}</a>}</div>{both && !agree && <span className="w-full text-amber-900">Form: {formatValue(formValue)} · Page text: {formatValue(textValue)}</span>}{hasPageText && <span className={`w-full ${matchesAnalysis ? 'text-slate-500' : 'text-amber-900'}`}>{matchesAnalysis ? 'Cached analysis agrees.' : `Cached analysis: ${formatValue(analysisValue)}`}</span>}</li>;
        })}</ul>}
        <details className="mt-2"><summary className="cursor-pointer font-medium">Show unmapped populated fields</summary><ul className="mt-2 max-h-32 space-y-1 overflow-auto">{pdf.unmappedPopulatedFields.map((field, index) => <li key={`${field.name}-${index}`} className="break-words">p. {field.page} · {field.name}: {String(field.value)}</li>)}</ul></details>
        {pdf.warnings.length > 0 && <p className="mt-2 text-amber-900">{pdf.warnings.join(' ')}</p>}
      </article>;
    })}</div>
  </section>;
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
