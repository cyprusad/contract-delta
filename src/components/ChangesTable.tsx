'use client';

import type { TermDiff } from '@/lib/types';
import { Fragment, type ReactNode } from 'react';
import { formatValue, termLabel } from './format';

export function ChangesTable({
  items, selectedField, onSelect, onOpenPdf,
}: { items: TermDiff[]; selectedField: string | null; onSelect: (field: string) => void; onOpenPdf: (field: keyof import('@/lib/types').DealTerms) => void }) {
  if (items.length === 0) return <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">No substantive term changes found in this comparison.</div>;
  return <>
    <div className="space-y-3 md:hidden">
      {items.map((item) => <article key={item.fieldPath} className={`rounded-xl border bg-white p-4 ${selectedField === item.fieldPath ? 'border-amber-400 ring-2 ring-amber-100' : 'border-slate-200'}`}>
        <button type="button" aria-pressed={selectedField === item.fieldPath} onClick={() => { onSelect(item.fieldPath); onOpenPdf(item.fieldPath); }} className="rounded font-semibold text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-700">{termLabel(item.fieldPath)}</button>
        <span className="ml-2 text-xs capitalize text-slate-500">{item.changeType}</span>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <ValueCard label="Before" value={formatValue(item.fieldPath, item.before)} kind="before" />
          <ValueCard label="After" value={formatValue(item.fieldPath, item.after)} kind="after" />
        </div>
        <SourceCitations item={item} />
      </article>)}
    </div>
    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
    <table className="w-full min-w-[620px] border-collapse text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-4">Term</th><th className="p-4">Before</th><th className="p-4">After</th><th className="p-4">Source</th></tr></thead>
      <tbody>{items.map((item) => <Fragment key={item.fieldPath}><tr data-selected={selectedField === item.fieldPath || undefined} className={`border-t border-slate-100 align-top ${selectedField === item.fieldPath ? 'bg-amber-50 ring-2 ring-inset ring-amber-400' : ''}`}>
        <td className="p-4"><button aria-pressed={selectedField === item.fieldPath} className="rounded font-semibold text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-700" onClick={() => { onSelect(item.fieldPath); onOpenPdf(item.fieldPath); }}>{termLabel(item.fieldPath)}</button><div className="mt-1 text-xs capitalize text-slate-500">{item.changeType}</div></td>
        <td className="p-4 text-rose-800"><span aria-label="Removed or previous value">− </span><s>{formatValue(item.fieldPath, item.before)}</s></td>
        <td className="p-4 font-medium text-emerald-800"><span aria-label="Added or new value">+ </span>{formatValue(item.fieldPath, item.after)}</td>
        <td className="p-4"><SourceCitations item={item} /></td>
      </tr></Fragment>)}</tbody>
    </table>
    </div>
    <div className="mt-5 flex justify-center">
      <button type="button" onClick={() => { const field = (selectedField && items.some((item) => item.fieldPath === selectedField) ? selectedField : items[0].fieldPath) as keyof import('@/lib/types').DealTerms; onSelect(field); onOpenPdf(field); }} className="flex w-full max-w-md flex-col items-center justify-center rounded-xl border border-slate-300 bg-slate-200 px-5 py-3.5 text-center text-sm font-semibold text-slate-900 shadow-sm hover:border-slate-400 hover:bg-slate-300 focus-visible:outline-2 focus-visible:outline-blue-700">
        <span>Open annotated PDF</span><span className="mt-0.5 text-xs font-normal text-slate-600">All changes and findings in one review</span>
      </button>
    </div>
  </>;
}

function ValueCard({ label, value, kind }: { label: string; value: string; kind: 'before' | 'after' }) {
  return <div className={`min-w-0 rounded-lg p-3 ${kind === 'before' ? 'bg-rose-50 text-rose-900' : 'bg-emerald-50 text-emerald-900'}`}>
    <span className="block text-[11px] font-semibold uppercase tracking-wide">{label}</span>
    <span className="mt-1 block break-words text-sm">{kind === 'before' ? '− ' : '+ '}{kind === 'before' ? <s>{value}</s> : value}</span>
  </div>;
}

function SourceCitations({ item }: { item: TermDiff }) {
  return <div className="mt-3 flex flex-wrap gap-2">{item.citations.map((citation, index) => <details key={`${citation.clause}-${index}`} className="min-w-0 max-w-full">
    <summary className={`cursor-pointer rounded-full px-2 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-emerald-700 ${citation.source ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-950'}`}>{citation.source ? `${documentLabel(citation.source.documentId)} · p. ${citation.source.page}` : citation.clause === 'PDF location unavailable' ? citation.clause : `Fixture clause ${citation.clause}`}</summary>
    <blockquote className="mt-2 break-words border-l-2 border-emerald-500 bg-emerald-50 p-3 text-xs leading-5 text-slate-700">“<HighlightedQuote quote={citation.quote} />”</blockquote>
  </details>)}</div>;
}

function documentLabel(documentId: string): string {
  if (documentId === 'contract') return 'Contract';
  const amendment = /^amendment-(\d+)$/.exec(documentId);
  return amendment ? `Amendment ${amendment[1]}` : documentId;
}

function HighlightedQuote({ quote }: { quote: string }) {
  const expressions = /\$[\d,]+(?:\.\d{2})?|\b\d{1,2}(?:\/\d{1,2}\/\d{2,4}|\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4})\b/gi;
  const matches = [...quote.matchAll(expressions)];
  if (!matches.length) return <mark className="rounded bg-yellow-200 px-0.5 text-slate-900">{quote}</mark>;
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const [index, match] of matches.entries()) {
    const start = match.index ?? 0;
    if (start > offset) parts.push(quote.slice(offset, start));
    parts.push(<mark key={`${start}-${index}`} className="rounded bg-yellow-200 px-0.5 text-slate-900">{match[0]}</mark>);
    offset = start + match[0].length;
  }
  if (offset < quote.length) parts.push(quote.slice(offset));
  return parts;
}
