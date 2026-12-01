import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createOpenRouterLlm } from '../src/lib/llm';
import { isApprovedModel } from '../src/lib/modelPolicy';
import type { AnalysisResult, DealTerms } from '../src/lib/types';
import { runPipeline } from '../src/lib/pipeline/run';

type FieldExpectation = { field: keyof DealTerms; status: 'specified' | 'not_specified' | 'unclear'; value?: unknown; arrayLength?: number };
type EvalCase = {
  id: string;
  name: string;
  contract: string;
  amendments?: string[];
  fields?: FieldExpectation[];
  noSubstantiveChange?: boolean;
  conflictField?: keyof DealTerms;
  unmappedContains?: string;
};

const model = process.env.EVAL_CASE_MODEL ?? 'deepseek/deepseek-v4-flash';
const maxCostUsd = Number(process.env.EVAL_CASE_MAX_COST_USD ?? 0.08);
const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error('Set OPENROUTER_API_KEY before running extraction-case evaluation.');
if (!isApprovedModel(model)) throw new Error(`Disallowed model for extraction-case evaluation: ${model}`);

const cases = JSON.parse(await readFile(path.join(process.cwd(), 'fixtures', 'extraction-cases', 'cases.json'), 'utf8')) as EvalCase[];
const runId = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const rawDirectory = path.join(process.cwd(), 'fixtures', 'eval-case-runs', runId);
await mkdir(rawDirectory, { recursive: true });
await mkdir(path.join(process.cwd(), 'docs'), { recursive: true });

const llm = createOpenRouterLlm({ apiKey, title: 'Contract Impact Explorer Extraction Cases' });
const rows: { id: string; name: string; passed: boolean; costUsd: number; latencyMs: number; checks: Record<string, boolean>; warnings: string[] }[] = [];
let spentUsd = 0;
let stoppedAtBudget = false;
for (const testCase of cases) {
  if (spentUsd >= maxCostUsd) { stoppedAtBudget = true; break; }
  const result = await runPipeline({
    scenarioId: testCase.id.toLowerCase(),
    contract: testCase.contract,
    amendments: testCase.amendments ?? [],
    llm,
    modelExtract: model,
    modelExplain: process.env.MODEL_EXPLAIN && isApprovedModel(process.env.MODEL_EXPLAIN) ? process.env.MODEL_EXPLAIN : model,
  });
  const checks = scoreCase(testCase, result);
  const costUsd = result.meta.costUsd ?? 0;
  spentUsd += costUsd;
  const row = {
    id: testCase.id, name: testCase.name, passed: Object.values(checks).every(Boolean),
    costUsd, latencyMs: result.meta.ms, checks, warnings: result.warnings,
  };
  rows.push(row);
  await writeFile(path.join(rawDirectory, `${testCase.id}.json`), JSON.stringify({ case: testCase, result, score: row }, null, 2));
  console.log(`${testCase.id} ${testCase.name}: ${row.passed ? 'PASS' : 'FAIL'} (${Object.values(checks).filter(Boolean).length}/${Object.keys(checks).length} checks, $${costUsd.toFixed(5)})`);
}

await writeFile(path.join(rawDirectory, 'summary.json'), JSON.stringify({ model, totalCostUsd: spentUsd, stoppedAtBudget, rows }, null, 2));
await writeFile(path.join(process.cwd(), 'docs', 'eval-case-results.md'), toMarkdown(model, runId, rows, spentUsd, stoppedAtBudget));
console.log(`Raw outputs: ${path.relative(process.cwd(), rawDirectory)}`);
console.log('Summary: docs/eval-case-results.md');

function scoreCase(testCase: EvalCase, result: AnalysisResult): Record<string, boolean> {
  const checks: Record<string, boolean> = {};
  const base = result.versions[0]?.terms;
  for (const expected of testCase.fields ?? []) {
    const actual = base?.[expected.field] as DealTerms[keyof DealTerms] | undefined;
    checks[`${expected.field}.status`] = actual?.status === expected.status;
    if ('value' in expected) checks[`${expected.field}.value`] = equal(expected.value, actual?.value);
    if (expected.arrayLength !== undefined) checks[`${expected.field}.arrayLength`] = Array.isArray(actual?.value) && actual.value.length === expected.arrayLength;
    if (expected.status === 'not_specified' || expected.status === 'unclear') {
      checks[`${expected.field}.noConfidentValue`] = actual?.status !== 'specified' || actual.value === null;
    }
  }
  if (testCase.noSubstantiveChange) {
    checks.noSubstantiveChange = !result.diffs.some((diff) => diff.toIndex > 0 && diff.items.length > 0)
      && result.unmapped.length === 0;
  }
  if (testCase.conflictField) checks.claimedBeforeConflict = result.findings.some((finding) => finding.id === 'R10' && finding.relatedFields.includes(testCase.conflictField!));
  if (testCase.unmappedContains) checks.unmappedPreserved = result.unmapped.some((item) => item.description.toLocaleLowerCase().includes(testCase.unmappedContains!.toLocaleLowerCase()));
  return checks;
}

function equal(expected: unknown, actual: unknown): boolean {
  if (typeof expected === 'object' && expected !== null && typeof actual === 'object' && actual !== null) {
    if (Array.isArray(expected) || Array.isArray(actual)) {
      return Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length
        && expected.every((entry, index) => equal(entry, actual[index]));
    }
    const actualRecord = actual as Record<string, unknown>;
    return Object.entries(expected).every(([key, value]) => Object.hasOwn(actualRecord, key) && equal(value, actualRecord[key]));
  }
  return expected === actual;
}

function toMarkdown(modelName: string, id: string, entries: typeof rows, cost: number, budgetStop: boolean): string {
  const lines = [
    '# Extraction edge-case evaluation', '',
    `Run: ${id}. Model: ${modelName}. Total reported API cost: $${cost.toFixed(5)}.${budgetStop ? ` Stopped at the configured $${maxCostUsd.toFixed(2)} limit.` : ''}`,
    'Synthetic fixtures only. These one-run cases are diagnostic, not evidence of production accuracy. E16 is covered by the no-API date unit tests.', '',
    '| Case | Check | Passed | Cost | Latency |', '|---|---|---:|---:|---:|',
  ];
  for (const row of entries) {
    for (const [name, passed] of Object.entries(row.checks)) lines.push(`| ${row.id} ${row.name} | ${name} | ${passed ? 'yes' : 'no'} | $${row.costUsd.toFixed(5)} | ${row.latencyMs} ms |`);
    if (row.warnings.length) lines.push(`| ${row.id} ${row.name} | warnings: ${row.warnings.join('; ').replaceAll('|', '\\|')} |  |  |  |`);
  }
  lines.push('', 'No LLM judge is used. Review all raw results and failures by hand.');
  return `${lines.join('\n')}\n`;
}
