import { z, type ZodType } from 'zod';
import { parseDateTermExpression } from '@/lib/dates';
import { parseMoneyToCents } from '@/lib/money';
import type { Cited, Confidence, DealTerms, DateTerm } from '@/lib/types';
import { callValidated, type LlmCall, type LlmUsage } from '@/lib/llm';
import { buildSectionPrompt, PROMPT_VERSION, SHARED_SYSTEM_PROMPT, type ExtractionSection } from '@/lib/prompts';
import { normalizeDocument, type Clause } from './normalize';

type RawCitation = { clause: string; quote: string };
type RawCited<T> = Omit<Cited<T>, 'citations'> & { citations: RawCitation[] };

const rawCitationSchema = z.object({ clause: z.string().min(1), quote: z.string().min(1).max(200) });

function citedSchema<T extends ZodType>(value: T) {
  const schema = z.object({
    value: value.nullable(),
    raw: z.string().nullable(),
    status: z.enum(['specified', 'not_specified', 'unclear']),
    confidence: z.enum(['high', 'medium', 'low']),
    citations: z.array(rawCitationSchema),
  });
  return schema.superRefine((entry, context) => {
    const candidate = entry as unknown as { value: unknown | null; status: 'specified' | 'not_specified' | 'unclear'; citations: RawCitation[] };
    if (candidate.status === 'specified' && (candidate.value === null || candidate.citations.length === 0)) {
      context.addIssue({ code: 'custom', message: 'Specified values need a value and at least one citation.' });
    }
    if (candidate.status === 'not_specified' && candidate.value !== null) {
      context.addIssue({ code: 'custom', message: 'not_specified values must be null.' });
    }
  });
}

const rawText = citedSchema(z.string());
const schemas = {
  A: z.object({
    effectiveDate: rawText,
    closingDate: rawText,
    possession: citedSchema(z.enum(['at_closing', 'temporary_lease', 'other'])),
  }),
  B: z.object({
    salesPriceCents: rawText,
    cashPortionCents: rawText,
    financedPortionCents: rawText,
    earnestMoneyCents: rawText,
    optionFeeCents: rawText,
    sellerConcessionsCents: rawText,
  }),
  C: z.object({
    financingType: citedSchema(z.enum(['cash', 'conventional', 'fha', 'va', 'other'])),
    financingApprovalDeadline: rawText,
  }),
  D: z.object({ optionPeriod: rawText, repairCapCents: rawText }),
  E: z.object({
    titlePolicyPaidBy: citedSchema(z.enum(['buyer', 'seller', 'split', 'other'])),
    surveyPaidBy: citedSchema(z.enum(['buyer', 'seller', 'split', 'other'])),
    hasHoa: citedSchema(z.boolean()),
    specialProvisions: citedSchema(z.array(z.string())),
  }),
} as const;

export type ExtractTermsOptions = { model: string; maxTokens?: number };
export type ExtractTermsResult = {
  terms: DealTerms;
  warnings: string[];
  meta: { model: string; tokens: number; costUsd?: number; promptVersion: string };
};

export async function extractTerms(
  document: string,
  llm: LlmCall,
  options: ExtractTermsOptions,
): Promise<ExtractTermsResult> {
  const clauses = normalizeDocument(document);
  const sections: ExtractionSection[] = ['A', 'B', 'C', 'D', 'E'];
  const results = await Promise.all(sections.map(async (section) => {
    const schema: ZodType<unknown> = schemas[section];
    const result = await callValidated<unknown>({
      system: SHARED_SYSTEM_PROMPT,
      user: buildSectionPrompt(section, clauses),
      model: options.model,
      maxTokens: options.maxTokens ?? 1800,
    }, schemas[section], llm);
    return { section, result };
  }));

  const terms = emptyTerms();
  const warnings: string[] = [];
  const usages: LlmUsage[] = [];
  let actualModel = options.model;
  for (const { section, result } of results) {
    if (result.model) actualModel = result.model;
    if (result.usage) usages.push(result.usage);
    if (!result.ok) {
      warnings.push(`Extraction section ${section} failed after ${result.attempts} attempts: ${result.error}`);
      markSectionUnclear(terms, section);
      continue;
    }
    mergeSection(terms, section, result.data as Record<string, RawCited<unknown>>, clauses, warnings);
  }

  const usage = sumUsage(usages);
  return {
    terms,
    warnings,
    meta: { model: actualModel, tokens: usage.promptTokens + usage.completionTokens, costUsd: usage.costUsd, promptVersion: PROMPT_VERSION },
  };
}

