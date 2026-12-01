'use client';

import { useState } from 'react';
export type FormEvidence = {
  scenarioId: string;
  documents: { id: string; label: string; pages: string[]; pageNumbers?: number[]; pdfUrl?: string }[];
  evidence: { fieldPath: string; docId: string; page: number; box: { left: number; top: number; width: number; height: number }; label: string }[];
};

export function FormEvidencePanel({ data, fieldPath, onClose }: { data: FormEvidence; fieldPath: string; onClose: () => void }) {
  const [pageIndex, setPageIndex] = useState<number | null>(null);
  const anchor = data.evidence.find((item) => item.fieldPath === fieldPath);
  if (!anchor) return null;
  const pages = data.documents.flatMap((document) => document.pages.map((src, index) => ({
    document, src, page: document.pageNumbers?.[index] ?? index + 1,
  })));
  const anchorIndex = Math.max(0, pages.findIndex((item) => item.document.id === anchor.docId && item.page === anchor.page));
  const activeIndex = pageIndex ?? anchorIndex;
  const active = pages[activeIndex];
  if (!active) return null;
  const highlight = data.evidence.find((item) => item.fieldPath === fieldPath && item.docId === active.document.id && item.page === active.page);
  const previous = () => setPageIndex(Math.max(0, activeIndex - 1));
  const next = () => setPageIndex(Math.min(pages.length - 1, activeIndex + 1));
  return <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="form-evidence-title" className="flex h-full w-full max-w-[680px] flex-col bg-slate-50 shadow-2xl">
      <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white p-4 sm:p-5">
        <div><h2 id="form-evidence-title" className="text-lg font-semibold text-slate-900">{active.document.label}</h2><p className="mt-1 text-xs text-slate-600">Page {active.page} of {active.document.pages.length}</p></div>
        <div className="flex items-center gap-2">{active.document.pdfUrl && <a href={`${active.document.pdfUrl}#page=${active.page}`} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-700">Open PDF</a>}<button type="button" onClick={onClose} aria-label="Close form evidence" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-700">Close</button></div>
      </header>
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-3">
        <button type="button" disabled={activeIndex === 0} onClick={previous} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40">Previous page</button>
        <span className="text-xs text-slate-600">{highlight?.label ?? 'Form page'}</span>
        <button type="button" disabled={activeIndex >= pages.length - 1} onClick={next} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold disabled:opacity-40">Next page</button>
      </div>
      <div className="flex-1 overflow-auto p-3 sm:p-5">
        <figure className="relative mx-auto w-full max-w-[560px] border border-slate-300 bg-white shadow-sm">
          <img src={`/evidence/${data.scenarioId}/${active.src}`} alt={`${active.document.label}, page ${active.page}`} className="block h-auto w-full" />
          {highlight && <div aria-label={`Hand-mapped highlight: ${highlight.label}`} className="pointer-events-none absolute border-[3px] border-blue-600 bg-yellow-300/35 shadow-[0_0_0_9999px_rgba(15,23,42,0.08)]" style={{ left: `${highlight.box.left}%`, top: `${highlight.box.top}%`, width: `${highlight.box.width}%`, height: `${highlight.box.height}%` }} />}
        </figure>
        <p className="mx-auto mt-4 max-w-[560px] rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-5 text-amber-950">Synthetic form. The image highlight is hand-mapped; use Open PDF to inspect the filled source document.</p>
      </div>
    </section>
  </div>;
}
