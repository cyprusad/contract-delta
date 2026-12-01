import type { AnalysisResult } from '@/lib/types';
import { formatDate } from './format';

const keys = ['effectiveDate', 'optionPeriod', 'financingApprovalDeadline', 'closingDate'];
const plotStart = 148;
const plotEnd = 970;
const originalY = 43;
const currentY = 91;
const dayMs = 86_400_000;

type TimelineEvent = AnalysisResult['timeline'][number]['events'][number];

export function ClosingTimeline({ result, versionIndex, fromIndex }: { result: AnalysisResult; versionIndex: number; fromIndex: number }) {
  const original = result.timeline[fromIndex]?.events ?? [];
  const current = result.timeline[versionIndex]?.events ?? [];
  const eventByKey = (events: TimelineEvent[], key: string) => events.find((event) => event.key === key);
  const rows = keys.map((key) => ({
    key,
    original: eventByKey(original, key),
    current: eventByKey(current, key),
  })).filter((row) => row.original || row.current);
  const hasComparison = fromIndex !== versionIndex;
  const beforeY = hasComparison ? originalY : (originalY + currentY) / 2;
  const datedEvents = [...original, ...current].filter((event): event is TimelineEvent & { iso: string } => Boolean(event.iso));
  const timestamps = datedEvents.map((event) => Date.parse(`${event.iso}T00:00:00Z`));
  const minDate = timestamps.length ? Math.min(...timestamps) : null;
  const maxDate = timestamps.length ? Math.max(...timestamps) : null;
  const rawSpan = minDate !== null && maxDate !== null ? maxDate - minDate : 0;
  const paddedSpan = Math.max(rawSpan, dayMs) * 0.08;
  const axisMin = minDate === null ? null : minDate - paddedSpan;
  const axisMax = maxDate === null ? null : maxDate + paddedSpan;
  const axisSpan = axisMin !== null && axisMax !== null ? axisMax - axisMin : 1;
  const position = (iso: string | null | undefined) => {
    if (!iso || axisMin === null) return null;
    const ratio = (Date.parse(`${iso}T00:00:00Z`) - axisMin) / axisSpan;
    return plotStart + Math.max(0, Math.min(1, ratio)) * (plotEnd - plotStart);
  };
  const rangeText = minDate === null || maxDate === null
    ? 'No dates available to plot'
    : minDate === maxDate
      ? formatDate(new Date(minDate).toISOString().slice(0, 10))
      : `${formatDate(new Date(minDate).toISOString().slice(0, 10))} – ${formatDate(new Date(maxDate).toISOString().slice(0, 10))}`;
  const currentLabel = result.versions[versionIndex]?.label ?? 'Selected version';
  const beforeLabel = result.versions[fromIndex]?.label ?? 'Previous version';
  const changedRows = rows.filter(({ original: before, current: after }) => before?.iso !== after?.iso);

  return <section aria-label="Closing timeline" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="font-semibold text-slate-900">Closing timeline</h2>
        <p className="mt-1 text-xs text-slate-500">Shared date scale · {rangeText}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600" aria-label="Timeline marker key">
        <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-full bg-slate-600 ring-2 ring-white shadow-sm" />{hasComparison ? beforeLabel : currentLabel}</span>
        {hasComparison && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rotate-45 rounded-[2px] bg-blue-700 ring-2 ring-white shadow-sm" />{currentLabel}</span>}
        {changedRows.length > 0 && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="w-5 border-t-2 border-dashed border-blue-500" />Date moved</span>}
        {rows.some(({ original: before, current: after }) => before && !before.iso || after && !after.iso) && <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-full border-2 border-slate-500 bg-white" />Date unavailable</span>}
      </div>
    </div>

    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/70">
      <svg className="block h-auto min-w-[680px] w-full" viewBox="0 0 1000 132" role="img" aria-labelledby="closing-timeline-title closing-timeline-description">
        <title id="closing-timeline-title">{hasComparison ? 'Milestone dates before and after the selected change' : `Milestone dates in ${currentLabel}`}</title>
        <desc id="closing-timeline-description">{hasComparison ? `Both rows use the same chronological scale. Dashed blue arrows connect dates that moved from ${beforeLabel} to ${currentLabel}.` : `This timeline shows milestone dates from ${currentLabel}.`}</desc>
        <defs>
          <marker id="timeline-arrow" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 0 L 8 4 L 0 8 z" fill="#2563eb" />
          </marker>
        </defs>

        {[plotStart, plotStart + (plotEnd - plotStart) / 4, plotStart + (plotEnd - plotStart) / 2, plotStart + (plotEnd - plotStart) * 3 / 4, plotEnd].map((x, index) => (
          <line key={index} x1={x} x2={x} y1="22" y2="110" stroke="#e2e8f0" strokeWidth="1" />
        ))}
        <line x1={plotStart} x2={plotEnd} y1={beforeY} y2={beforeY} stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />
        {hasComparison && <line x1={plotStart} x2={plotEnd} y1={currentY} y2={currentY} stroke="#cbd5e1" strokeWidth="3" strokeLinecap="round" />}

        <text x="12" y={beforeY + 4} fill="#475569" fontSize="12" fontWeight="600">{hasComparison ? beforeLabel : currentLabel}</text>
        {hasComparison && <text x="12" y={currentY + 4} fill="#475569" fontSize="12" fontWeight="600">{currentLabel}</text>}

        {rows.map(({ key, original: before, current: after }) => {
          const beforeX = position(before?.iso);
          const afterX = position(after?.iso);
          if (beforeX === null || afterX === null || before?.iso === after?.iso) return null;
          return hasComparison ? <line key={`${key}-movement`} x1={beforeX} y1={beforeY + 5} x2={afterX} y2={currentY - 5} stroke="#2563eb" strokeWidth="2" strokeDasharray="4 4" markerEnd="url(#timeline-arrow)" /> : null;
        })}

        {rows.flatMap(({ key, original: before, current: after }) => {
          const beforeX = position(before?.iso);
          const afterX = position(after?.iso);
          return [
            before && beforeX !== null ? <circle key={`${key}-original`} cx={beforeX} cy={beforeY} r="7" fill="#475569" stroke="white" strokeWidth="2" /> : null,
            hasComparison && after && afterX !== null ? <rect key={`${key}-current`} x={afterX - 6} y={currentY - 6} width="12" height="12" rx="2" transform={`rotate(45 ${afterX} ${currentY})`} fill="#1d4ed8" stroke="white" strokeWidth="2" /> : null,
          ];
        })}

        {rows.flatMap(({ key, original: before, current: after }, index) => {
          const x = plotStart + (index % 4) * 10;
          return [
            before && !before.iso ? <circle key={`${key}-original-unresolved`} cx={x} cy={beforeY} r="6" fill="white" stroke="#475569" strokeWidth="2"><title>{`${before.label}: date unavailable. ${before.reason ?? 'No resolvable date was provided.'}`}</title></circle> : null,
            hasComparison && after && !after.iso ? <rect key={`${key}-current-unresolved`} x={x - 5} y={currentY - 5} width="10" height="10" fill="white" stroke="#1d4ed8" strokeWidth="2" transform={`rotate(45 ${x} ${currentY})`}><title>{`${after.label}: date unavailable. ${after.reason ?? 'No resolvable date was provided.'}`}</title></rect> : null,
          ];
        })}
      </svg>
    </div>

    <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-slate-500" aria-hidden="true">
      <span>{rangeText.split(' – ')[0]}</span><span>Earlier <span className="px-1">→</span> Later</span><span>{rangeText.split(' – ').at(-1)}</span>
    </div>

    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
      <div className={`grid ${hasComparison ? 'grid-cols-[minmax(7.5rem,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(7.5rem,0.8fr)_minmax(0,1fr)]'} bg-slate-100 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600 sm:px-4`}>
        <span>Milestone</span>{hasComparison ? <><span className="truncate">{beforeLabel}</span><span className="truncate">{currentLabel}</span></> : <span>Date</span>}
      </div>
      <ul className="divide-y divide-slate-200">
        {rows.map(({ key, original: before, current: after }) => {
          const moved = before?.iso !== after?.iso;
          const shift = before?.iso && after?.iso
            ? Math.round((Date.parse(`${after.iso}T00:00:00Z`) - Date.parse(`${before.iso}T00:00:00Z`)) / dayMs)
            : null;
          const movement = shift !== null
            ? `${shift > 0 ? '+' : shift < 0 ? '−' : ''}${Math.abs(shift)} days`
            : !before?.iso && after?.iso ? 'Date added' : before?.iso && !after?.iso ? 'Date unresolved' : null;
          const label = after?.label ?? before?.label ?? key;
          return <li key={key} className={`grid ${hasComparison ? 'grid-cols-[minmax(7.5rem,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]' : 'grid-cols-[minmax(7.5rem,0.8fr)_minmax(0,1fr)]'} gap-2 px-3 py-3 text-xs sm:px-4 ${moved ? 'bg-blue-50/70' : 'bg-white'}`}>
            <span className="font-semibold leading-5 text-slate-800">{label}</span>
            {hasComparison ? <DateCell event={before} /> : <DateCell event={after ?? before} />}
            {hasComparison && <span className="min-w-0">
              <DateCell event={after} />
              {moved && movement && <span className="mt-1 inline-flex rounded-md border border-blue-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-blue-800">{movement}</span>}
            </span>}
          </li>;
        })}
      </ul>
    </div>
    {rows.length === 0 && <p className="mt-3 text-sm text-slate-600">No timeline milestones were identified in these documents.</p>}
  </section>;
}

function DateCell({ event }: { event?: TimelineEvent }) {
  if (!event) return <span className="text-slate-400">Not found</span>;
  if (!event.iso) return <span className="block text-slate-500" title={event.reason ?? undefined}>Date unavailable{event.reason ? ` · ${event.reason}` : ''}</span>;
  return <span className="block leading-5 text-slate-700">{formatDate(event.iso)}</span>;
}
