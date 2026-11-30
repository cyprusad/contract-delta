'use client';

import type { AnalysisResult } from '@/lib/types';
import { formatDate } from './format';

export function TimelineStepper({ result, versionIndex, onSelect }: {
  result: AnalysisResult; versionIndex: number; onSelect: (index: number) => void;
}) {
  return <nav aria-label="Document versions" className="space-y-2">
    {result.versions.map((version, index) => {
      const changeCount = result.diffs.find((diff) => diff.toIndex === index)?.items.length ?? 0;
      const timeline = result.timeline[index]?.events.find((event) => event.key === 'closingDate');
      return <button key={version.label} onClick={() => onSelect(index)} aria-current={versionIndex === index ? 'step' : undefined}
        className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left focus-visible:outline-2 focus-visible:outline-emerald-700 ${versionIndex === index ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}>
        <span className={`mt-1 h-3 w-3 shrink-0 rounded-full border-2 ${versionIndex === index ? 'border-emerald-700 bg-emerald-700' : 'border-slate-400 bg-white'}`} />
        <span><span className="block text-sm font-semibold text-slate-900">{version.label}</span><span className="mt-1 block text-xs text-slate-600">{timeline?.iso ? `Closing ${formatDate(timeline.iso)}` : 'Closing date unavailable'} · {changeCount} change{changeCount === 1 ? '' : 's'}</span></span>
      </button>;
    })}
  </nav>;
}
