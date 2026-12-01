'use client';

import type { Finding, TermDiff } from '@/lib/types';
import { formatDate, formatValue, termLabel } from './format';

const severityClass = {
  critical: 'bg-rose-100 text-rose-900', review: 'bg-amber-100 text-amber-950', info: 'bg-sky-100 text-sky-900',
};

export function FindingCards({ findings, diffs, milestones, selectedField, onSelect, hasFormEvidence, onViewForm }: {
  findings: Finding[]; diffs: TermDiff[]; milestones: { key: string; iso: string | null }[]; selectedField: string | null; onSelect: (field: string) => void; hasFormEvidence?: (field: string) => boolean; onViewForm?: (field: string) => void;
}) {
  const ordered = [...findings].sort((left, right) => ['critical', 'review', 'info'].indexOf(left.severity) - ['critical', 'review', 'info'].indexOf(right.severity));
  if (!ordered.length) return <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">No findings for this version.</div>;
  return <div className="space-y-3">{ordered.map((finding) => <article key={finding.id} className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${finding.relatedFields.some((field) => field === selectedField) ? 'border-amber-400 ring-2 ring-amber-100' : 'border-slate-200'}`}>
    <button type="button" onClick={() => { if (finding.relatedFields[0]) onSelect(finding.relatedFields[0]); }} disabled={!finding.relatedFields.length} aria-label={`View source for ${finding.title}`} className="block w-full p-4 text-left focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-default">
      <div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold uppercase ${severityClass[finding.severity]}`}>{finding.severity}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{finding.source === 'rule' ? 'Rule check' : 'AI-suggested'}</span><span className="ml-auto text-xs font-semibold text-slate-500">{finding.id}</span></div>
      <h3 className="mt-3 font-semibold text-slate-900">{finding.title}</h3><p className="mt-2 text-sm leading-6 text-slate-700">{finding.id === 'R09' ? closingDateSummary(diffs) : finding.id === 'R02' ? optionPeriodSummary(diffs, milestones, finding.plainLanguage) : finding.plainLanguage}</p>
      {finding.suggestedAction && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950"><span className="font-semibold">Suggested review: </span>{finding.suggestedAction}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">{finding.affectedParties.map((party) => <span className="rounded-full border border-slate-200 px-2 py-1 text-xs capitalize text-slate-600" key={party}>{party.replace('_', ' ')}</span>)}</div>
      {finding.relatedFields.length > 0 && <p className="mt-3 text-xs font-semibold text-blue-800">Select to view the related change and source clause</p>}
    </button>
    {finding.relatedFields.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{finding.relatedFields.map((field) => {
      const diff = diffs.find((item) => item.fieldPath === field);
      return <button type="button" key={field} onClick={() => onSelect(field)} className="rounded-lg bg-slate-50 px-2 py-1 text-xs text-slate-700 underline decoration-slate-300 underline-offset-2 focus-visible:outline-2 focus-visible:outline-emerald-700">{termLabel(field)}{diff ? `: ${formatValue(field, diff.before)} → ${formatValue(field, diff.after)}` : ''}</button>;
    })}</div>}
    {finding.relatedFields.some((field) => hasFormEvidence?.(field)) && <div className="px-4 pb-3"><button type="button" onClick={() => onViewForm?.(finding.relatedFields.find((field) => hasFormEvidence?.(field))!)} className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 focus-visible:outline-2 focus-visible:outline-emerald-700">View on form</button></div>}
    {finding.citations.length > 0 && <details className="m-4 mt-3 border-t border-slate-100 pt-3"><summary className="cursor-pointer text-xs font-semibold text-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700">Citations ({finding.citations.length})</summary><ul className="mt-2 space-y-2">{finding.citations.map((citation, index) => <li key={`${citation.clause}-${index}`} className="break-words text-xs leading-5 text-slate-700"><span className="font-semibold">Clause {citation.clause}{citation.verified ? '' : ' · unverified'}:</span> “{citation.quote}”</li>)}</ul></details>}
  </article>)}</div>;
}

function optionPeriodSummary(diffs: TermDiff[], milestones: { key: string; iso: string | null }[], fallback: string): string {
  const diff = diffs.find((item) => item.fieldPath === 'optionPeriod');
  const optionEnd = milestones.find((event) => event.key === 'optionPeriod')?.iso;
  const closingDate = milestones.find((event) => event.key === 'closingDate')?.iso;
  if (!diff || !optionEnd || !closingDate) return fallback;
  return `The option period changed from ${formatValue('optionPeriod', diff.before)} to ${formatValue('optionPeriod', diff.after)}. It ends ${formatDate(optionEnd)}, after closing on ${formatDate(closingDate)}. This deadline conflict needs review.`;
}

function closingDateSummary(diffs: TermDiff[]): string {
  const diff = diffs.find((item) => item.fieldPath === 'closingDate');
  if (!diff) return 'The closing date changed. Review the before and after values.';
  const before = formatValue('closingDate', diff.before);
  const after = formatValue('closingDate', diff.after);
  const beforeIso = dateIso(diff.before);
  const afterIso = dateIso(diff.after);
  const beforeMs = Date.parse(beforeIso.slice(0, 10));
  const afterMs = Date.parse(afterIso.slice(0, 10));
  const days = Math.abs(Math.round((afterMs - beforeMs) / 86_400_000));
  const movement = afterMs > beforeMs ? 'later' : 'earlier';
  const daysText = Number.isFinite(days) && days > 0 ? ` ${days} days ${movement},` : '';
  return `The closing date moved${daysText} from ${before} to ${after}. This may affect buyer and seller scheduling.`;
}

function dateIso(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'iso' in value && typeof value.iso === 'string') return value.iso;
  return '';
}
