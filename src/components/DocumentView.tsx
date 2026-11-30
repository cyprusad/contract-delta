import { diffWords } from 'diff';
import type { ReactNode } from 'react';
import type { AnalysisResult, Citation, DealTerms, TermDiff } from '@/lib/types';
import { formatValue, termLabel } from './format';

type Clause = { id: string; heading: string; text: string };
function parseClauses(text: string): Clause[] {
  const clauses: Clause[] = [];
  let current: Clause | null = null;
  for (const line of text.split(/\r?\n/)) {
    const marker = /^\s*(?:(\d+[A-Za-z]?)|([A-Z]))\.\s+(.+?)\s*$/.exec(line);
    if (marker) {
      if (current) clauses.push(current);
      current = { id: marker[1] ?? marker[2] ?? 'document', heading: marker[3], text: '' };
    } else if (current && line.trim()) current.text += `${current.text ? '\n' : ''}${line.trim()}`;
  }
  if (current) clauses.push(current);
  return clauses;
}

export function DocumentView({ contract, amendments, result, versionIndex, fromIndex, selectedField, onSelectField }: {
  contract: string; amendments: string[]; result: AnalysisResult; versionIndex: number; fromIndex: number; selectedField: string | null; onSelectField: (field: string) => void;
}) {
  const visibleDiffs = result.diffs.find((diff) => diff.toIndex === versionIndex && diff.fromIndex === fromIndex)?.items ?? [];
  const selectedDiff = selectedField ? visibleDiffs.find((item) => item.fieldPath === selectedField) : undefined;
  const focusedDiffs = selectedDiff ? [selectedDiff] : visibleDiffs;
  const beforeTerms = result.versions[fromIndex]?.terms;
  const afterTerms = result.versions[versionIndex]?.terms;
  const originalCitations = focusedDiffs.flatMap((diff) => beforeTerms?.[diff.fieldPath].citations ?? []);
  const changedCitations = focusedDiffs.flatMap((diff) => diff.citations);
  const clauses = parseClauses(contract);
  const original = result.versions[0]?.terms;
  const sourceDocs = [
    { title: 'Original contract', key: 'contract', clauses, citations: [...originalCitations, ...changedCitations].filter((citation) => isCitationIn(citation, clauses)) },
    ...amendments.slice(0, versionIndex).map((text, index) => {
      const amendmentClauses = parseClauses(text);
      const citations = [...originalCitations, ...changedCitations].filter((citation) => isCitationIn(citation, amendmentClauses));
      return { title: `Amendment ${index + 1}`, key: `amendment-${index + 1}`, clauses: amendmentClauses, citations };
    }),
  ];
  const oldCitation = selectedDiff ? beforeTerms?.[selectedDiff.fieldPath].citations.find((citation) => citation.quote) : undefined;
  const newCitation = selectedDiff ? afterTerms?.[selectedDiff.fieldPath].citations.find((citation) => citation.quote) : undefined;
  const citationDiff = oldCitation && newCitation && oldCitation.quote !== newCitation.quote
    ? diffWords(oldCitation.quote, newCitation.quote)
    : [];

  return <div className="space-y-3">
    {selectedDiff && <section aria-label="Selected change" className="rounded-xl border border-blue-200 bg-blue-50 p-4">
      <h3 className="text-sm font-semibold text-blue-950">{termLabel(selectedDiff.fieldPath)} · selected change</h3>
      <p className="mt-2 break-words text-sm text-slate-800"><span className="font-semibold text-rose-900">Before:</span> {formatValue(selectedDiff.fieldPath, selectedDiff.before)} <span className="px-1 text-slate-500" aria-hidden="true">→</span> <span className="font-semibold text-emerald-900">After:</span> {formatValue(selectedDiff.fieldPath, selectedDiff.after)}</p>
    </section>}

    {selectedDiff && newCitation && <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">Source wording comparison</h3>
      {citationDiff.length > 0 ? <p className="mt-2 break-words text-sm leading-6 text-slate-700" aria-label="Word-level difference between cited source text">
        {citationDiff.map((part, index) => <span key={`${index}-${part.value}`} className={part.added ? 'rounded bg-emerald-100 px-0.5 text-emerald-950' : part.removed ? 'rounded bg-rose-100 px-0.5 text-rose-950 line-through' : ''}>{part.value}</span>)}
      </p> : <blockquote className="mt-2 break-words border-l-2 border-blue-500 bg-blue-50 p-3 text-sm leading-6 text-slate-700">“{newCitation.quote}”</blockquote>}
      <p className="mt-2 text-[11px] text-slate-500">Removed words are struck through; added words are highlighted. These are source excerpts, not a legal interpretation.</p>
    </section>}

    {sourceDocs.map((source) => <section key={source.key} className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-3 text-sm font-semibold text-slate-800">{source.title}</h3>
      {source.clauses.map((clause) => {
        const citationForClause = source.citations.find((citation) => normalizeClause(citation.clause) === normalizeClause(clause.id));
        const highlighted = Boolean(citationForClause);
        const originalClause = source.title === 'Original contract' && highlighted;
        const relatedFields = focusedDiffs.filter((diff) => {
          const candidates = [...(beforeTerms?.[diff.fieldPath].citations ?? []), ...(afterTerms?.[diff.fieldPath].citations ?? [])];
          return candidates.some((citation) => normalizeClause(citation.clause) === normalizeClause(clause.id)
            && normalizeText(`${clause.heading}\n${clause.text}`).includes(normalizeText(citation.quote)));
        });
        return <section key={clause.id} className={`mb-2 scroll-mt-5 rounded-lg p-3 ${highlighted ? 'bg-amber-50 ring-1 ring-amber-300' : 'bg-slate-50'} ${selectedField && highlighted ? 'outline outline-2 outline-amber-400' : ''}`}>
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Clause {clause.id} · {clause.heading}</h4>
          <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-slate-800">{highlightText(clause.text, citationForClause?.quote)}</p>
          {originalClause && versionIndex > 0 && <p className="mt-2 rounded-md border-l-2 border-blue-500 bg-white p-2 text-xs font-semibold text-blue-950">Amended in {result.versions[versionIndex]?.label}{selectedDiff ? ` · ${termLabel(selectedDiff.fieldPath)}` : ''}</p>}
          {citationForClause && <p className="mt-2 break-words rounded-md border-l-2 border-amber-400 bg-white p-2 text-xs leading-5 text-slate-700"><span className="font-semibold">Cited text: </span>“{highlightText(citationForClause.quote, citationForClause.quote)}”</p>}
          {relatedFields.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{relatedFields.map((diff) => <button type="button" key={diff.fieldPath} onClick={() => onSelectField(diff.fieldPath)} className="rounded-md border border-blue-200 bg-white px-2 py-1 text-xs font-semibold text-blue-900 focus-visible:outline-2 focus-visible:outline-blue-700">View change: {termLabel(diff.fieldPath)}</button>)}</div>}
        </section>;
      })}
      {source.clauses.length === 0 && <p className="text-sm text-slate-600">No numbered clauses could be identified in this document.</p>}
    </section>)}
    {!original && <p className="text-sm text-slate-600">Original contract terms are unavailable for this comparison.</p>}
  </div>;
}

function normalizeClause(value: string): string {
  return value.trim().replace(/^clause\s*/i, '').toLowerCase();
}

function isCitationIn(citation: Citation, clauses: Clause[]): boolean {
  return clauses.some((clause) => normalizeClause(clause.id) === normalizeClause(citation.clause)
    && normalizeText(`${clause.heading}\n${clause.text}`).includes(normalizeText(citation.quote)));
}

function normalizeText(value: string): string {
  return value.toLocaleLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

function highlightText(text: string, quote?: string): ReactNode {
  if (!quote) return text;
  const target = quote.trim();
  const index = text.toLocaleLowerCase().indexOf(target.toLocaleLowerCase());
  if (index < 0 || target.length === 0) return text;
  return <>{text.slice(0, index)}<mark className="rounded bg-yellow-200 px-0.5 text-slate-950">{text.slice(index, index + target.length)}</mark>{text.slice(index + target.length)}</>;
}
