import { parseDateTermExpression } from '../dates';
import { parseMoneyToCents } from '../money';
import type { Cited, DealTerms } from '../types';
import type { PdfField, Reading, SourceDocument, SourceRef } from './types';
import { TREC_20_19_2026_05_04 } from './mappings/trec-20-19-2026-05-04';
import { TREC_39_11_2026_05_04 } from './mappings/trec-39-11-2026-05-04';

type TermCitation = { clause: string; quote: string; verified: boolean; source: SourceRef };

const CONTRACT_FIELD_NAMES = TREC_20_19_2026_05_04.fields;
const AMENDMENT_FIELD_NAMES = TREC_39_11_2026_05_04.fields;

function hasVerifiedMapping(document: SourceDocument): boolean {
  return document.formId === TREC_20_19_2026_05_04.formId && document.formVersion === TREC_20_19_2026_05_04.formVersion
    || document.formId === TREC_39_11_2026_05_04.formId && document.formVersion === TREC_39_11_2026_05_04.formVersion;
}

/** Exact form fields covered by verified mappings, including currently blank fields. */
export function mappedAcroFormFieldNames(document: SourceDocument): string[] {
  if (!hasVerifiedMapping(document)) return [];
  const fields = document.formId === '20-19'
    ? Object.values(CONTRACT_FIELD_NAMES)
    : document.formId === '39-11'
      ? Object.values(AMENDMENT_FIELD_NAMES)
      : [];
  const present = new Set(document.fields.map((field) => field.name));
  return [...new Set(fields.filter((fieldName) => present.has(fieldName)))];
}

/** Map only fields with label/position verification in the P2.1 inventory. */
export function mapAcroForm(document: SourceDocument): Reading {
  const terms: Partial<DealTerms> = {};
  const sources: Reading['sources'] = {};
  const warnings: string[] = [...document.warnings];
  if (!hasVerifiedMapping(document)) {
    return { terms, sources, warnings: [...warnings, `No verified field mapping is available for TREC ${document.formId} revision ${document.formVersion ?? 'unknown'}.`] };
  }
  if (document.formId === '39-11') {
    mapAmendment(document, terms, sources, warnings);
    return { terms, sources, warnings };
  }
  if (document.formId !== '20-19') {
    return { terms, sources, warnings: [...warnings, `No verified AcroForm mapping is available for TREC ${document.formId}.`] };
  }

  const byName = new Map(document.fields.map((field) => [field.name, field]));
  for (const [term, fieldName] of [
    ['cashPortionCents', CONTRACT_FIELD_NAMES.cashPortion],
    ['financedPortionCents', CONTRACT_FIELD_NAMES.financedPortion],
    ['salesPriceCents', CONTRACT_FIELD_NAMES.salesPrice],
  ] as const) {
    const field = byName.get(fieldName);
    if (!usableText(field)) continue;
    const cents = parseMoneyToCents(field.value);
    if (cents === null) continue;
    const cite = citation(document, field, field.value);
    terms[term] = cited(cents, cite);
    sources[term] = [cite.source!];
  }

  const earnestFields: Array<{ field: PdfField & { type: 'text'; value: string }; cents: number }> = [];
  for (const fieldName of [CONTRACT_FIELD_NAMES.earnestMoney, CONTRACT_FIELD_NAMES.additionalEarnestMoney]) {
    const field = byName.get(fieldName);
    if (!usableText(field) || !field.value) continue;
    const cents = parseMoneyToCents(field.value);
    if (cents !== null) earnestFields.push({ field, cents });
  }
  if (earnestFields.length) {
    const citations = earnestFields.map(({ field }) => citation(document, field, field.value));
    const total = earnestFields.reduce((sum, item) => sum + item.cents, 0);
    terms.earnestMoneyCents = { value: total, raw: citations.map((item) => item.quote).join(' + '), status: 'specified', confidence: 'high', citations };
    sources.earnestMoneyCents = citations.map((item) => item.source!);
  }
  mapMoneyField(byName.get(CONTRACT_FIELD_NAMES.optionFee), 'optionFeeCents', terms, sources, document);
  mapMoneyField(byName.get(CONTRACT_FIELD_NAMES.sellerConcessions), 'sellerConcessionsCents', terms, sources, document);

  const optionField = byName.get(CONTRACT_FIELD_NAMES.optionPeriod);
  if (usableText(optionField) && /^\d+$/.test(optionField.value.trim())) {
    const raw = `${optionField.value.trim()} calendar days after the Effective Date`;
    const optionPeriod = parseDateTermExpression(raw);
    if (optionPeriod?.kind === 'relative') {
      const cite = citation(document, optionField, raw);
      cite.source!.label = 'Option period deadline';
      terms.optionPeriod = cited(optionPeriod, cite);
      sources.optionPeriod = [cite.source!];
    }
  }

  const dateField = byName.get(CONTRACT_FIELD_NAMES.closingDate);
  const yearField = byName.get(CONTRACT_FIELD_NAMES.closingYear);
  const closingYear = trecYear(yearField);
  if (usableText(dateField) && dateField.value && usableText(yearField) && closingYear) {
    const dateText = `${dateField.value.trim()} ${closingYear}`;
    const dateTerm = parseDateTermExpression(dateText);
    if (dateTerm) {
      const cite = citation(document, dateField, dateText);
      cite.source!.label = 'Closing date';
      terms.closingDate = cited(dateTerm, cite);
      sources.closingDate = [cite.source!, citation(document, yearField, yearField.value).source!];
    } else {
      warnings.push('The filled closing date fields could not be parsed as a complete date.');
    }
  }

  const titleSeller = byName.get(CONTRACT_FIELD_NAMES.titleSeller);
  const titleBuyer = byName.get(CONTRACT_FIELD_NAMES.titleBuyer);
  if (isChecked(titleSeller) && isChecked(titleBuyer)) {
    warnings.push('Both title-policy payer choices are checked; left the payer unclear.');
  } else if (isChecked(titleSeller) || isChecked(titleBuyer)) {
    const field = (isChecked(titleSeller) ? titleSeller : titleBuyer)!;
    const value = isChecked(titleSeller) ? 'seller' : 'buyer';
    const cite = citation(document, field, value);
    terms.titlePolicyPaidBy = cited(value, cite);
    sources.titlePolicyPaidBy = [cite.source!];
  }

  const hoaYes = byName.get(CONTRACT_FIELD_NAMES.hoaYes);
  const hoaNo = byName.get(CONTRACT_FIELD_NAMES.hoaNo);
  if (isChecked(hoaYes) && isChecked(hoaNo)) {
    warnings.push('Both HOA membership choices are checked; left HOA status unclear.');
  } else if (isChecked(hoaYes) || isChecked(hoaNo)) {
    const field = (isChecked(hoaYes) ? hoaYes : hoaNo)!;
    const value = isChecked(hoaYes);
    const cite = citation(document, field, value ? 'Yes' : 'No');
    terms.hasHoa = cited(value, cite);
    sources.hasHoa = [cite.source!];
  }
  return { terms, sources, warnings };
}

