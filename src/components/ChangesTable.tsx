'use client';

import type { TermDiff } from '@/lib/types';
import { formatValue, termLabel } from './format';

export function ChangesTable({
  items, selectedField, onSelect,
}: { items: TermDiff[]; selectedField: string | null; onSelect: (field: string) => void }) {
  if (items.length === 0) return <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950">No substantive term changes found in this comparison.</div>;
  return <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
    <table className="w-full min-w-[620px] border-collapse text-left text-sm">
      <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="p-4">Term</th><th className="p-4">Before</th><th className="p-4">After</th><th className="p-4">Source</th></tr></thead>
      <tbody>{items.map((item) => <tr key={item.fieldPath} className={`border-t border-slate-100 align-top ${selectedField === item.fieldPath ? 'bg-amber-50' : ''}`}>
        <td className="p-4"><button className="rounded font-semibold text-slate-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-emerald-700" onClick={() => onSelect(item.fieldPath)}>{termLabel(item.fieldPath)}</button><div className="mt-1 text-xs capitalize text-slate-500">{item.changeType}</div></td>
        <td className="p-4 text-rose-800"><span aria-label="Removed or previous value">− </span><s>{formatValue(item.fieldPath, item.before)}</s></td>
        <td className="p-4 font-medium text-emerald-800"><span aria-label="Added or new value">+ </span>{formatValue(item.fieldPath, item.after)}</td>
        <td className="p-4"><div className="flex flex-wrap gap-1">{item.citations.map((citation, index) => <span key={`${citation.clause}-${index}`} className={`rounded-full px-2 py-1 text-xs ${citation.verified ? 'bg-slate-100 text-slate-700' : 'bg-amber-100 text-amber-950'}`}>{citation.verified ? `Clause ${citation.clause}` : 'Citation unverified'}</span>)}</div>
          {item.citations[0] && <details className="mt-2"><summary className="cursor-pointer text-xs font-medium text-emerald-800">Source text</summary><blockquote className="mt-2 border-l-2 border-emerald-500 bg-emerald-50 p-3 text-xs leading-5 text-slate-700">“{item.citations[0].quote}”</blockquote></details>}
        </td>
      </tr>)}</tbody>
    </table>
  </div>;
}
