import type { DocumentData } from '../types';

export type VaultExcerpt = {
  docId: string;
  title: string;
  excerpt: string;
};

const EXCERPT_CHARS = 500;
const EXCERPT_LIMIT = 4;

/** Prefer documents whose text contains words from the question. */
export function selectVaultExcerpts(docs: DocumentData[], question: string): VaultExcerpt[] {
  const terms = question.toLowerCase().split(/\s+/).filter((term) => term.length > 2);
  return docs
    .map((doc, index) => {
      const body = [doc.textContent, doc.manualSummary].filter(Boolean).join('\n').trim();
      const text = [doc.title, body].filter(Boolean).join('\n');
      const haystack = text.toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      return { doc, index, body, text, score };
    })
    .filter((row) => row.body.length > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, EXCERPT_LIMIT)
    .map((row) => ({
      docId: row.doc.id,
      title: row.doc.title,
      excerpt: row.text.slice(0, EXCERPT_CHARS),
    }));
}

export function buildVaultAskPrompt(question: string, excerpts: VaultExcerpt[], graphLines: string[] = []): string {
  const sources = excerpts
    .map((excerpt) => `SOURCE ${excerpt.docId}\nTitle: ${excerpt.title}\n${excerpt.excerpt}`)
    .join('\n\n');
  return [
    'Answer using only the sources and local graph links below. Cite each claim with the source id in square brackets, for example [doc-id].',
    'If the sources do not contain the answer, say the vault does not contain it.',
    '',
    `Question: ${question.trim()}`,
    '',
    sources,
    ...(graphLines.length > 0 ? ['', 'Local graph:', ...graphLines] : []),
  ].join('\n');
}

export function citationsInAnswer(answer: string, excerpts: VaultExcerpt[]): VaultExcerpt[] {
  const found: VaultExcerpt[] = [];
  const seen = new Set<string>();
  for (const match of answer.matchAll(/\[([^\]]+)\]/g)) {
    const token = match[1].trim().toLowerCase();
    const hit = excerpts.find(
      (excerpt) => excerpt.docId.toLowerCase() === token || excerpt.title.toLowerCase() === token
    );
    if (hit && !seen.has(hit.docId)) {
      seen.add(hit.docId);
      found.push(hit);
    }
  }
  return found;
}

export async function askVaultWithChat(
  question: string,
  docs: DocumentData[],
  chat: (prompt: string) => Promise<string>,
  graphLines: string[] = []
): Promise<{ answer: string; citations: VaultExcerpt[]; prompt: string }> {
  const excerpts = selectVaultExcerpts(docs, question);
  const prompt = buildVaultAskPrompt(question, excerpts, graphLines);
  const answer = excerpts.length === 0 ? 'The vault does not contain extracted text yet.' : await chat(prompt);
  return { answer, citations: citationsInAnswer(answer, excerpts), prompt };
}
