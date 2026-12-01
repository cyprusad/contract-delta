'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AnalysisResult, DealTerms } from '@/lib/types';
import { ChangesTable } from '@/components/ChangesTable';
import { ClosingTimeline } from '@/components/ClosingTimeline';
import { DocumentView } from '@/components/DocumentView';
import { FindingCards } from '@/components/FindingCards';
import { FormEvidencePanel, type FormEvidence } from '@/components/FormEvidencePanel';
import { PdfCoveragePanel } from '@/components/PdfCoveragePanel';
import { TimelineStepper } from '@/components/TimelineStepper';

type Scenario = { id: string; title: string; description: string };
type Documents = { contract: string; amendments: string[]; pdfs?: { id: string; label: string; url: string }[] };
type PdfSummary = { documents: Array<{ id: string; formId: string; formVersion: string | null; pageCount: number; pages: Array<{ n: number; width: number; height: number; status: 'parsed' | 'needs_ocr'; imageUrl: string }>; fieldCount: number; mappedFieldCount: number; pagesWithText: number; pagesNeedingReview: number[]; supportedTerms: string[]; notSpecifiedTerms: string[]; mappedTerms: string[]; formTerms: Partial<DealTerms>; textTerms: Partial<DealTerms>; disagreements: string[]; populatedFieldCount: number; unmappedPopulatedCount: number; unmappedPopulatedFields: Array<{ name: string; value: string | boolean; page: number }>; notAnalyzedFields: Array<{ name: string; page: number; populated: boolean; value: string | boolean | null }>; warnings: string[] }> };
type AnalysisProgress = { stage: 'extracting' | 'amending' | 'explaining'; completed: number; total: number; message: string };

