import type { SourceDocument } from './types';

/** Produce only text actually present in page content; AcroForm values are intentionally excluded. */
export function toClauseText(document: SourceDocument): string {
  return document.pages
    .filter((page) => page.blocks.length > 0)
    .map((page) => `Page ${page.n}\n${page.blocks.map((block) => block.text.trim()).filter(Boolean).join(' ')}`)
    .join('\n\n');
}
