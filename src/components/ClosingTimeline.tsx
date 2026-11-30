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
  return <section aria-label="Closing timeline" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold text-slate-900">Closing timeline</h2><p className="text-xs text-slate-500">Before and after dates from the analyzed terms</p></div><div className="flex gap-3 text-xs text-slate-600"><span>○ Before</span><span>● After</span></div></div>
    <div className="space-y-4">{(['Before', 'After'] as const).map((label) => {
      const events = label === 'Before' ? before : after;
      return <div key={label}><div className="mb-1 text-xs font-semibold text-slate-500">{label}</div><div className="relative h-14 border-b border-slate-200">{keys.map((key) => {
        const event = eventByKey(events, key);
        if (!event) return null;
        const left = event.iso ? `${position(event.iso)}%` : '2%';
        return <div key={key} className="absolute top-0 -translate-x-1/2" style={{ left }} title={event.iso ? formatDate(event.iso) : event.reason ?? 'Date unavailable'}><span className={`mx-auto block h-3 w-3 rounded-full border-2 ${event.iso ? label === 'After' ? 'border-emerald-700 bg-emerald-700' : 'border-slate-500 bg-white' : 'border-slate-400 bg-transparent'}`} /><span className="mt-1 block max-w-24 text-center text-[10px] leading-3 text-slate-600">{event.label}</span>{event.iso && <span className="block max-w-28 text-center text-[10px] font-medium text-slate-800">{formatDate(event.iso)}</span>}{!event.iso && <span className="sr-only">{event.reason}</span>}</div>;
      })}</div></div>;
    })}</div>
    {versionIndex > 0 && <div className="mt-3 flex flex-wrap gap-2">{keys.map((key) => {
      const oldEvent = eventByKey(before, key); const newEvent = eventByKey(after, key);
      if (!oldEvent?.iso || !newEvent?.iso || oldEvent.iso === newEvent.iso) return null;
      const shift = Math.round((Date.parse(`${newEvent.iso}T00:00:00Z`) - Date.parse(`${oldEvent.iso}T00:00:00Z`)) / 86_400_000);
      return <span key={key} className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900">{oldEvent.label}: {shift > 0 ? '+' : ''}{shift} days</span>;
    })}</div>}
  </section>;
}