export default function Home() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenarioId, setScenarioId] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [documents, setDocuments] = useState<Documents | null>(null);
  const [pdfSummary, setPdfSummary] = useState<PdfSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'cached' | 'live'>('cached');
  const [passcode, setPasscode] = useState('');
  const [versionIndex, setVersionIndex] = useState(1);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [tab, setTab] = useState<'changes' | 'documents'>('changes');
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  const [formEvidence, setFormEvidence] = useState<FormEvidence | null>(null);
  const [formEvidenceField, setFormEvidenceField] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/scenarios').then(async (response) => {
      if (!response.ok) throw new Error('Could not load scenarios.');
      return response.json() as Promise<{ scenarios: Scenario[] }>;
    }).then((data) => {
      if (!active) return;
      setScenarios(data.scenarios);
      setScenarioId((current) => current || data.scenarios.find((item) => item.id === 's3-option-past-closing')?.id || data.scenarios[0]?.id || '');
      if (!data.scenarios.length) { setLoading(false); setError('No sample scenarios are available.'); }
    }).catch((reason: unknown) => {
      if (active) { setLoading(false); setError(messageOf(reason)); }
    });
    return () => { active = false; };
  }, []);

  const loadScenario = useCallback(async (selectedId: string, selectedMode: 'cached' | 'live', key = '') => {
    setLoading(true); setError(''); setResult(null); setDocuments(null); setPdfSummary(null); setFormEvidence(null); setFormEvidenceField(null);
    setProgress(selectedMode === 'live' ? { stage: 'extracting', completed: 0, total: 5, message: 'Connecting to analysis pipeline' } : null);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (selectedMode === 'live') headers.Accept = 'text/event-stream';
      if (selectedMode === 'live') headers['x-demo-passcode'] = key;
      const analysisPromise = fetch('/api/analyze', {
        method: 'POST', headers, body: JSON.stringify({ scenarioId: selectedId, mode: selectedMode }),
      }).then((response) => readAnalysisResponse(response, (nextProgress) => setProgress(nextProgress)));
      const documentsPromise = fetch(`/api/scenarios/${encodeURIComponent(selectedId)}${selectedMode === 'live' ? '?source=pdf' : ''}`);
      const pdfSummaryPromise = fetch(`/api/scenarios/${encodeURIComponent(selectedId)}/pdf-summary`).then(async (response) => response.ok ? await response.json() as PdfSummary : null).catch(() => null);
      const evidencePromise = fetch(`/evidence/${encodeURIComponent(selectedId)}/evidence.json`).then(async (response) => response.ok ? await response.json() as FormEvidence : null).catch(() => null);
      const [data, documentsResponse, evidence, pdfReadings] = await Promise.all([analysisPromise, documentsPromise, evidencePromise, pdfSummaryPromise]);
      if (!documentsResponse.ok) throw new Error('Could not load the sample documents.');
      const docs = await documentsResponse.json() as Documents;
      if (evidence) {
        for (const document of evidence.documents) document.pdfUrl = `/api/scenarios/${encodeURIComponent(selectedId)}/pdf/${encodeURIComponent(document.id)}`;
      }
      setDocuments(docs); setPdfSummary(pdfReadings); setResult(data); setFormEvidence(evidence); setVersionIndex(Math.max(1, data.versions.length - 1)); setCompareOriginal(false); setSelectedField(null);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setLoading(false); setProgress(null);
    }
  }, []);

  useEffect(() => {
    if (scenarioId) void loadScenario(scenarioId, 'cached');
  }, [scenarioId, loadScenario]);

  const scenario = scenarios.find((item) => item.id === scenarioId);
  const comparison = useMemo(() => {
    if (!result || versionIndex === 0) return { fromIndex: 0, toIndex: 0, items: [] as AnalysisResult['diffs'][number]['items'] };
    const fromIndex = compareOriginal ? 0 : versionIndex - 1;
    return result.diffs.find((item) => item.toIndex === versionIndex && item.fromIndex === fromIndex)
      ?? { fromIndex, toIndex: versionIndex, items: [] };
  }, [result, versionIndex, compareOriginal]);
  const visibleFindings = useMemo(() => {
    if (!result) return [];
    if (!comparison.items.length) return result.findings.filter((finding) => finding.relatedFields.length === 0 || finding.id.startsWith('PDF-'));
    const fields = new Set(comparison.items.map((item) => item.fieldPath));
    const currentTerms = result.versions[versionIndex]?.terms;
    const matches = result.findings.filter((finding) => {
      if (finding.relatedFields.length === 0) return true;
      if (!finding.relatedFields.some((field) => fields.has(field)) || !currentTerms) return false;
      if (finding.source === 'model') return comparison.fromIndex === 0 && versionIndex === result.versions.length - 1;
      return finding.citations.some((citation) => finding.relatedFields.some((field) =>
        currentTerms[field].citations.some((activeCitation) => sameCitation(citation, activeCitation))));
    });
    const ruleFields = new Set(matches.filter((finding) => finding.source === 'rule').flatMap((finding) => finding.relatedFields));
    const visible = matches.filter((finding) => !(finding.source === 'model' && finding.relatedFields.some((field) => ruleFields.has(field))));
    const severityRank = { info: 0, review: 1, critical: 2 } as const;
    return visible.map((finding) => {
      if (finding.source !== 'model') return finding;
      const ruleRanks = matches.filter((rule) => rule.source === 'rule' && rule.relatedFields.some((field) => finding.relatedFields.includes(field))).map((rule) => severityRank[rule.severity]);
      const ruleCeiling = ruleRanks.length ? Math.min(...ruleRanks) : -1;
      if (ruleCeiling < 0 || severityRank[finding.severity] <= ruleCeiling) return finding;
      return { ...finding, severity: (['info', 'review', 'critical'] as const)[ruleCeiling] };
    });
  }, [result, comparison.items, comparison.fromIndex, versionIndex]);
  const conflictsForReview = result?.findings.filter((finding) => finding.id === 'R10' && /claimed before:/i.test(finding.suggestedAction ?? '')) ?? [];
  const pdfReviewFindings = result?.findings.filter((finding) => finding.id.startsWith('PDF-')) ?? [];

  const runLive = () => {
    const key = passcode || window.prompt('Enter the local demo passcode (DEMO_PASSCODE):') || '';
    if (!key) return;
    setPasscode(key); setMode('live');
    void loadScenario(scenarioId, 'live', key);
  };

  return <main className="mx-auto min-h-screen max-w-[1500px] px-4 py-5 text-slate-900 sm:px-7 sm:py-8">
    <header className="mb-5 flex flex-col gap-4 border-b border-slate-200 pb-5 xl:flex-row xl:items-start xl:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Contract Impact Explorer</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Review what changed before closing</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Trace amendment changes to source text, dates, and deterministic review checks.</p></div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start xl:ml-auto">
        <label className="text-xs font-semibold text-slate-600">Sample scenario<select value={scenarioId} onChange={(event) => { setMode('cached'); setScenarioId(event.target.value); }} className="mt-1 block w-full min-w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700" aria-label="Choose a sample scenario">{scenarios.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <div><span className="block text-xs font-semibold text-slate-600">Analysis mode</span><div role="group" aria-label="Analysis mode" className="mt-1 flex h-9 items-center rounded-lg border border-slate-300 bg-white p-0.5"><button onClick={() => { setMode('cached'); if (scenarioId) void loadScenario(scenarioId, 'cached'); }} className={`h-8 rounded-md px-3 text-sm ${mode === 'cached' ? 'bg-slate-900 text-white' : 'text-slate-700'}`}>Cached</button><button onClick={runLive} className={`h-8 rounded-md px-3 text-sm ${mode === 'live' ? 'bg-emerald-800 text-white' : 'text-slate-700'}`}>Run live</button></div></div>
      </div>
    </header>

    <div role="note" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950"><p>Synthetic sample documents. Not real transactions. Not legal advice.</p><p className="mt-1 text-xs font-normal">Prototype: reads amendments, shows what changed, flags deadline conflicts. Not legal advice.</p></div>

    {scenario && <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center"><div><h2 className="text-xl font-semibold">{scenario.title}</h2><p className="text-sm text-slate-600">{scenario.description}</p></div><span className="text-xs text-slate-500">{result ? `${result.meta.ms} ms · ${result.meta.tokens.toLocaleString()} tokens · ${result.meta.promptVersion}` : 'Sample review'}</span></div>}

    {loading && <div aria-live="polite" aria-busy="true"><div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)_minmax(270px,0.8fr)]"><div className="space-y-3"><div className="h-6 w-32 animate-pulse rounded bg-slate-200"/><div className="h-20 animate-pulse rounded-xl bg-white"/><div className="h-20 animate-pulse rounded-xl bg-white"/></div><div className="space-y-4"><div className="h-28 animate-pulse rounded-2xl bg-white"/><div className="h-64 animate-pulse rounded-2xl bg-white"/></div><div className="h-96 animate-pulse rounded-2xl bg-white"/></div>
      {progress && <LiveProgress progress={progress} />}
      {!progress && <p className="mt-3 text-sm text-slate-600">Loading cached analysis…</p>}
    </div>}
    {!loading && error && <section role="alert" className="rounded-2xl border border-rose-200 bg-white p-6"><h2 className="font-semibold text-rose-900">Could not load this review</h2><p className="mt-2 text-sm text-slate-700">{error}</p><button onClick={() => scenarioId && void loadScenario(scenarioId, mode, passcode)} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-emerald-700">Retry</button></section>}

    {!loading && result && documents && <>
      <ClosingTimeline result={result} versionIndex={versionIndex} fromIndex={comparison.fromIndex} />
      <div className="mt-5 grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)_minmax(270px,0.8fr)]">
        <aside><h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-600">Document timeline</h2><TimelineStepper result={result} versionIndex={versionIndex} onSelect={(index) => { setVersionIndex(index); setSelectedField(null); }} />
          {versionIndex > 0 && <label className="mt-4 block text-xs font-semibold text-slate-600">Compare<select value={compareOriginal ? 'original' : 'previous'} onChange={(event) => setCompareOriginal(event.target.value === 'original')} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"><option value="previous">Previous step</option><option value="original">Original contract</option></select></label>}
          <div className="mt-5 rounded-xl border border-slate-200 bg-white p-3 text-xs leading-5 text-slate-600"><strong className="text-slate-800">Review status</strong><br/>Dates and money are computed by code. Model-extracted values carry clause citations.</div>
        </aside>

        <section className="min-w-0"><div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{tab === 'changes' ? 'Changes' : 'Document view'}</h2><p className="text-xs text-slate-500">{tab === 'changes' ? `${comparison.items.length} changed terms in this comparison` : 'Clauses highlighted when cited by a change'}</p></div><div className="flex rounded-lg bg-slate-100 p-1"><button onClick={() => setTab('changes')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'changes' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Changes</button><button onClick={() => setTab('documents')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'documents' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Documents</button></div></div>
          {tab === 'changes' ? <ChangesTable items={comparison.items} selectedField={selectedField} onSelect={setSelectedField} onViewSource={(field) => { setSelectedField(field); setTab('documents'); }} hasFormEvidence={(field) => Boolean(formEvidence?.evidence.some((item) => item.fieldPath === field))} onViewForm={setFormEvidenceField} /> : <><PdfCoveragePanel summary={pdfSummary} links={documents.pdfs} result={result} selectedField={selectedField} /><DocumentView contract={documents.contract} amendments={documents.amendments} result={result} versionIndex={versionIndex} fromIndex={comparison.fromIndex} selectedField={selectedField} onSelectField={(field) => { setSelectedField(field); setTab('changes'); }} /></>}
        </section>

        <aside><h2 className="mb-3 text-lg font-semibold">What this means</h2><FindingCards findings={visibleFindings} diffs={comparison.items} milestones={result.timeline[versionIndex]?.events ?? []} selectedField={selectedField} onSelect={(field) => { setSelectedField(field); setTab('documents'); }} hasFormEvidence={(field) => Boolean(formEvidence?.evidence.some((item) => item.fieldPath === field))} onViewForm={setFormEvidenceField} /></aside>
      </div>
      {(result.unmapped.length > 0 || conflictsForReview.length > 0 || pdfReviewFindings.length > 0 || result.warnings.length > 0) && <section className="mt-5 space-y-3" aria-label="Review items">
        {result.warnings.length > 0 && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"><strong>Partial results.</strong> Some analysis steps returned warnings; review them before relying on this summary.</div>}
        {(result.unmapped.length > 0 || conflictsForReview.length > 0 || pdfReviewFindings.length > 0) && <section aria-labelledby="human-review-title" className="rounded-xl border border-amber-300 bg-amber-50 p-4"><h2 id="human-review-title" className="font-semibold text-amber-950">Needs human review · {result.unmapped.length + conflictsForReview.length + pdfReviewFindings.length} item{result.unmapped.length + conflictsForReview.length + pdfReviewFindings.length === 1 ? '' : 's'}</h2><ul className="mt-3 space-y-3 text-sm text-amber-950">
          {result.unmapped.map((item, index) => <li key={`unmapped-${item.amendmentIndex}-${index}`}><strong>Amendment {item.amendmentIndex} · Unmapped change:</strong> {item.description}<span className="block break-words text-xs">Clause {item.citation.clause}: “{item.citation.quote}”</span></li>)}
          {conflictsForReview.map((finding) => <li key={`conflict-${finding.id}`}><strong>Conflicting prior value:</strong> {finding.suggestedAction}<span className="block break-words text-xs">{finding.citations.map((citation) => `Clause ${citation.clause}: “${citation.quote}”`).join(' · ')}</span></li>)}
          {pdfReviewFindings.map((finding) => <li key={finding.id}><strong>{finding.title}:</strong> {finding.plainLanguage} {finding.suggestedAction}<button type="button" onClick={() => { const field = finding.relatedFields[0]; if (field) { setSelectedField(field); setTab('documents'); } }} className="ml-2 font-semibold underline">Open highlighted sources</button></li>)}
        </ul></section>}
        {result.warnings.length > 0 && <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer text-sm font-semibold text-slate-800 focus-visible:outline-2 focus-visible:outline-emerald-700">Analysis warnings · {result.warnings.length}</summary><ul className="mt-3 space-y-2 break-words text-sm text-slate-700">{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
      </section>}
      <footer className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">Prototype using synthetic Texas-style examples. Verify every cited term against the source document and confirm deadlines with the responsible professional.</footer>
      {formEvidence && formEvidenceField && <FormEvidencePanel data={formEvidence} fieldPath={formEvidenceField} onClose={() => setFormEvidenceField(null)} />}
    </>}
  </main>;
}

async function readAnalysisResponse(response: Response, onProgress: (progress: AnalysisProgress) => void): Promise<AnalysisResult> {
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error || 'Analysis could not be loaded.');
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) return await response.json() as AnalysisResult;
  if (!response.body) throw new Error('The live analysis stream was empty.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: AnalysisResult | null = null;
  const consume = (block: string) => {
    const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
    if (!data) return;
    const message = JSON.parse(data) as { type: 'progress'; progress: AnalysisProgress } | { type: 'result'; result: AnalysisResult } | { type: 'error'; error: string };
    if (message.type === 'progress') onProgress(message.progress);
    if (message.type === 'result') result = message.result;
    if (message.type === 'error') throw new Error(message.error);
  };
  while (true) {
    const { done, value } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() ?? '';
    blocks.forEach(consume);
    if (done) break;
  }
  if (buffer.trim()) consume(buffer);
  if (!result) throw new Error('The live analysis ended before returning a result.');
  return result;
}

function LiveProgress({ progress }: { progress: AnalysisProgress }) {
  const stages = [
    { key: 'extracting', label: 'Extract contract terms' },
    { key: 'amending', label: 'Read and apply amendments' },
    { key: 'explaining', label: 'Explain findings' },
  ] as const;
  const activeIndex = stages.findIndex((stage) => stage.key === progress.stage);
  return <section aria-label="Live analysis progress" className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
    <p className="text-sm font-semibold text-blue-950">{progress.message}{progress.stage === 'extracting' ? ` · ${progress.completed}/${progress.total} sections` : progress.stage === 'amending' ? ` · ${progress.completed + 1}/${progress.total} amendments` : progress.completed === progress.total ? '' : '…'}</p>
    <ol className="mt-3 grid gap-2 sm:grid-cols-3">{stages.map((stage, index) => {
      const complete = index < activeIndex || progress.stage === 'explaining' && progress.completed === progress.total;
      const active = index === activeIndex && !complete;
      return <li key={stage.key} aria-current={active ? 'step' : undefined} className={`rounded-lg border px-3 py-2 text-xs font-medium ${complete ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : active ? 'border-blue-400 bg-white text-blue-950' : 'border-slate-200 bg-white/60 text-slate-500'}`}><span aria-hidden="true" className="mr-2">{complete ? '✓' : active ? '●' : '○'}</span>{stage.label}</li>;
    })}</ol>
  </section>;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong while loading this review.';
}

function sameCitation(left: { clause: string; quote: string }, right: { clause: string; quote: string }): boolean {
  const normalize = (value: string) => value.trim().replace(/^clause\s*/i, '').toLocaleLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
  return normalize(left.clause) === normalize(right.clause) && normalize(left.quote) === normalize(right.quote);
}
