import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createOpenRouterLlm } from '../src/lib/llm';
import { APPROVED_MODELS_MESSAGE, isApprovedModel } from '../src/lib/modelPolicy';
import { scoreScenario, type ExpectedScenario } from '../src/lib/evalScoring';
import { runPipeline } from '../src/lib/pipeline/run';

const REPEATS = Number(process.env.EVAL_REPEATS ?? 3);
const MAX_COST_USD = Number(process.env.EVAL_MAX_COST_USD ?? 0.45);
const cacheModel = process.env.EVAL_CACHE_MODEL;
const selectedScenarios = new Set((process.env.EVAL_SCENARIOS ?? '').split(',').filter(Boolean));
const modelArgumentIndex = process.argv.indexOf('--models');
const models = modelArgumentIndex >= 0 ? (process.argv[modelArgumentIndex + 1] ?? '').split(',').filter(Boolean) : [];
const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error('Set OPENROUTER_API_KEY before running the live evaluation.');
if (models.length === 0) throw new Error('Pass three or more OpenRouter model slugs with --models model-a,model-b,model-c.');
const disallowedModels = models.filter((model) => !isApprovedModel(model));
if (disallowedModels.length > 0) {
  throw new Error(`Disallowed model(s): ${disallowedModels.join(', ')}. ${APPROVED_MODELS_MESSAGE}`);
}

const scenarioRoot = path.join(process.cwd(), 'fixtures', 'scenarios');
const directories = (await readdir(scenarioRoot, { withFileTypes: true }))
  .filter((item) => item.isDirectory() && (selectedScenarios.size === 0 || selectedScenarios.has(item.name)))
  .sort((a, b) => a.name.localeCompare(b.name));
const runId = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const rawDirectory = path.join(process.cwd(), 'fixtures', 'eval-runs', runId);
await mkdir(rawDirectory, { recursive: true });
await mkdir(path.join(process.cwd(), 'docs'), { recursive: true });

const rows: { model: string; score: Record<string, unknown>; run: number }[] = [];
let spentUsd = 0;
let budgetReached = false;
for (const model of models) {
  if (budgetReached) break;
  const llm = createOpenRouterLlm({
    apiKey,
    title: 'Contract Impact Explorer Evaluation',
    supportsStructuredOutput: supportsStructuredOutput,
  });
  for (const directory of directories) {
    const scenarioId = directory.name;
    const folder = path.join(scenarioRoot, scenarioId);
    const expected = JSON.parse(await readFile(path.join(folder, 'expected.json'), 'utf8')) as ExpectedScenario;
    const contract = await readFile(path.join(folder, '01-contract.txt'), 'utf8');
    const amendmentFiles = (await readdir(folder)).filter((file) => /^\d{2}-amendment-\d+\.txt$/.test(file)).sort();
    const amendments = await Promise.all(amendmentFiles.map((file) => readFile(path.join(folder, file), 'utf8')));
    for (let run = 1; run <= REPEATS; run += 1) {
      if (spentUsd >= MAX_COST_USD) { budgetReached = true; break; }
      const result = await runPipeline({ scenarioId, contract, amendments, llm, modelExtract: model, modelExplain: model });
      if (result.meta.tokens === 0 && result.warnings.some((warning) => /failed after .*fetch failed/i.test(warning))) {
        throw new Error(`OpenRouter network request failed for ${model} / ${scenarioId}; the run was not scored.`);
      }
      const score = scoreScenario(result, expected, [contract, ...amendments]);
      rows.push({ model, score, run });
      spentUsd += Number(score.costUsd ?? 0);
      await writeFile(path.join(rawDirectory, `${safe(model)}.${scenarioId}.run-${run}.json`), JSON.stringify({ model, run, result, score }, null, 2));
      if ((cacheModel ?? models[0]) === model && run === 1) {
        const cacheTag = `${safe(model)}-${safe(model)}-${result.meta.promptVersion}`;
        await writeFile(path.join(process.cwd(), 'fixtures', 'results', `${scenarioId}.${cacheTag}.json`), `${JSON.stringify(result, null, 2)}\n`);
      }
      console.log(`${model} ${scenarioId} run ${run}/${REPEATS}: ${summarize(score)}`);
    }
  }
}

const summary = summarizeRuns(rows, REPEATS);
await writeFile(path.join(rawDirectory, 'summary.json'), JSON.stringify(summary, null, 2));
await writeFile(path.join(process.cwd(), 'docs', 'eval-results.md'), toMarkdown(summary, runId, budgetReached));
console.log(`\nRaw outputs: ${path.relative(process.cwd(), rawDirectory)}`);
console.log(`Summary: docs/eval-results.md`);
if (budgetReached) console.log(`Evaluation stopped at the configured $${MAX_COST_USD.toFixed(2)} usage ceiling.`);

function supportsStructuredOutput(model: string): boolean {
  return /^google\/gemini-(?:2\.5|3\.1)-flash-lite(?::|$)/i.test(model);
}

