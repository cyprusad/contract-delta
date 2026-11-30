import { parseDateTermExpression, isIsoDate } from '@/lib/dates';
import { parseMoneyToCents } from '@/lib/money';
import type { Cited, Confidence, DealTerms, DateTerm } from '@/lib/types';
import type { AmendmentChange, AmendmentExtraction } from './extractAmendment';

export type AmendmentConflict = {
  fieldPath: keyof DealTerms;
  claimedBefore: unknown;
  actualBefore: unknown;
  citation: AmendmentChange['citation'];
};
export type ApplyAmendmentResult = { terms: DealTerms; conflicts: AmendmentConflict[]; warnings: string[] };

export function applyAmendment(base: DealTerms, extraction: AmendmentExtraction): ApplyAmendmentResult {
  const terms = structuredClone(base);
  const conflicts: AmendmentConflict[] = [];
  const warnings: string[] = [];

  for (const change of extraction.changes) {
    const current = terms[change.fieldPath] as Cited<unknown>;
    if (change.claimedBefore !== null && !claimedValueMatches(change.fieldPath, current.value, change.claimedBefore)) {
      conflicts.push({ fieldPath: change.fieldPath, claimedBefore: change.claimedBefore, actualBefore: current.value, citation: change.citation });
    }
    const applied = makeValue(change.fieldPath, change.after, change.citation, change.confidence, warnings);
    if (applied) setTerm(terms, change.fieldPath, applied);
  }

  return { terms, conflicts, warnings };
}

function claimedValueMatches(field: keyof DealTerms, actual: unknown, claimed: unknown): boolean {
  if (actual === null) return claimed === null;
  if (typeof actual === 'number') {
    const parsed = typeof claimed === 'number' ? claimed : typeof claimed === 'string' ? parseMoneyToCents(claimed) : null;
    return parsed === actual;
  }
  if (isDateField(field)) {
    const parsed = typeof claimed === 'string' ? parseDateTermExpression(claimed) : claimed;
    return JSON.stringify(normalizeDateTerm(parsed)) === JSON.stringify(normalizeDateTerm(actual));
  }
  return JSON.stringify(actual) === JSON.stringify(claimed);
}

function makeValue(
  field: keyof DealTerms,
  after: unknown,
  citation: AmendmentChange['citation'],
  confidence: Confidence,
  warnings: string[],
): Cited<unknown> | null {
  if (isMoneyField(field)) {
    const cents = typeof after === 'number' ? after : typeof after === 'string' ? parseMoneyToCents(after) : null;
    if (cents === null) return failedValue(after, citation, warnings, field);
    return { value: cents, raw: String(after), status: 'specified', confidence, citations: [citation] };
  }
  if (isDateField(field)) {
    const parsedDateTerm = isDateTerm(after) ? after : typeof after === 'string' ? parseDateTermExpression(after) : null;
    const dateTerm = normalizeDateTerm(parsedDateTerm) as DateTerm | null;
    if (dateTerm === null) return failedValue(after, citation, warnings, field);
    if (field === 'effectiveDate') {
      if (dateTerm.kind !== 'absolute' || !isIsoDate(dateTerm.iso)) return failedValue(after, citation, warnings, field);
      return { value: dateTerm.iso, raw: String(after), status: 'specified', confidence, citations: [citation] };
    }
    return { value: dateTerm, raw: String(after), status: 'specified', confidence, citations: [citation] };
  }
  return { value: after, raw: typeof after === 'string' ? after : JSON.stringify(after), status: 'specified', confidence, citations: [citation] };
}

function failedValue(after: unknown, citation: AmendmentChange['citation'], warnings: string[], field: keyof DealTerms): Cited<unknown> {
  warnings.push(`Could not parse amended value for ${field}; the original text and citation were retained.`);
  return { value: null, raw: typeof after === 'string' ? after : JSON.stringify(after), status: 'unclear', confidence: 'low', citations: [citation] };
}

function setTerm(terms: DealTerms, field: keyof DealTerms, value: Cited<unknown>): void {
  switch (field) {
    case 'effectiveDate': terms.effectiveDate = value as Cited<string>; return;
    case 'closingDate': terms.closingDate = value as Cited<DateTerm>; return;
    case 'possession': terms.possession = value as DealTerms['possession']; return;
    case 'salesPriceCents': terms.salesPriceCents = value as Cited<number>; return;
    case 'cashPortionCents': terms.cashPortionCents = value as Cited<number>; return;
    case 'financedPortionCents': terms.financedPortionCents = value as Cited<number>; return;
    case 'earnestMoneyCents': terms.earnestMoneyCents = value as Cited<number>; return;
    case 'optionFeeCents': terms.optionFeeCents = value as Cited<number>; return;
    case 'sellerConcessionsCents': terms.sellerConcessionsCents = value as Cited<number>; return;
    case 'optionPeriod': terms.optionPeriod = value as Cited<DateTerm>; return;
    case 'financingType': terms.financingType = value as DealTerms['financingType']; return;
    case 'financingApprovalDeadline': terms.financingApprovalDeadline = value as Cited<DateTerm>; return;
    case 'repairCapCents': terms.repairCapCents = value as Cited<number>; return;
    case 'titlePolicyPaidBy': terms.titlePolicyPaidBy = value as DealTerms['titlePolicyPaidBy']; return;
    case 'surveyPaidBy': terms.surveyPaidBy = value as DealTerms['surveyPaidBy']; return;
    case 'hasHoa': terms.hasHoa = value as Cited<boolean>; return;
    case 'specialProvisions': terms.specialProvisions = value as Cited<string[]>;
  }
}

function isMoneyField(field: keyof DealTerms): boolean {
  return field === 'salesPriceCents' || field === 'cashPortionCents' || field === 'financedPortionCents'
    || field === 'earnestMoneyCents' || field === 'optionFeeCents' || field === 'sellerConcessionsCents'
    || field === 'repairCapCents';
}

function isDateField(field: keyof DealTerms): boolean {
  return field === 'effectiveDate' || field === 'closingDate' || field === 'optionPeriod' || field === 'financingApprovalDeadline';
}

function isDateTerm(value: unknown): value is DateTerm {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return false;
  return (value as { kind: unknown }).kind === 'absolute' || (value as { kind: unknown }).kind === 'relative';
}

function normalizeDateTerm(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !('kind' in value) || !('anchorText' in value)) return value;
  const dateTerm = value as Record<string, unknown>;
  if (dateTerm.anchorText !== null) return value;
  const { anchorText: _anchorText, ...withoutAnchorText } = dateTerm;
  return withoutAnchorText;
}
