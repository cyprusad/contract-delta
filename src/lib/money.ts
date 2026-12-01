const MONEY_PATTERN = /^\s*\$?\s*((?:\d{1,3}(?:,\d{3})+|\d+))(?:\.(\d{1,2}))?\s*(?:dollars?)?\s*$/i;

/** Convert a written dollar amount to integer cents. This deliberately rejects ambiguous text. */
export function parseMoneyToCents(raw: string): number | null {
  // A single final period is common when the extracted value includes the
  // sentence-ending punctuation from its source clause.
  const match = MONEY_PATTERN.exec(raw.trim().replace(/\.$/, ''));
  if (!match) return null;

  const wholeDigits = match[1].replaceAll(',', '');
  const fractionalDigits = (match[2] ?? '').padEnd(2, '0');
  const cents = Number(wholeDigits) * 100 + Number(fractionalDigits || '0');
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatCents(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError('Money must be a safe integer number of cents');
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  const dollars = Math.floor(absolute / 100).toLocaleString('en-US');
  const remainder = String(absolute % 100).padStart(2, '0');
  return `${sign}$${dollars}.${remainder}`;
}
