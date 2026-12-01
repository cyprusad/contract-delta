import { timingSafeEqual } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import type { AnalysisResult } from '@/lib/types';
import { createOpenRouterLlm } from '@/lib/llm';
import { APPROVED_MODELS_MESSAGE, isApprovedModel } from '@/lib/modelPolicy';
import { runPipeline, type PipelineProgress } from '@/lib/pipeline/run';
import { PROMPT_VERSION } from '@/lib/prompts';
import { loadPdfScenario } from '@/lib/documents/loadPdfScenario';
import { attachPdfTextCitation, locatePdfTextQuote, refineAcroFormValueBoxes } from '@/lib/documents/extractReading';
import { mapAcroForm, mappedAcroFormFieldNames } from '@/lib/documents/mapAcroForm';
import { mapPageText } from '@/lib/documents/mapPageText';
import { reconcileReadings } from '@/lib/documents/reconcile';
import type { SourceDocument } from '@/lib/documents/types';
import { diffStates } from '@/lib/pipeline/diff';
import { assembleAnalysis } from '@/lib/pipeline/assemble';

export const maxDuration = 120;

const requestSchema = z.object({
  scenarioId: z.string().regex(/^[a-z0-9-]+$/),
  mode: z.enum(['cached', 'live']).default('cached'),
});
const scenarioMetadataSchema = z.object({ title: z.string(), description: z.string() });
const rateLimit = new Map<string, { count: number; resetAt: number }>();
const analysisCache = new Map<string, AnalysisResult>();
const RATE_LIMIT_COUNT = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsedBody = requestSchema.safeParse(await readJson(request));
  if (!parsedBody.success) return NextResponse.json({ error: 'Request must include a valid scenarioId and mode.' }, { status: 400 });
  const { scenarioId, mode } = parsedBody.data;

  if (mode === 'cached') {
    const cached = await findCachedResult(scenarioId);
    if (!cached) return NextResponse.json({ error: 'No cached result is available for this scenario yet.' }, { status: 404 });
    const pdfScenario = await loadPdfScenario(scenarioId);
    if (!pdfScenario) {
      return NextResponse.json({
        ...cached,
        warnings: [...new Set([...cached.warnings, 'This scenario has no bundled PDF corpus yet; its cached text-fixture analysis is being shown.'])],
      });
    }
    return NextResponse.json(applyPdfReadingsToCached(cached, pdfScenario));
  }

  const passcode = process.env.DEMO_PASSCODE;
  if (!passcode) return NextResponse.json({ error: 'Live analysis is not configured.' }, { status: 503 });
  if (!constantTimeEquals(request.headers.get('x-demo-passcode') ?? '', passcode)) {
    return NextResponse.json({ error: 'Live analysis passcode is invalid.' }, { status: 401 });
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    ?? request.headers.get('x-real-ip')
    ?? 'unknown';
  if (!consumeRateLimit(ip)) return NextResponse.json({ error: 'Too many live runs. Try again in a minute.' }, { status: 429 });

  const apiKey = process.env.OPENROUTER_API_KEY;
  const modelExtract = process.env.MODEL_EXTRACT;
  const modelExplain = process.env.MODEL_EXPLAIN;
  if (!apiKey || !modelExtract || !modelExplain) {
    return NextResponse.json({ error: 'Live analysis requires OPENROUTER_API_KEY, MODEL_EXTRACT, and MODEL_EXPLAIN.' }, { status: 503 });
  }
  if (!isApprovedModel(modelExtract) || !isApprovedModel(modelExplain)) {
    return NextResponse.json({ error: APPROVED_MODELS_MESSAGE }, { status: 503 });
  }

  try {
    const pdfScenario = await loadPdfScenario(scenarioId);
    const scenario = pdfScenario
      ? { contract: pdfScenario.text[0] ?? '', amendments: pdfScenario.text.slice(1) }
      : await readScenario(scenarioId);
    if (!scenario) return NextResponse.json({ error: 'Scenario not found.' }, { status: 404 });
    const llm = createOpenRouterLlm({
      apiKey,
      title: 'Contract Impact Explorer',
      supportsStructuredOutput: (model) => /^google\/gemini-(?:2\.5|3\.1)-flash-lite(?::|$)/i.test(model),
    });
    if (request.headers.get('accept')?.includes('text/event-stream')) {
      return createProgressResponse(async (onProgress) => {
        const result = await runPipeline({
          scenarioId,
          contract: scenario.contract,
          amendments: scenario.amendments,
          llm,
          modelExtract,
          modelExplain,
          pdfDocuments: pdfScenario?.documents.map((text, index) => ({ id: pdfScenario.documentIds[index], text, form: pdfScenario.formDocuments[index] }))
            .filter((pair): pair is { id: string; text: SourceDocument; form: SourceDocument } => Boolean(pair.form)),
          onProgress,
        });
        if (pdfScenario) attachPdfSources(result, pdfScenario.documents);
        analysisCache.set(`${scenarioId}.${modelTag(modelExtract, modelExplain)}`, result);
        return result;
      });
    }
    const result = await runPipeline({
      scenarioId,
      contract: scenario.contract,
      amendments: scenario.amendments,
      llm,
      modelExtract,
      modelExplain,
        pdfDocuments: pdfScenario?.documents.map((text, index) => ({ id: pdfScenario.documentIds[index], text, form: pdfScenario.formDocuments[index] }))
        .filter((pair): pair is { id: string; text: SourceDocument; form: SourceDocument } => Boolean(pair.form)),
    });
    if (pdfScenario) attachPdfSources(result, pdfScenario.documents);
    analysisCache.set(`${scenarioId}.${modelTag(modelExtract, modelExplain)}`, result);
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Analysis failed unexpectedly.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function attachPdfSources(result: AnalysisResult, documents: SourceDocument[]): void {
  const attach = (citation: AnalysisResult['findings'][number]['citations'][number]) => {
    if (citation.source) return citation;
    for (const document of documents) {
      const sourced = attachPdfTextCitation(document, citation);
      if (sourced.source) return { ...sourced, clause: `Page ${sourced.source.page}` };
    }
    return citation;
  };
  result.versions = result.versions.map((version) => ({
    ...version,
    terms: Object.fromEntries(Object.entries(version.terms).map(([key, term]) => [
      key, { ...term, citations: term.citations.map(attach) },
    ])) as typeof version.terms,
  }));
  result.diffs = result.diffs.map((diff) => ({ ...diff, items: diff.items.map((item) => ({ ...item, citations: item.citations.map(attach) })) }));
  result.findings = result.findings.map((finding) => ({ ...finding, citations: finding.citations.map(attach) }));
  result.unmapped = result.unmapped.map((item) => ({ ...item, citation: attach(item.citation) }));
}

/** Keep cached explanations, but make supported values and evidence come from the bundled PDFs. */
function applyPdfReadingsToCached(result: AnalysisResult, scenario: NonNullable<Awaited<ReturnType<typeof loadPdfScenario>>>): AnalysisResult {
  const documents = scenario.documents.map((text, index) => {
    const form = scenario.formDocuments[index];
    const formReading = refineAcroFormValueBoxes(mapAcroForm(form), text);
    const textReading = mapPageText(text);
    return {
      id: scenario.documentIds[index], text, form,
      reading: reconcileReadings(formReading, textReading),
      warnings: [...formReading.warnings, ...textReading.warnings],
    };
  });
  const versions = result.versions.map((version) => ({
    ...version,
    terms: structuredClone(version.terms),
  }));

  const pdfBackedTerms = new Set<string>();
  for (const [documentIndex, document] of documents.entries()) {
    const version = versions[documentIndex];
    if (!version) continue;
    if (documentIndex > 0) {
      const previous = versions[documentIndex - 1];
      for (const fieldPath of pdfBackedTerms) {
        (version.terms as Record<string, unknown>)[fieldPath] = previous.terms[fieldPath as keyof typeof previous.terms];
      }
    }
    for (const [fieldPath, term] of Object.entries(document.reading.terms)) {
      if (term) {
        (version.terms as Record<string, unknown>)[fieldPath] = term;
        pdfBackedTerms.add(fieldPath);
      }
    }
  }

  const normalized = structuredClone(result);
  normalized.versions = versions;
  normalized.diffs = [];
  for (let index = 0; index < versions.length - 1; index += 1) {
    normalized.diffs.push({ fromIndex: index, toIndex: index + 1, items: diffStates(versions[index].terms, versions[index + 1].terms) });
  }
  if (versions.length > 2) {
    normalized.diffs.push({ fromIndex: 0, toIndex: versions.length - 1, items: diffStates(versions[0].terms, versions.at(-1)!.terms) });
  }

  const sourceDocuments = documents.map(({ id, text, form }) => ({ id, text, form }));
  const attach = (citation: AnalysisResult['findings'][number]['citations'][number]) => {
    if (citation.source && sourceDocuments.some((document) => document.id === citation.source?.documentId)) {
      return { ...citation, clause: `Page ${citation.source.page}` };
    }
    for (const document of sourceDocuments) {
      const located = locatePdfTextQuote(document.text, citation.quote);
      if (located) return { ...citation, clause: `Page ${located.page}`, source: located };
    }
    return { ...citation, clause: 'PDF location unavailable', source: undefined };
  };
  normalized.versions = normalized.versions.map((version) => ({
    ...version,
    terms: Object.fromEntries(Object.entries(version.terms).map(([key, term]) => [
      key, { ...term, citations: term.citations.map(attach) },
    ])) as typeof version.terms,
  }));
  normalized.diffs = normalized.diffs.map((diff) => ({
    ...diff,
    items: diff.items.map((item) => ({ ...item, citations: item.citations.map(attach) })),
  }));
  normalized.findings = normalized.findings.map((finding) => {
    let citations = finding.citations.map(attach);
    if (!citations.some((citation) => citation.source)) {
      const related = new Set(finding.relatedFields);
      citations = normalized.diffs.flatMap((diff) => diff.items)
        .filter((item) => related.has(item.fieldPath))
        .flatMap((item) => item.citations)
        .filter((citation) => Boolean(citation.source));
    }
    const page = citations.find((citation) => citation.source)?.source?.page;
    const plainLanguage = finding.plainLanguage.replace(/\bclause\s+\d+[A-Za-z]?(?:\([^)]+\))?/gi, page ? `page ${page}` : 'the cited text');
    return { ...finding, plainLanguage, citations };
  });
  normalized.unmapped = normalized.unmapped.map((item) => ({ ...item, citation: attach(item.citation) }));
  normalized.warnings = [...new Set([...normalized.warnings, ...documents.flatMap((document) => document.warnings)])];

  const assembled = assembleAnalysis({
    scenarioId: normalized.scenarioId,
    versions: normalized.versions,
    diffs: normalized.diffs,
    findings: normalized.findings,
    unmapped: normalized.unmapped,
    conflicts: [],
    warnings: normalized.warnings,
    meta: normalized.meta,
  });
  assembled.sources = documents.map(({ id, text, form }) => ({
    documentId: id,
    filename: text.fileName,
    formId: form.formId === 'unknown' ? null : form.formId,
    formVersion: form.formVersion,
    pages: text.pages.map((page) => ({
      page: page.n,
      status: page.status,
      imageUrl: `/trec-pages/${encodeURIComponent(scenario.id)}/${id === 'amendment-1' ? 'amendment' : encodeURIComponent(id)}-p${String(page.n).padStart(2, '0')}.png`,
    })),
  }));
  assembled.coverage = {
    analyzedFields: new Set(documents.flatMap(({ form }) => mappedAcroFormFieldNames(form).map((fieldName) => `${form.id}:${fieldName}`))).size,
    totalFields: documents.reduce((sum, document) => sum + document.form.fields.length, 0),
    pagesParsed: documents.reduce((sum, document) => sum + document.text.pages.filter((page) => page.status === 'parsed').length, 0),
    pagesNeedReview: documents.reduce((sum, document) => sum + document.text.pages.filter((page) => page.status !== 'parsed').length, 0),
  };
  return assembled;
}

function createProgressResponse(run: (onProgress: (progress: PipelineProgress) => void) => Promise<AnalysisResult>): NextResponse {
  const encoder = new TextEncoder();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (message: Record<string, unknown>) => {
        if (!cancelled) controller.enqueue(encoder.encode(`data: ${JSON.stringify(message)}\n\n`));
      };
      void run((progress) => send({ type: 'progress', progress }))
        .then((result) => send({ type: 'result', result }))
        .catch((error: unknown) => send({ type: 'error', error: error instanceof Error ? error.message : 'Analysis failed unexpectedly.' }))
        .finally(() => { if (!cancelled) controller.close(); });
    },
    cancel() { cancelled = true; },
  });
  return new NextResponse(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' },
  });
}

