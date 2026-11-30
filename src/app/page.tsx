'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AnalysisResult } from '@/lib/types';
import { ChangesTable } from '@/components/ChangesTable';
import { ClosingTimeline } from '@/components/ClosingTimeline';
import { DocumentView } from '@/components/DocumentView';
import { FindingCards } from '@/components/FindingCards';
import { TimelineStepper } from '@/components/TimelineStepper';

type Scenario = { id: string; title: string; description: string };
type Documents = { contract: string; amendments: string[] };

export default function Home() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [scenarioId, setScenarioId] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [documents, setDocuments] = useState<Documents | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'cached' | 'live'>('cached');
  const [passcode, setPasscode] = useState('');
  const [versionIndex, setVersionIndex] = useState(1);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [tab, setTab] = useState<'changes' | 'documents'>('changes');
  const [progress, setProgress] = useState('Loading cached analysis');

  useEffect(() => {
    let active = true;
    fetch('/api/scenarios').then(async (response) => {
      if (!response.ok) throw new Error('Could not load scenarios.');
      return response.json() as Promise<{ scenarios: Scenario[] }>;
    }).then((data) => {
      if (!active) return;
      setScenarios(data.scenarios);
      setScenarioId((current) => current || data.scenarios[0]?.id || '');
      if (!data.scenarios.length) { setLoading(false); setError('No sample scenarios are available.'); }
    }).catch((reason: unknown) => {
      if (active) { setLoading(false); setError(messageOf(reason)); }
    });
    return () => { active = false; };
  }, []);

  const loadScenario = useCallback(async (selectedId: string, selectedMode: 'cached' | 'live', key = '') => {
    setLoading(true); setError(''); setResult(null); setDocuments(null); setProgress('Loading cached analysis');
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (selectedMode === 'live') headers['x-demo-passcode'] = key;
      const analysisPromise = fetch('/api/analyze', {
        method: 'POST', headers, body: JSON.stringify({ scenarioId: selectedId, mode: selectedMode }),
      });
      const documentsPromise = fetch(`/api/scenarios/${encodeURIComponent(selectedId)}`);
      if (selectedMode === 'live') setProgress('Extracting terms · 5 sections');
      const [analysisResponse, documentsResponse] = await Promise.all([analysisPromise, documentsPromise]);
      if (!documentsResponse.ok) throw new Error('Could not load the sample documents.');
      const docs = await documentsResponse.json() as Documents;
      if (!analysisResponse.ok) {
        const body = await analysisResponse.json() as { error?: string };
        throw new Error(body.error || 'Analysis could not be loaded.');
      }
      const data = await analysisResponse.json() as AnalysisResult;
      setDocuments(docs); setResult(data); setVersionIndex(Math.max(1, data.versions.length - 1)); setCompareOriginal(false); setSelectedField(null);
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setLoading(false); setProgress('');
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
    if (!comparison.items.length) return versionIndex === 0 ? [] : result.findings.filter((finding) => finding.relatedFields.length === 0);
    const fields = new Set(comparison.items.map((item) => item.fieldPath));
    return result.findings.filter((finding) => finding.relatedFields.some((field) => fields.has(field)) || finding.relatedFields.length === 0);
  }, [result, comparison.items, versionIndex]);

  const runLive = () => {
    const key = passcode || window.prompt('Enter the local demo passcode (DEMO_PASSCODE):') || '';
    if (!key) return;
    setPasscode(key); setMode('live');
    void loadScenario(scenarioId, 'live', key);
  };

  return <main className="mx-auto min-h-screen max-w-[1500px] px-4 py-5 text-slate-900 sm:px-7 sm:py-8">
    <header className="mb-5 flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">Contract Impact Explorer</p><h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Review what changed before closing</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Trace amendment changes to source text, dates, and deterministic review checks.</p></div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="text-xs font-semibold text-slate-600">Sample scenario<select value={scenarioId} onChange={(event) => { setMode('cached'); setScenarioId(event.target.value); }} className="mt-1 block min-w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-emerald-700" aria-label="Choose a sample scenario">{scenarios.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <div className="flex rounded-lg border border-slate-300 bg-white p-1" aria-label="Analysis mode"><button onClick={() => { setMode('cached'); if (scenarioId) void loadScenario(scenarioId, 'cached'); }} className={`rounded-md px-3 py-2 text-sm ${mode === 'cached' ? 'bg-slate-900 text-white' : 'text-slate-700'}`}>Cached</button><button onClick={runLive} className={`rounded-md px-3 py-2 text-sm ${mode === 'live' ? 'bg-emerald-800 text-white' : 'text-slate-700'}`}>Run live</button></div>
      </div>
    </header>

    <div role="note" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">Synthetic sample documents. Not real transactions. Not legal advice.</div>

    {scenario && <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-center"><div><h2 className="text-xl font-semibold">{scenario.title}</h2><p className="text-sm text-slate-600">{scenario.description}</p></div><span className="text-xs text-slate-500">{result ? `${result.meta.ms} ms · ${result.meta.tokens.toLocaleString()} tokens · ${result.meta.promptVersion}` : 'Sample review'}</span></div>}

    {loading && <div aria-live="polite"><div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)_minmax(270px,0.8fr)]"><div className="space-y-3"><div className="h-6 w-32 animate-pulse rounded bg-slate-200"/><div className="h-20 animate-pulse rounded-xl bg-white"/><div className="h-20 animate-pulse rounded-xl bg-white"/></div><div className="space-y-4"><div className="h-28 animate-pulse rounded-2xl bg-white"/><div className="h-64 animate-pulse rounded-2xl bg-white"/></div><div className="h-96 animate-pulse rounded-2xl bg-white"/></div><p className="mt-3 text-sm text-slate-600">{progress}</p></div>}
    {!loading && error && <section role="alert" className="rounded-2xl border border-rose-200 bg-white p-6"><h2 className="font-semibold text-rose-900">Could not load this review</h2><p className="mt-2 text-sm text-slate-700">{error}</p><button onClick={() => scenarioId && void loadScenario(scenarioId, mode, passcode)} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-emerald-700">Retry</button></section>}

    {!loading && result && documents && <>
      <ClosingTimeline result={result} versionIndex={versionIndex} />
      <div className="mt-5 grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)_minmax(270px,0.8fr)]">
        <aside><h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-600">Document timeline</h2><TimelineStepper result={result} versionIndex={versionIndex} onSelect={(index) => { setVersionIndex(index); setSelectedField(null); }} />
          {versionIndex > 0 && <label className="mt-4 block text-xs font-semibold text-slate-600">Compare<select value={compareOriginal ? 'original' : 'previous'} onChange={(event) => setCompareOriginal(event.target.value === 'original')} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"><option value="previous">Previous step</option><option value="original">Original contract</option></select></label>}
          <div className="mt-5 rounded-xl border border-slate-200 bg-white p-3 text-xs leading-5 text-slate-600"><strong className="text-slate-800">Review status</strong><br/>Dates and money are computed by code. Model-extracted values carry clause citations.</div>
        </aside>

        <section className="min-w-0"><div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{tab === 'changes' ? 'Changes' : 'Document view'}</h2><p className="text-xs text-slate-500">{tab === 'changes' ? `${comparison.items.length} changed terms in this comparison` : 'Clauses highlighted when cited by a change'}</p></div><div className="flex rounded-lg bg-slate-100 p-1"><button onClick={() => setTab('changes')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'changes' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Changes</button><button onClick={() => setTab('documents')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${tab === 'documents' ? 'bg-white shadow-sm' : 'text-slate-600'}`}>Documents</button></div></div>
          {tab === 'changes' ? <ChangesTable items={comparison.items} selectedField={selectedField} onSelect={setSelectedField} /> : <DocumentView contract={documents.contract} amendments={documents.amendments} result={result} versionIndex={versionIndex} selectedField={selectedField} />}
          {(result.unmapped.length > 0 || result.warnings.length > 0) && <details className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4" open={result.unmapped.length > 0}><summary className="cursor-pointer text-sm font-semibold text-amber-950">Needs human review · {result.unmapped.length} unmapped · {result.warnings.length} warnings</summary><ul className="mt-3 space-y-2 text-sm text-amber-950">{result.unmapped.map((item, index) => <li key={`${item.amendmentIndex}-${index}`}><strong>Amendment {item.amendmentIndex}:</strong> {item.description} <span className="block text-xs">Clause {item.citation.clause}: “{item.citation.quote}”</span></li>)}{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
        </section>

        <aside><h2 className="mb-3 text-lg font-semibold">What this means</h2><FindingCards findings={visibleFindings} diffs={comparison.items} selectedField={selectedField} onSelect={(field) => { setSelectedField(field); setTab('changes'); }} /></aside>
      </div>
      <footer className="mt-8 border-t border-slate-200 pt-4 text-xs text-slate-500">Prototype using synthetic Texas-style examples. Verify every cited term against the source document and confirm deadlines with the responsible professional.</footer>
    </>}
  </main>;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong while loading this review.';
}
