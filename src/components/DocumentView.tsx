import type { AnalysisResult } from '@/lib/types';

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

export function DocumentView({ contract, amendments, result, versionIndex, selectedField }: {
  contract: string; amendments: string[]; result: AnalysisResult; versionIndex: number; selectedField: string | null;
}) {
  const visibleDiffs = result.diffs.find((diff) => diff.toIndex === versionIndex)?.items ?? [];
  const changedCitations = (selectedField ? visibleDiffs.filter((item) => item.fieldPath === selectedField) : visibleDiffs)
    .flatMap((item) => item.citations);
  const focus = changedCitations.length ? changedCitations : result.diffs.flatMap((diff) => diff.items.flatMap((item) => item.citations));
  const touched = new Set(focus.map((citation) => citation.clause.replace(/^clause\s*/i, '').toLowerCase()));
  const clauses = parseClauses(contract);
  const amendment = versionIndex > 0 ? amendments[versionIndex - 1] : null;
  const amendmentText = amendment ? parseClauses(amendment) : [];
  return <div className="space-y-3">
    <div className="rounded-xl border border-slate-200 bg-white p-4"><h3 className="mb-3 text-sm font-semibold text-slate-800">Original contract</h3>
      {clauses.map((clause) => {
        const highlighted = touched.has(clause.id.toLowerCase());
        return <section key={clause.id} className={`mb-2 rounded-lg p-3 ${highlighted ? 'bg-amber-50 ring-1 ring-amber-200' : 'bg-slate-50'} ${selectedField && highlighted ? 'outline outline-2 outline-amber-400' : ''}`}><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Clause {clause.id} · {clause.heading}</h4><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800">{clause.text}</p>{highlighted && versionIndex > 0 && <p className="mt-2 rounded-md border-l-2 border-emerald-500 bg-white p-2 text-xs font-medium text-emerald-900">Amended by Amendment {versionIndex}</p>}</section>;
      })}
    </div>
    {amendment && <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><h3 className="mb-3 text-sm font-semibold text-emerald-950">Amendment {versionIndex}</h3>{amendmentText.map((clause) => <section key={clause.id} className="mb-2 rounded-lg bg-white/80 p-3"><h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">Clause {clause.id} · {clause.heading}</h4><p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800">{clause.text}</p></section>)}</div>}
  </div>;
}
