import type { SourceDocument } from './types';

/** Produce only text actually present in page content; AcroForm values are intentionally excluded. */
export function toClauseText(document: SourceDocument): string {
  return document.pages
    .filter((page) => page.blocks.length > 0)
    .map((page) => `Page ${page.n}\n${layoutLines(page.blocks)}`)
    .join('\n\n');
}

/** Restore visual reading order so flattened field appearances sit beside their printed labels. */
function layoutLines(blocks: SourceDocument['pages'][number]['blocks']): string {
  const ordered = [...blocks].filter((block) => block.text.trim()).sort((a, b) =>
    b.bbox.y - a.bbox.y || a.bbox.x - b.bbox.x,
  );
  const lines: Array<{ y: number; items: typeof ordered }> = [];
  for (const block of ordered) {
    const line = lines.find((candidate) => Math.abs(candidate.y - block.bbox.y) <= 3.5);
    if (line) line.items.push(block);
    else lines.push({ y: block.bbox.y, items: [block] });
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) => line.items.sort((a, b) => a.bbox.x - b.bbox.x).map((item) => item.text.trim()).join(' '))
    .filter(Boolean)
    .join('\n');
}