function safe(value: string): string { return value.replace(/[^a-zA-Z0-9._-]/g, '_'); }
function summarize(score: Record<string, unknown>): string {
  const base = score.base as Record<string, number>;
  const changes = score.changes as Record<string, number>;
  return `base correct ${base.correct}, hallucinated ${base.hallucinated}; change TP/FP/FN ${changes.truePositives}/${changes.falsePositives}/${changes.falseNegatives}; citations ${Number(score.citationValidity).toFixed(2)}; ${Number(score.latencyMs)} ms`;
}

function summarizeRuns(items: typeof rows, repeats: number) {
  return models.map((model) => {
    const modelRows = items.filter((item) => item.model === model);
    const validRows = modelRows.filter((item) => item.score.validRun === true);
    const latency = validRows.map((item) => Number(item.score.latencyMs));
    const costs = modelRows.map((item) => Number(item.score.costUsd));
    const hallucinations = validRows.reduce((sum, item) => sum + Number((item.score.base as Record<string, number>).hallucinated), 0);
    const citations = validRows.map((item) => Number(item.score.citationValidity));
    const ruleFailures = validRows.filter((item) => item.score.rulesPassed !== true).length;
    const failedRuns = modelRows.filter((item) => item.score.validRun !== true).length;
    const cosmeticPasses = validRows.filter((item) => item.score.noSubstantiveChangePassed === true).length;
    const explanationChecks = validRows.map((item) => item.score.explanationChecks as Record<string, number | boolean>);
    return {
      model,
      scenarios: directories.length,
      repeats,
      totalRuns: modelRows.length,
      validRuns: modelRows.length - failedRuns,
      failedRuns,
      meanLatencyMs: mean(latency),
      latencySpreadMs: { min: Math.min(...latency), max: Math.max(...latency) },
      totalCostUsd: costs.reduce((sum, value) => sum + value, 0),
      hallucinatedBaseFields: hallucinations,
      meanCitationValidity: mean(citations),
      ruleFailures,
      cosmeticPasses,
      explanationPasses: explanationChecks.filter((checks) => checks.passed === true).length,
      explanationUngroundedNumbers: explanationChecks.reduce((sum, checks) => sum + Number(checks.ungroundedNumbers ?? 0), 0),
      explanationLegalConclusionFindings: explanationChecks.reduce((sum, checks) => sum + Number(checks.legalConclusionFindings ?? 0), 0),
      explanationOverLengthFindings: explanationChecks.reduce((sum, checks) => sum + Number(checks.overLengthFindings ?? 0), 0),
      explanationMissingRelatedFieldFindings: explanationChecks.reduce((sum, checks) => sum + Number(checks.missingRelatedFieldFindings ?? 0), 0),
      scores: modelRows,
    };
  });
}

function toMarkdown(summary: ReturnType<typeof summarizeRuns>, runId: string, budgetReached: boolean): string {
  const lines = [
    '# Model evaluation results', '',
    `Run: ${runId}. Synthetic scenarios only; this small benchmark is not evidence of production accuracy.${budgetReached ? ` Stopped at the configured $${MAX_COST_USD.toFixed(2)} usage ceiling.` : ''}`,
    `Each scenario ran ${REPEATS} times per model. Raw responses are stored under \`fixtures/eval-runs/${runId}/\`.`, '',
    '| Model | Valid runs | Failed runs | Mean latency | Latency spread | Total cost | Base hallucinations | Citation validity | Rule failures | Cosmetic pass | Explanation pass | Explanation flags (numbers/legal/length/field) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for (const item of summary) lines.push(`| ${item.model} | ${item.validRuns} | ${item.failedRuns} | ${item.meanLatencyMs.toFixed(0)} ms | ${item.latencySpreadMs.min}–${item.latencySpreadMs.max} ms | $${item.totalCostUsd.toFixed(4)} | ${item.hallucinatedBaseFields} | ${(item.meanCitationValidity * 100).toFixed(1)}% | ${item.ruleFailures} | ${item.cosmeticPasses} | ${item.explanationPasses} | ${item.explanationUngroundedNumbers}/${item.explanationLegalConclusionFindings}/${item.explanationOverLengthFindings}/${item.explanationMissingRelatedFieldFindings} |`);
  lines.push('', '## Limits', '', '- All documents and answer keys are synthetic; the set is small and cannot establish real-world contract accuracy.', '- S1–S4 are development scenarios. S5–S7 are holdout scenarios, but running all prompts on all cases makes reported scores a diagnostic rather than a blind test.', '- Explanation flags count unsupported numeric tokens, banned legal-conclusion phrases, text over 400 characters, and explanations that omit a related-field label. No LLM judge is used.', '- Review raw outputs and failures by hand. Do not select a runtime model from aggregate scores alone.', '');
  return lines.join('\n');
}

function mean(values: number[]): number { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0; }
