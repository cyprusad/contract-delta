import {
  isFederalHoliday2026To2027,
  isWeekend,
  parseIsoDate,
  resolveDate,
} from './dates';
import { DAY_COUNTING_POLICY } from '@/config/dayCounting';
import type { DealTerms, Finding, TermDiff, Unmapped } from './types';
import type { AmendmentConflict } from './pipeline/applyAmendment';

export type RuleContext = { conflicts?: AmendmentConflict[]; unmapped?: Unmapped[] };
type Rule = (before: DealTerms, after: DealTerms, diffs: TermDiff[], context: RuleContext) => Finding | null;

export function runRules(before: DealTerms, after: DealTerms, diffs: TermDiff[], context: RuleContext = {}): Finding[] {
  return rules.map((rule) => rule(before, after, diffs, context)).filter((finding): finding is Finding => finding !== null);
}

const rules: Rule[] = [
  (_before, after) => {
    const dates = resolveKeyDates(after);
    if (!dates.effective || !dates.option || !dates.financing || !dates.closing) return null;
    if (!(dates.effective < dates.option && dates.option < dates.financing && dates.financing < dates.closing)) {
      return finding('R01', 'critical', 'Deadline ordering may be broken', ['effectiveDate', 'optionPeriod', 'financingApprovalDeadline', 'closingDate'], citationsFor(after, ['effectiveDate', 'optionPeriod', 'financingApprovalDeadline', 'closingDate']));
    }
    return null;
  },
  (_before, after) => {
    const dates = resolveKeyDates(after);
    if (!dates.option || !dates.closing || dates.option <= dates.closing) return null;
    return finding('R02', 'critical', 'Option period ends after closing', ['optionPeriod', 'closingDate'], citationsFor(after, ['optionPeriod', 'closingDate']));
  },
  (before, after) => {
    const dates = resolveKeyDates(after);
    if (!dates.closing || !dates.financing || dates.closing <= dates.financing) return null;
    const priorClose = resolveKeyDates(before).closing;
    if (priorClose && dates.closing <= priorClose) return null;
    return finding('R03', 'critical', 'Closing moved past the financing approval deadline', ['closingDate', 'financingApprovalDeadline'], citationsFor(after, ['closingDate', 'financingApprovalDeadline']));
  },
  (_before, after) => {
    const price = value(after.salesPriceCents);
    const cash = value(after.cashPortionCents);
    const financed = value(after.financedPortionCents);
    if (price === null || cash === null || financed === null || cash + financed === price) return null;
    return finding('R04', 'critical', 'Cash and financing do not equal the sales price', ['salesPriceCents', 'cashPortionCents', 'financedPortionCents'], citationsFor(after, ['salesPriceCents', 'cashPortionCents', 'financedPortionCents']));
  },
  (_before, after, diffs) => {
    if (!diffs.some((diff) => diff.fieldPath === 'salesPriceCents') || diffs.some((diff) => diff.fieldPath === 'financedPortionCents')) return null;
    return finding('R05', 'review', 'Sales price changed while financing stayed the same', ['salesPriceCents', 'financedPortionCents'], citationsFor(after, ['salesPriceCents', 'financedPortionCents']));
  },
  (_before, after) => {
    const closing = resolveKeyDates(after).closing;
    if (!closing || !isWeekend(closing) && !isFederalHoliday2026To2027(closing)) return null;
    return finding('R06', 'review', 'Closing date falls on a weekend or federal holiday', ['closingDate'], citationsFor(after, ['closingDate']));
  },
  (_before, after) => {
    const possession = after.possession;
    const closing = resolveKeyDates(after).closing;
    if (!closing || possession.value !== 'other' || !/before|prior to|earlier than/i.test(possession.raw ?? '') || /lease/i.test(possession.raw ?? '')) return null;
    return finding('R07', 'review', 'Possession may be before closing without a temporary lease reference', ['possession', 'closingDate'], [...possession.citations, ...after.closingDate.citations]);
  },
  (_before, after, diffs) => {
    const changed = diffs.filter((diff) => diff.fieldPath === 'sellerConcessionsCents' || diff.fieldPath === 'earnestMoneyCents');
    if (changed.length === 0) return null;
    return finding('R08', 'info', 'Earnest money or seller concessions changed', changed.map((item) => item.fieldPath), changed.flatMap((item) => item.citations));
  },
  (before, after, _diffs) => {
    const oldClose = resolveKeyDates(before).closing;
    const newClose = resolveKeyDates(after).closing;
    if (!oldClose || !newClose || oldClose === newClose) return null;
    const dayShift = dayDifference(oldClose, newClose);
    return {
      ...finding('R09', 'info', `Closing date moved ${dayShift > 0 ? 'later' : 'earlier'} by ${Math.abs(dayShift)} days`, ['closingDate'], citationsFor(after, ['closingDate'])),
    };
  },
  (_before, _after, _diffs, context) => {
    if (!(context.unmapped?.length || context.conflicts?.length)) return null;
    const citations = [
      ...(context.unmapped ?? []).map((item) => item.citation),
      ...(context.conflicts ?? []).map((item) => item.citation),
    ];
    const conflictFields = (context.conflicts ?? []).map((conflict) => conflict.fieldPath);
    const title = conflictFields.length > 0 ? 'Amendment assumes a different current value' : 'Amendment contains changes that need human review';
    const item = finding('R10', 'review', title, [...new Set(conflictFields)], citations);
    if (context.conflicts?.length) {
      const descriptions = context.conflicts.map((conflict) => `Claimed before: ${JSON.stringify(conflict.claimedBefore)}; extracted current value: ${JSON.stringify(conflict.actualBefore)}.`);
      item.suggestedAction = `Review the conflict details. ${descriptions.join(' ')}`;
    } else {
      item.suggestedAction = 'Review the unmapped amendment language and decide whether the schema needs a new field.';
    }
    return item;
  },
];

