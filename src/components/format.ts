import type { DateTerm, DealTerms } from '@/lib/types';

const moneyFields = new Set<keyof DealTerms>([
  'salesPriceCents', 'cashPortionCents', 'financedPortionCents', 'earnestMoneyCents',
  'optionFeeCents', 'sellerConcessionsCents', 'repairCapCents',
]);

export function termLabel(field: string): string {
  return field.replace(/([A-Z])/g, ' $1').replace(/^./, (letter) => letter.toUpperCase());
}

export function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined) return 'Not specified';
  if (moneyFields.has(field as keyof DealTerms) && typeof value === 'number') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value / 100);
  }
  if (typeof value === 'object' && value !== null && 'kind' in value) {
    const dateTerm = value as DateTerm;
    if (dateTerm.kind === 'absolute') return formatDate(dateTerm.iso);
    const unit = dateTerm.dayType === 'business' ? 'business days' : 'calendar days';
    const anchor = dateTerm.anchor === 'effective_date' ? 'the effective date'
      : dateTerm.anchor === 'closing_date' ? 'the closing date' : dateTerm.anchorText ?? 'the stated date';
    return `${dateTerm.days} ${unit} ${dateTerm.direction} ${anchor}`;
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return formatDate(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None';
  return String(value).replaceAll('_', ' ');
}

export function formatDate(iso: string): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  }).format(date);
}
