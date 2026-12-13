import { describe, expect, it, vi } from 'vitest';
import type { DocumentData } from '../types';
import { askVaultWithChat, citationsInAnswer, groundVaultAnswer, selectVaultExcerpts } from './vaultAsk';

function doc(id: string, title: string, text: string): DocumentData {
  return {
    id,
    title,
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: false,
    aiContext: '',
    manualContext: '',
    textContent: text,
    manualSummary: '',
    pagePreviews: [],
    entities: [],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

const docs = [
  doc('letter-1', 'Harbor letter', 'Elena Vargas signed the Harbor Foundation minutes.'),
  doc('other-2', 'Grocery list', 'Buy paper and ink.'),
];

describe('vault ask', () => {
  it('puts the matching document first and cites only a real source id', async () => {
    const excerpts = selectVaultExcerpts(docs, 'Who signed for Harbor?');
    expect(excerpts[0].docId).toBe('letter-1');
    expect(citationsInAnswer('Vargas signed [letter-1]. Also [made-up].', excerpts).map((item) => item.docId)).toEqual(['letter-1']);

    const chat = vi.fn(async (prompt: string) => {
      expect(prompt).toContain('SOURCE letter-1');
      expect(prompt).toContain('Who signed for Harbor?');
      return 'Elena Vargas signed the minutes [letter-1].';
    });
    const result = await askVaultWithChat('Who signed for Harbor?', docs, chat);
    expect(result.citations.map((item) => item.title)).toEqual(['Harbor letter']);
    expect(chat).toHaveBeenCalledOnce();
  });

  it('includes local graph lines in the prompt', async () => {
    const chat = vi.fn(async (prompt: string) => {
      expect(prompt).toContain('Local graph:');
      expect(prompt).toContain('Harbor Foundation (mentioned with)');
      return 'Elena Vargas is linked [letter-1].';
    });
    await askVaultWithChat('Who is Elena?', docs, chat, ['Elena Vargas: Harbor Foundation (mentioned with)']);
    expect(chat).toHaveBeenCalledOnce();
  });

  it('says when an answer is not grounded in the cited text', () => {
    const excerpts = selectVaultExcerpts(docs, 'Harbor');
    const uncited = groundVaultAnswer('Elena definitely forged the minutes.', excerpts);
    expect(uncited.missingEvidence).toBe(true);
    expect(uncited.answer).toMatch(/does not contain a cited passage/);
    expect(uncited.citations).toEqual([]);

    const invented = groundVaultAnswer('She wrote "forged the seal" [letter-1].', excerpts);
    expect(invented.missingEvidence).toBe(true);
    expect(invented.answer).toMatch(/not found in the cited vault text/);

    const cited = groundVaultAnswer('Elena Vargas signed the minutes [letter-1].', excerpts);
    expect(cited.missingEvidence).toBe(false);
    expect(cited.citations.map((item) => item.docId)).toEqual(['letter-1']);
    const source = `${docs[0].title}\n${docs[0].textContent}`;
    expect(source.includes(cited.citations[0].excerpt)).toBe(true);
  });

  it('does not call the model when the vault has no text', async () => {
    const chat = vi.fn(async () => 'unused');
    const result = await askVaultWithChat('Anything?', [doc('empty', 'Blank', '')], chat);
    expect(result.answer).toMatch(/does not contain/);
    expect(chat).not.toHaveBeenCalled();
  });
});