async function readScenario(scenarioId: string): Promise<{ contract: string; amendments: string[] } | null> {
  const scenarioDirectory = path.join(process.cwd(), 'fixtures', 'scenarios', scenarioId);
  try {
    const metadata = scenarioMetadataSchema.safeParse(JSON.parse(await readFile(path.join(scenarioDirectory, 'meta.json'), 'utf8')) as unknown);
    if (!metadata.success) return null;
    const contract = await readFile(path.join(scenarioDirectory, '01-contract.txt'), 'utf8');
    const files = (await readdir(scenarioDirectory)).filter((file) => /^\d{2}-amendment-\d+\.txt$/.test(file)).sort();
    const amendments = await Promise.all(files.map((file) => readFile(path.join(scenarioDirectory, file), 'utf8')));
    return { contract, amendments };
  } catch {
    return null;
  }
}

async function findCachedResult(scenarioId: string): Promise<AnalysisResult | null> {
  const modelExtract = process.env.MODEL_EXTRACT;
  const modelExplain = process.env.MODEL_EXPLAIN;
  const tag = modelExtract && modelExplain ? modelTag(modelExtract, modelExplain) : null;
  const exactKey = tag ? `${scenarioId}.${tag}` : null;
  const memoryResult = (exactKey ? analysisCache.get(exactKey) : undefined)
    ?? [...analysisCache.entries()].find(([key]) => key.startsWith(`${scenarioId}.`))?.[1];
  if (memoryResult) return memoryResult;
  const resultsDirectory = path.join(process.cwd(), 'fixtures', 'results');
  try {
    const files = (await readdir(resultsDirectory))
      .filter((file) => file.startsWith(`${scenarioId}.`) && file.endsWith(`-${PROMPT_VERSION}.json`))
      .sort();
    // Cached mode must remain usable when the configured live model has no
    // matching snapshot. Prefer an exact match, then any available result.
    const selected = (exactKey ? files.find((file) => file === `${exactKey}.json`) : undefined)
      ?? files[0];
    if (!selected) return null;
    const contents = await readFile(path.join(resultsDirectory, selected), 'utf8');
    return JSON.parse(contents) as AnalysisResult;
  } catch {
    return null;
  }
}

function modelTag(modelExtract: string, modelExplain: string): string {
  return `${modelExtract}-${modelExplain}-${PROMPT_VERSION}`.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function readJson(request: NextRequest): Promise<unknown> {
  try { return await request.json() as unknown; } catch { return null; }
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) return false;
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function consumeRateLimit(key: string): boolean {
  const now = Date.now();
  for (const [candidate, entry] of rateLimit) {
    if (now >= entry.resetAt) rateLimit.delete(candidate);
  }
  const current = rateLimit.get(key);
  if (!current || now >= current.resetAt) {
    rateLimit.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_LIMIT_COUNT) return false;
  current.count += 1;
  return true;
}