function mapAmendment(
  document: SourceDocument,
  terms: Partial<DealTerms>,
  sources: Reading['sources'],
  warnings: string[],
): void {
  const byName = new Map(document.fields.map((field) => [field.name, field]));
  const moneyChecks = [
    [AMENDMENT_FIELD_NAMES.changePrice, AMENDMENT_FIELD_NAMES.amendmentSalesPrice, 'salesPriceCents'],
    [AMENDMENT_FIELD_NAMES.changeSellerConcessions, AMENDMENT_FIELD_NAMES.amendmentSellerConcessions, 'sellerConcessionsCents'],
  ] as const;
  for (const [checkboxName, fieldName, term] of moneyChecks) {
    const selector = byName.get(checkboxName);
    if (selector?.type !== 'checkbox' || selector.value !== true) continue;
    const field = byName.get(fieldName);
    if (!usableText(field)) {
      warnings.push(`TREC amendment selected ${term}, but its amount is blank or unreadable.`);
      continue;
    }
    const cents = parseMoneyToCents(field.value);
    if (cents === null) {
      warnings.push(`TREC amendment selected ${term}, but its amount is blank or unreadable.`);
      continue;
    }
    const cite = citation(document, field, field.value);
    terms[term] = cited(cents, cite);
    sources[term] = [citation(document, selector, 'selected').source!, cite.source!];
  }

  const dateSelector = byName.get(AMENDMENT_FIELD_NAMES.changeClosingDate);
  if (dateSelector?.type === 'checkbox' && dateSelector.value === true) {
    const dateField = byName.get(AMENDMENT_FIELD_NAMES.amendmentClosingDate);
    const yearField = byName.get(AMENDMENT_FIELD_NAMES.amendmentClosingYear);
    const amendmentYear = trecYear(yearField);
    if (usableText(dateField) && dateField.value && usableText(yearField) && amendmentYear) {
      const dateText = `${dateField.value.trim()} ${amendmentYear}`;
      const parsed = parseDateTermExpression(dateText);
      if (parsed) {
        const cite = citation(document, dateField, dateText);
        terms.closingDate = cited(parsed, cite);
        sources.closingDate = [citation(document, dateSelector, 'selected').source!, cite.source!, citation(document, yearField, yearField.value).source!];
      } else warnings.push('TREC amendment selected a new closing date, but the date fields could not be parsed.');
    } else warnings.push('TREC amendment selected a new closing date, but its date or four-digit year is missing.');
  }
}

/** TREC date widgets contain the digits after a printed, static "20". */
function trecYear(field?: PdfField): string | null {
  if (!usableText(field)) return null;
  const value = field.value.trim();
  if (/^\d{4}$/.test(value)) return value;
  if (/^\d{2}$/.test(value)) return `20${value}`;
  return null;
}

function usableText(field?: PdfField): field is PdfField & { type: 'text'; value: string } {
  return field?.type === 'text' && typeof field.value === 'string';
}

function isChecked(field?: PdfField): boolean {
  return field?.type === 'checkbox' && field.value === true;
}

function mapMoneyField(
  field: PdfField | undefined,
  term: 'optionFeeCents' | 'sellerConcessionsCents',
  terms: Partial<DealTerms>,
  sources: Reading['sources'],
  document: SourceDocument,
): void {
  if (!usableText(field) || !field.value) return;
  const cents = parseMoneyToCents(field.value);
  if (cents === null) return;
  const cite = citation(document, field, field.value);
  terms[term] = cited(cents, cite);
  sources[term] = [cite.source!];
}

function citation(document: SourceDocument, field: PdfField, quote: string) {
  const source: SourceRef = {
    documentId: document.id, page: field.bbox.page, method: 'acroform', fieldName: field.name,
    label: field.name, bbox: field.bbox,
  };
  return { clause: field.name, quote, verified: false, source };
}

function cited<T>(value: T, cite: TermCitation): Cited<T> {
  return { value, raw: cite.quote, status: 'specified', confidence: 'high', citations: [cite] };
}
