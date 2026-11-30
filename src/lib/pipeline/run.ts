import type { AnalysisResult, DealTerms, Finding, Unmapped } from '@/lib/types';
import type { LlmCall } from '@/lib/llm';
import { diffStates } from './diff';
import { extractTerms } from './extractTerms';
import { extractAmendment, toUnmapped } from './extractAmendment';
import { applyAmendment, type AmendmentConflict } from './applyAmendment';
import { runRules } from '@/lib/rules';
import { explain } from './explain';
import { assembleAnalysis } from './assemble';
import { PROMPT_VERSION } from '@/lib/prompts';

export type RunPipelineInput = {
  scenarioId: string;
  contract: string;
  amendments: string[];
  llm: LlmCall;
  modelExtract: string;
  modelExplain: string;
  onProgress?: (progress: PipelineProgress) => void;
};

export type PipelineProgress = {
  stage: 'extracting' | 'amending' | 'explaining';
  completed: number;
  total: number;
  message: string;
};

export async function runPipeline(input: RunPipelineInput): Promise<AnalysisResult> {
  const startedAt = Date.now();
  input.onProgress?.({ stage: 'extracting', completed: 0, total: 5, message: 'Extracting contract terms' });
  const extraction = await extractTerms(input.contract, input.llm, {
    model: input.modelExtract,
    onSectionComplete: (completed, total) => input.onProgress?.({ stage: 'extracting', completed, total, message: 'Extracting contract terms' }),
  });
  const warnings = [...extraction.warnings];
  const versions: { label: string; terms: DealTerms }[] = [{ label: 'Original contract', terms: extraction.terms }];
  const diffs: { fromIndex: number; toIndex: number; items: ReturnType<typeof diffStates> }[] = [];
  const unmapped: Unmapped[] = [];
  const conflicts: AmendmentConflict[] = [];
  const accumulatedFindings: Finding[][] = [];
  let current = extraction.terms;
  let explanationCost = 0;
  let totalCost = extraction.meta.costUsd ?? 0;
  let totalTokens = extraction.meta.tokens;

  for (const [index, amendment] of input.amendments.entries()) {
    input.onProgress?.({ stage: 'amending', completed: index, total: input.amendments.length, message: `Reading Amendment ${index + 1} of ${input.amendments.length}` });
    const result = await extractAmendment(amendment, current, input.llm, { model: input.modelExtract });
    warnings.push(...result.warnings);
    totalTokens += result.meta.tokens;
    totalCost += result.meta.costUsd ?? 0;
    unmapped.push(...toUnmapped(result.extraction, index + 1));
    const applied = applyAmendment(current, result.extraction);
    warnings.push(...applied.warnings);
    conflicts.push(...applied.conflicts);
    diffs.push({ fromIndex: index, toIndex: index + 1, items: diffStates(current, applied.terms) });
    const label = `Amendment ${index + 1}`;
    versions.push({ label, terms: applied.terms });
    const stepFindings = runRules(current, applied.terms, diffs[diffs.length - 1].items, {
      conflicts: applied.conflicts,
      unmapped: toUnmapped(result.extraction, index + 1),
    });
    accumulatedFindings.push(stepFindings);
    current = applied.terms;
  }

  const findings: Finding[] = accumulatedFindings.flat();
  const finalIndex = versions.length - 1;
  if (finalIndex > 1) diffs.push({ fromIndex: 0, toIndex: finalIndex, items: diffStates(versions[0].terms, current) });
  const cumulativeItems = diffs.filter((diff) => diff.fromIndex === 0 && diff.toIndex === finalIndex).flatMap((diff) => diff.items);
  input.onProgress?.({ stage: 'explaining', completed: 0, total: 1, message: 'Explaining findings' });
  const explained = await explain(findings, cumulativeItems, input.llm, { model: input.modelExplain });
  input.onProgress?.({ stage: 'explaining', completed: 1, total: 1, message: 'Analysis complete' });
  warnings.push(...explained.warnings);
  totalTokens += explained.meta.tokens;
  explanationCost += explained.meta.costUsd ?? 0;
  totalCost += explanationCost;

  return assembleAnalysis({
    scenarioId: input.scenarioId,
    versions,
    diffs,
    findings: explained.findings,
    unmapped,
    conflicts,
    warnings,
    meta: {
      modelExtract: extraction.meta.model,
      modelExplain: explained.meta.model,
      tokens: totalTokens,
      ...(totalCost ? { costUsd: totalCost } : {}),
      ms: Date.now() - startedAt,
      promptVersion: PROMPT_VERSION,
    },
  });
}

