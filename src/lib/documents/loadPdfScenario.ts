import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { readPdf } from './readPdf';
import { toClauseText } from './toClauseText';
import type { SourceDocument } from './types';

export type PdfScenario = {
  id: string;
  documents: SourceDocument[];
  text: string[];
};

/** Load only documents listed in the generated synthetic corpus index. */
export async function loadPdfScenario(scenarioId: string): Promise<PdfScenario | null> {
  if (!/^[a-z0-9-]+$/.test(scenarioId)) return null;
  const corpusRoot = path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus');
  try {
    const index = JSON.parse(await readFile(path.join(corpusRoot, 'index.json'), 'utf8')) as {
      cases: Array<{ id: string; documents: Array<{ id: string; file: string }> }>;
    };
    const scenario = index.cases.find((item) => item.id === scenarioId);
    if (!scenario) return null;
    const documents: SourceDocument[] = [];
    for (const entry of scenario.documents) {
      if (path.basename(entry.file) !== entry.file) return null;
      const bytes = new Uint8Array(await readFile(path.join(corpusRoot, scenarioId, entry.file)));
      documents.push(await readPdf(bytes, entry.file));
    }
    return { id: scenarioId, documents, text: documents.map(toClauseText) };
  } catch {
    return null;
  }
}
