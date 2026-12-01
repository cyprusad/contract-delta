import { parseDateTermExpression } from '../dates';
import { parseMoneyToCents } from '../money';
import type { Cited, DealTerms } from '../types';
import type { PdfField, Reading, SourceDocument, SourceRef } from './types';

type TermCitation = { clause: string; quote: string; verified: boolean; source: SourceRef };

const CONTRACT_FIELD_NAMES = {
  cashPortion: 'undefined_3',
  financedPortion: 'undefined_4',
  salesPrice: 'undefined_5',
  earnestMoney: 'as earnest money to',
  additionalEarnestMoney: 'earnest money of',
  optionFee: 'as earnest money to 2',
  optionPeriod: 'the Title Company and Buyers lenders Check one box only',
  closingDate: 'A The closing of the sale will be on or before',
  closingYear: '20',
  sellerConcessions: 'acknowledged by Seller and Buyers agreement to pay Seller 1',
  titleSeller: 'Sellers_2',
  titleBuyer: 'Buyers expense no later',
  hoaYes: '1Within',
  hoaNo: '2 Within',
} as const;
const AMENDMENT_FIELD_NAMES = {
  changePrice: '1 The Sales Price in Paragraph 3 of the contract is',
  amendmentSalesPrice: 'undefined_3',
  changeClosingDate: '3 The date in Paragraph 9 of the contract is changed to',
  amendmentClosingDate: 'date 5',
  amendmentClosingYear: '20_25',
  changeSellerConcessions: '4 The amount in Paragraph 12A(1)(b) of the contract is changed to',
  amendmentSellerConcessions: 'undefined_4',
} as const;

/** Exact form fields covered by verified mappings, including currently blank fields. */
export function mappedAcroFormFieldNames(document: SourceDocument): string[] {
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
  if (usableText(dateField) && usableText(yearField) && dateField.value && /^\d{4}$/.test(yearField.value.trim())) {
    const dateText = `${dateField.value.trim()} ${yearField.value.trim()}`;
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
    if (usableText(dateField) && usableText(yearField) && /^\d{4}$/.test(yearField.value.trim())) {
      const dateText = `${dateField.value.trim()} ${yearField.value.trim()}`;
      const parsed = parseDateTermExpression(dateText);
      if (parsed) {
        const cite = citation(document, dateField, dateText);
        terms.closingDate = cited(parsed, cite);
        sources.closingDate = [citation(document, dateSelector, 'selected').source!, cite.source!, citation(document, yearField, yearField.value).source!];
      } else warnings.push('TREC amendment selected a new closing date, but the date fields could not be parsed.');
    } else warnings.push('TREC amendment selected a new closing date, but its date or four-digit year is missing.');
  }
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
