export type Clause = { id: string; heading: string; text: string };

const CLAUSE_MARKER = /^\s*(?:(\d+)([A-Za-z]?)|([A-Z]))\.\s+(.+?)\s*$/;

export function normalizeDocument(raw: string): Clause[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const clauses: Clause[] = [];
  let current: { id: string; heading: string; lines: string[] } | null = null;
  let parentClauseId: string | null = null;

  for (const line of lines) {
    const marker = CLAUSE_MARKER.exec(line);
    if (marker) {
      if (current) clauses.push(toClause(current));
      if (marker[1]) parentClauseId = `${marker[1]}${marker[2]}`;
      const id = marker[1] ? parentClauseId ?? 'document' : parentClauseId ? `${parentClauseId}${marker[3]}` : marker[3] ?? 'document';
      current = { id, heading: marker[4].trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      current = { id: 'document', heading: 'Document', lines: [line] };
    }
  }

  if (current) clauses.push(toClause(current));
  if (clauses.length > 0) return clauses;
  return [{ id: 'document', heading: 'Document', text: raw.trim() }];
}

export function formatClauses(clauses: Clause[]): string {
  return clauses.map(({ id, heading, text }) => `[clause ${id}] ${heading}\n${text}`).join('\n\n');
}

function toClause(clause: { id: string; heading: string; lines: string[] }): Clause {
  return { id: clause.id, heading: clause.heading, text: clause.lines.join('\n').trim() };
}