function emptyTerms(): DealTerms {
  return {
    effectiveDate: absent(), closingDate: absent(), possession: absent(),
    salesPriceCents: absent(), cashPortionCents: absent(), financedPortionCents: absent(),
    earnestMoneyCents: absent(), optionFeeCents: absent(), sellerConcessionsCents: absent(),
    optionPeriod: absent(), financingType: absent(), financingApprovalDeadline: absent(),
    repairCapCents: absent(), titlePolicyPaidBy: absent(), surveyPaidBy: absent(),
    hasHoa: absent(), specialProvisions: absent(),
  };
}

function absent<T>(): Cited<T> {
  return { value: null, raw: null, status: 'not_specified', confidence: 'low', citations: [] };
}

function mergeSection(
  terms: DealTerms,
  section: ExtractionSection,
  data: Record<string, RawCited<unknown>>,
  clauses: Clause[],
  warnings: string[],
): void {
  switch (section) {
    case 'A':
      terms.effectiveDate = convertStringDate(data.effectiveDate, clauses, warnings, 'effectiveDate');
      terms.closingDate = convertDateTerm(data.closingDate, clauses, warnings, 'closingDate');
      terms.possession = verify(data.possession as RawCited<NonNullable<DealTerms['possession']['value']>>, clauses, warnings);
      return;
    case 'B':
      terms.salesPriceCents = convertMoney(data.salesPriceCents, clauses, warnings, 'salesPriceCents');
      terms.cashPortionCents = convertMoney(data.cashPortionCents, clauses, warnings, 'cashPortionCents');
      terms.financedPortionCents = convertMoney(data.financedPortionCents, clauses, warnings, 'financedPortionCents');
      terms.earnestMoneyCents = convertMoney(data.earnestMoneyCents, clauses, warnings, 'earnestMoneyCents');
      terms.optionFeeCents = convertMoney(data.optionFeeCents, clauses, warnings, 'optionFeeCents');
      terms.sellerConcessionsCents = convertMoney(data.sellerConcessionsCents, clauses, warnings, 'sellerConcessionsCents');
      return;
    case 'C':
      terms.financingType = verify(data.financingType as RawCited<NonNullable<DealTerms['financingType']['value']>>, clauses, warnings);
      terms.financingApprovalDeadline = convertDateTerm(data.financingApprovalDeadline, clauses, warnings, 'financingApprovalDeadline');
      return;
    case 'D':
      terms.optionPeriod = convertDateTerm(data.optionPeriod, clauses, warnings, 'optionPeriod');
      terms.repairCapCents = convertMoney(data.repairCapCents, clauses, warnings, 'repairCapCents');
      return;
    case 'E':
      terms.titlePolicyPaidBy = verify(data.titlePolicyPaidBy as RawCited<NonNullable<DealTerms['titlePolicyPaidBy']['value']>>, clauses, warnings);
      terms.surveyPaidBy = verify(data.surveyPaidBy as RawCited<NonNullable<DealTerms['surveyPaidBy']['value']>>, clauses, warnings);
      terms.hasHoa = verify(data.hasHoa as RawCited<boolean>, clauses, warnings);
      terms.specialProvisions = verify(data.specialProvisions as RawCited<string[]>, clauses, warnings);
  }
}

