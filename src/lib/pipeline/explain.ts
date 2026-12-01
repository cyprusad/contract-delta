import { z } from 'zod';
import type { Citation, DealTerms, Finding, TermDiff } from '@/lib/types';
import { callValidated, type LlmCall, type LlmUsage } from '@/lib/llm';
import { buildExplainPrompt, PROMPT_VERSION } from '@/lib/prompts';

const fieldPaths = [
  'effectiveDate', 'closingDate', 'possession', 'salesPriceCents', 'cashPortionCents',
  'financedPortionCents', 'earnestMoneyCents', 'optionFeeCents', 'sellerConcessionsCents',
  'optionPeriod', 'financingType', 'financingApprovalDeadline', 'repairCapCents',
  'titlePolicyPaidBy', 'surveyPaidBy', 'hasHoa', 'specialProvisions',
] as const satisfies readonly (keyof DealTerms)[];
const citationSchema = z.object({ clause: z.string(), quote: z.string().max(200) });
const explainSchema = z.object({
  findings: z.array(z.object({ id: z.string(), plainLanguage: z.string().min(1) })),
  extra: z.array(z.object({
    fieldPath: z.enum(fieldPaths),
    severity: z.enum(['critical', 'review', 'info']),
    title: z.string(),
    plainLanguage: z.string().min(1),
    affectedParties: z.array(z.enum(['buyer', 'seller', 'lender', 'title_company'])),
    citation: citationSchema,
  })).max(3),
});

export type ExplainResult = { findings: Finding[]; warnings: string[]; meta: { model: string; tokens: number; costUsd?: number; promptVersion: string } };

export async function explain(
  findings: Finding[],
  diffs: TermDiff[],
  llm: LlmCall,
  options: { model: string; maxTokens?: number },
): Promise<ExplainResult> {
  if (findings.length === 0 && diffs.length === 0) {
    return { findings: [], warnings: [], meta: { model: options.model, tokens: 0, promptVersion: PROMPT_VERSION } };
  }
  const result = await callValidated({
    system: 'You explain only the supplied rule findings and term changes. State verified facts directly and hedge only possible consequences. Never state a legal conclusion. Any added finding must cite an exact quote from a verified supplied diff and cannot be more severe than a rule finding about the same field. Return JSON only.',
    user: buildExplainPrompt(findings, diffs),
    model: options.model,
    maxTokens: options.maxTokens ?? 1400,
  }, explainSchema, llm);
  if (!result.ok) {
    return {
      findings: findings.map((item) => ({ ...item, plainLanguage: fallbackExplanation(item) })),
      warnings: [`Explanation step failed after ${result.attempts} attempts: ${result.error}`],
      meta: { model: result.model ?? options.model, tokens: usageTokens(result.usage), costUsd: result.usage?.costUsd, promptVersion: PROMPT_VERSION },
    };
  }

  const warnings: string[] = [];
  const explanations = new Map(result.data.findings.map((item) => [item.id, item.plainLanguage]));
  const completed = findings.map((item) => ({ ...item, plainLanguage: explanations.get(item.id) ?? fallbackExplanation(item) }));
  const extras: Finding[] = [];
  for (const [index, item] of result.data.extra.entries()) {
    const fieldCitations = diffs.filter((diff) => diff.fieldPath === item.fieldPath)
      .flatMap((diff) => diff.citations).filter((citation) => citation.verified);
    if (!citationMatches(item.citation, fieldCitations)) {
      warnings.push(`Dropped model finding without a verified diff citation for ${item.fieldPath}.`);
      continue;
    }
    extras.push({
      id: `M${String(index + 1).padStart(2, '0')}`,
      severity: cappedSeverity(item.severity, findings, item.fieldPath),
      source: 'model',
      title: item.title,
      plainLanguage: item.plainLanguage,
      affectedParties: item.affectedParties,
      relatedFields: [item.fieldPath],
      citations: [{ ...item.citation, verified: true }],
    });
  }

  return {
    findings: [...completed, ...extras],
    warnings,
    meta: { model: result.model ?? options.model, tokens: usageTokens(result.usage), costUsd: result.usage?.costUsd, promptVersion: PROMPT_VERSION },
  };
}

function citationMatches(candidate: { clause: string; quote: string }, citations: Citation[]): boolean {
  return citations.some((citation) => citation.clause === candidate.clause && citation.quote === candidate.quote);
}

function cappedSeverity(severity: Finding['severity'], findings: Finding[], fieldPath: keyof DealTerms): Finding['severity'] {
  const rank: Record<Finding['severity'], number> = { info: 0, review: 1, critical: 2 };
  const ruleRanks = findings.filter((finding) => finding.source === 'rule' && finding.relatedFields.includes(fieldPath)).map((finding) => rank[finding.severity]);
  const ruleMax = ruleRanks.length ? Math.min(...ruleRanks) : -1;
  return ruleMax < 0 || rank[severity] <= ruleMax ? severity : (['info', 'review', 'critical'] as const)[ruleMax];
}

function fallbackExplanation(item: Finding): string {
  return `This ${item.severity} finding may affect closing. Review the cited contract language and changed terms.`;
}

function usageTokens(usage?: LlmUsage): number {
  return (usage?.promptTokens ?? 0) + (usage?.completionTokens ?? 0);
}