function resolveKeyDates(terms: DealTerms): { effective: string | null; option: string | null; financing: string | null; closing: string | null } {
  const effective = terms.effectiveDate.status === 'specified' ? terms.effectiveDate.value : null;
  const closingDate = terms.closingDate.status === 'specified' ? terms.closingDate.value : null;
  const closing = resolveDate(closingDate, { effectiveDate: effective }).iso;
  const option = resolveDate(terms.optionPeriod.status === 'specified' ? terms.optionPeriod.value : null, { effectiveDate: effective, closingDate: closing }).iso;
  const financing = resolveDate(terms.financingApprovalDeadline.status === 'specified' ? terms.financingApprovalDeadline.value : null, { effectiveDate: effective, closingDate: closing }).iso;
  return { effective: effective ?? null, option, financing, closing };
}

function value(term: { value: number | null; status: string }): number | null {
  return term.status === 'specified' ? term.value : null;
}

function finding(id: string, severity: Finding['severity'], title: string, relatedFields: Finding['relatedFields'], citations: Finding['citations']): Finding {
  return {
    id, severity, source: 'rule', title, plainLanguage: '',
    affectedParties: ['buyer', 'seller'], relatedFields, citations,
  };
}

function citationsFor(terms: DealTerms, fields: (keyof DealTerms)[]): Finding['citations'] {
  return fields.flatMap((field) => terms[field].citations);
}

function dayDifference(start: string, end: string): number {
  const from = Date.UTC(...dateParts(start));
  const to = Date.UTC(...dateParts(end));
  return Math.round((to - from) / 86_400_000);
}

function dateParts(iso: string): [number, number, number] {
  const parsed = parseIsoDate(iso);
  if (!parsed) throw new RangeError('Invalid ISO date');
  return [parsed.year, parsed.month - 1, parsed.day];
}