function convertStringDate(entry: unknown, clauses: Clause[], warnings: string[], field: string): Cited<string> {
  const parsed = convertDateTerm(entry, clauses, warnings, field);
  if (parsed.status === 'not_specified') return { ...parsed, value: null };
  if (parsed.value?.kind !== 'absolute') return { ...parsed, value: null, status: 'unclear', confidence: 'low' };
  return { ...parsed, value: parsed.value.iso };
}

function convertDateTerm(entry: unknown, clauses: Clause[], warnings: string[], field: string): Cited<DateTerm> {
  const normalized = verify(entry as RawCited<string>, clauses, warnings);
  if (normalized.status === 'not_specified') return { ...normalized, value: null };
  const source = normalized.raw ?? normalized.value ?? '';
  let value: DateTerm | null = null;
  try { value = parseDateTermExpression(source); } catch { value = null; }
  if (value === null) {
    warnings.push(`Could not parse ${field} date expression; original text and citations were retained.`);
    return { ...normalized, value: null, status: 'unclear', confidence: 'low' };
  }
  return { ...normalized, value, ...(normalized.status === 'unclear' ? { confidence: 'low' as const } : {}) };
}

function convertMoney(entry: unknown, clauses: Clause[], warnings: string[], field: string): Cited<number> {
  const normalized = verify(entry as RawCited<string>, clauses, warnings);
  if (normalized.status === 'not_specified') return { ...normalized, value: null };
  const source = normalized.raw ?? normalized.value ?? '';
  const cents = parseMoneyToCents(source);
  if (cents === null) {
    warnings.push(`Could not parse ${field} money expression; original text and citations were retained.`);
    return { ...normalized, value: null, status: 'unclear', confidence: 'low' };
  }
  return { ...normalized, value: cents, ...(normalized.status === 'unclear' ? { confidence: 'low' as const } : {}) };
}

function verify<T>(entry: RawCited<T>, clauses: Clause[], warnings: string[]): Cited<T> {
  const citations = entry.citations.map((citation) => {
    const clause = clauses.find((candidate) => candidate.id === citation.clause);
    const verified = clause !== undefined && normalizeQuote(`${clause.heading}\n${clause.text}`).includes(normalizeQuote(citation.quote));
    if (!verified) warnings.push(`Unverified citation for clause ${citation.clause}.`);
    return { ...citation, verified };
  });
  const confidence: Confidence = citations.some((citation) => !citation.verified) ? lowerConfidence(entry.confidence) : entry.confidence;
  return { ...entry, citations, confidence };
}

export function normalizeQuote(text: string): string {
  return text.toLocaleLowerCase('en-US')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function lowerConfidence(value: Confidence): Confidence {
  return value === 'high' ? 'medium' : 'low';
}

function markSectionUnclear(terms: DealTerms, section: ExtractionSection): void {
  const fields = section === 'A' ? ['effectiveDate', 'closingDate', 'possession']
    : section === 'B' ? ['salesPriceCents', 'cashPortionCents', 'financedPortionCents', 'earnestMoneyCents', 'optionFeeCents', 'sellerConcessionsCents']
      : section === 'C' ? ['financingType', 'financingApprovalDeadline']
        : section === 'D' ? ['optionPeriod', 'repairCapCents']
          : ['titlePolicyPaidBy', 'surveyPaidBy', 'hasHoa', 'specialProvisions'];
  for (const field of fields) {
    const term = terms[field as keyof DealTerms] as Cited<unknown>;
    term.status = 'unclear';
    term.confidence = 'low';
  }
}

function sumUsage(usages: LlmUsage[]): { promptTokens: number; completionTokens: number; costUsd?: number } {
  const totals = usages.reduce<{ promptTokens: number; completionTokens: number; costUsd: number }>((result, usage) => ({
    promptTokens: result.promptTokens + (usage.promptTokens ?? 0),
    completionTokens: result.completionTokens + (usage.completionTokens ?? 0),
    costUsd: result.costUsd + (usage.costUsd ?? 0),
  }), { promptTokens: 0, completionTokens: 0, costUsd: 0 });
  return { ...totals, costUsd: totals.costUsd || undefined };
}
