import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { readPdf } from './readPdf';
import { toClauseText } from './toClauseText';
import type { SourceDocument } from './types';

export type PdfScenario = {
  id: string;
  /** Flattened page-text documents, in explicit corpus order. */
  documents: SourceDocument[];
  /** Matching filled AcroForm documents, in the same explicit order. */
  formDocuments: SourceDocument[];
  documentIds: string[];
  text: string[];
};

/** Load only documents listed in the generated synthetic corpus index. */
export async function loadPdfScenario(scenarioId: string): Promise<PdfScenario | null> {
  if (!/^[a-z0-9-]+$/.test(scenarioId)) return null;
  const corpusRoot = path.join(process.cwd(), 'docs/reference/trec/synthetic/corpus');
  try {
    const index = JSON.parse(await readFile(path.join(corpusRoot, 'index.json'), 'utf8')) as {
      cases: Array<{ id: string; documents: Array<{ id: string; file: string; acroformFile?: string }> }>;
    };
    const scenario = index.cases.find((item) => item.id === scenarioId);
    if (!scenario) return null;
    const documents: SourceDocument[] = [];
    const formDocuments: SourceDocument[] = [];
    const documentIds: string[] = [];
    for (const entry of scenario.documents) {
      if (path.basename(entry.file) !== entry.file) return null;
      const bytes = new Uint8Array(await readFile(path.join(corpusRoot, scenarioId, entry.file)));
      const textDocument = await readPdf(bytes, entry.file);
      textDocument.id = entry.id;
      documents.push(textDocument);
      documentIds.push(entry.id);
      const formFile = entry.acroformFile ?? entry.file;
      if (path.basename(formFile) !== formFile) return null;
      const formBytes = new Uint8Array(await readFile(path.join(corpusRoot, scenarioId, formFile)));
      const formDocument = await readPdf(formBytes, formFile);
      formDocument.id = entry.id;
      formDocuments.push(formDocument);
    }
    return { id: scenarioId, documents, formDocuments, documentIds, text: documents.map(toClauseText) };
  } catch {
    return null;
  }
}
