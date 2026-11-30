import type { AnalysisResult } from '@/lib/types';
import { formatDate } from './format';

const keys = ['effectiveDate', 'optionPeriod', 'financingApprovalDeadline', 'closingDate'];

export function ClosingTimeline({ result, versionIndex }: { result: AnalysisResult; versionIndex: number }) {
  const before = result.timeline[0]?.events ?? [];
  const after = result.timeline[versionIndex]?.events ?? [];
  const dates = [...before, ...after].flatMap((event) => event.iso ? [Date.parse(`${event.iso}T00:00:00Z`)] : []);
  const min = dates.length ? Math.min(...dates) : 0;
  const max = dates.length ? Math.max(...dates) : 1;
  const span = Math.max(max - min, 1);
  const position = (iso: string | null) => iso ? 5 + ((Date.parse(`${iso}T00:00:00Z`) - min) / span) * 90 : 0;
  const eventByKey = (events: typeof before, key: string) => events.find((event) => event.key === key);
  const changeLabels = keys.flatMap((key) => {
    const oldEvent = eventByKey(before, key); const newEvent = eventByKey(after, key);
    if (!oldEvent?.iso || !newEvent?.iso || oldEvent.iso === newEvent.iso) return [];
    const shift = Math.round((Date.parse(`${newEvent.iso}T00:00:00Z`) - Date.parse(`${oldEvent.iso}T00:00:00Z`)) / 86_400_000);
    return [{ key, label: oldEvent.label, shift }];
  });

  const renderTrack = (label: 'Before' | 'After', events: typeof before) => <div key={label} className="rounded-xl bg-slate-50 px-3 py-3 sm:px-4">
    <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-slate-600">{label}</span><span className="text-[11px] text-slate-500">Earlier <span aria-hidden="true">←</span> later</span></div>
    <div className="relative h-8" aria-label={`${label} dates plotted in chronological order`}>
      <div className="absolute inset-x-2 top-3.5 h-px bg-slate-300" />
      {keys.map((key) => {
        const event = eventByKey(events, key);
        if (!event?.iso) return null;
        return <span key={key} className={`absolute top-[9px] z-10 block h-3 w-3 -translate-x-1/2 rounded-full border-2 ${label === 'After' ? 'border-emerald-700 bg-emerald-700' : 'border-slate-600 bg-white'}`} style={{ left: `${position(event.iso)}%` }} title={`${event.label}: ${formatDate(event.iso)}`} />;
      })}
    </div>
    <ul className="grid grid-cols-2 gap-x-2 gap-y-2 border-t border-slate-200 pt-3 sm:grid-cols-4">
      {keys.map((key) => {
        const event = eventByKey(events, key);
        if (!event) return null;
        return <li key={key} title={event.reason ?? undefined} className="min-w-0 rounded-lg bg-white px-2.5 py-2 ring-1 ring-slate-200">
          <div className="flex items-start gap-2"><span aria-hidden="true" className={`mt-0.5 h-3 w-3 shrink-0 rounded-full border-2 ${event.iso ? label === 'After' ? 'border-emerald-700 bg-emerald-700' : 'border-slate-600 bg-white' : 'border-amber-600 bg-white'}`} />
            <span className="min-w-0"><span className="block text-xs font-semibold leading-4 text-slate-800">{event.label}</span><span className="mt-0.5 block text-xs leading-4 text-slate-600">{event.iso ? formatDate(event.iso) : 'Date unavailable'}</span>{!event.iso && event.reason && <span className="mt-1 block text-[11px] leading-4 text-slate-500">{event.reason}</span>}</span>
          </div>
        </li>;
      })}
    </ul>
  </div>;

  return <section aria-label="Closing timeline" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-slate-900">Closing timeline</h2><p className="text-xs text-slate-500">Before and after dates from the analyzed terms</p></div><div className="flex gap-3 text-xs text-slate-600"><span>○ Before</span><span>● After</span></div></div>
    <div className="space-y-3">{renderTrack('Before', before)}{renderTrack('After', after)}</div>
    {changeLabels.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Date changes">{changeLabels.map(({ key, label, shift }) => <span key={key} className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-950"><span aria-hidden="true" className="text-sm">{shift > 0 ? '→' : '←'}</span>{label}: {shift > 0 ? '+' : ''}{shift} days</span>)}</div>}
  </section>;
}
