'use client';

import type { TermDiff } from '@/lib/types';
import type { ReactNode } from 'react';
import { formatValue, termLabel } from './format';

export function ChangesTable({
  items, selectedField, onSelect, onViewSource, hasFormEvidence, onViewForm,
}: { items: TermDiff[]; selectedField: string | null; onSelect: (field: string) => void; onViewSource: (field: string) => void; hasFormEvidence?: (field: string) => boolean; onViewForm?: (field: string) => void }) {
  if (items.length === 0) return <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">No substantive term changes found in this comparison.</div>;
  return <>
    <div className="space-y-3 md:hidden">
      {items.map((item) => <article key={item.fieldPath} className={`rounded-xl border bg-white p-4 ${selectedField === item.fieldPath ? 'border-amber-400 ring-2 ring-amber-100' : 'border-slate-200'}`}>
        <button type="button" aria-pressed={selectedField === item.fieldPath} onClick={() => onSelect(item.fieldPath)} className="rounded font-semibold text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-700">{termLabel(item.fieldPath)}</button>
        <span className="ml-2 text-xs capitalize text-slate-500">{item.changeType}</span>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <ValueCard label="Before" value={formatValue(item.fieldPath, item.before)} kind="before" />
          <ValueCard label="After" value={formatValue(item.fieldPath, item.after)} kind="after" />
        </div>
        <SourceCitations item={item} />
        {selectedField === item.fieldPath && <button type="button" onClick={() => onViewSource(item.fieldPath)} className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-900 focus-visible:outline-2 focus-visible:outline-blue-700">View source clause</button>}
        {hasFormEvidence?.(item.fieldPath) && <button type="button" onClick={() => onViewForm?.(item.fieldPath)} className="ml-2 mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-700">View on form</button>}
      </article>)}
    </div>
    <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
    <table className="w-full min-w-[620px] border-collapse text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-4">Term</th><th className="p-4">Before</th><th className="p-4">After</th><th className="p-4">Source</th></tr></thead>
      <tbody>{items.map((item) => <tr key={item.fieldPath} data-selected={selectedField === item.fieldPath || undefined} className={`border-t border-slate-100 align-top ${selectedField === item.fieldPath ? 'bg-amber-50 ring-2 ring-inset ring-amber-400' : ''}`}>
        <td className="p-4"><button aria-pressed={selectedField === item.fieldPath} className="rounded font-semibold text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-700" onClick={() => onSelect(item.fieldPath)}>{termLabel(item.fieldPath)}</button><div className="mt-1 text-xs capitalize text-slate-500">{item.changeType}</div>{selectedField === item.fieldPath && <button type="button" onClick={() => onViewSource(item.fieldPath)} className="mt-2 block text-xs font-semibold text-blue-800 underline underline-offset-2">View source clause</button>}{hasFormEvidence?.(item.fieldPath) && <button type="button" onClick={() => onViewForm?.(item.fieldPath)} className="mt-2 block text-xs font-semibold text-emerald-800 underline underline-offset-2">View on form</button>}</td>
        <td className="p-4 text-rose-800"><span aria-label="Removed or previous value">− </span><s>{formatValue(item.fieldPath, item.before)}</s></td>
        <td className="p-4 font-medium text-emerald-800"><span aria-label="Added or new value">+ </span>{formatValue(item.fieldPath, item.after)}</td>
        <td className="p-4"><SourceCitations item={item} /></td>
      </tr>)}</tbody>
    </table>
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
    <summary className={`cursor-pointer rounded-full px-2 py-1 text-xs font-medium focus-visible:outline-2 focus-visible:outline-emerald-700 ${citation.verified ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-950'}`}>{citation.verified ? `Clause ${citation.clause} · Source text` : `Citation unverified · Clause ${citation.clause}`}</summary>
    <blockquote className="mt-2 break-words border-l-2 border-emerald-500 bg-emerald-50 p-3 text-xs leading-5 text-slate-700">“<HighlightedQuote quote={citation.quote} />”</blockquote>
  </details>)}</div>;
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
