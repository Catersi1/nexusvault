import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildGraph, deserializeGraph } from '../GraphService';
import { createLocalGraphStore } from './localGraphStore';
import { cooccurrenceSpan, indexOfWholeName } from './cooccurrence';

function doc(text: string, names: string[]): DocumentData {
  return {
    id: 'letter-1',
    title: 'Letter',
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: true,
    aiContext: '',
    manualContext: '',
    textContent: text,
    manualSummary: '',
    pagePreviews: [],
    entities: names.map((name) => ({ name, type: 'Person' as const })),
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('cooccurrenceSpan', () => {
  it('links names that share a sentence and keeps the exact text', () => {
    const text = 'Dr. Elena Vargas met Harbor Foundation counsel on Tuesday.';
    const span = cooccurrenceSpan(text, 'Elena Vargas', 'Harbor Foundation');
    expect(span?.evidence).toBe(text);
    expect(text.slice(span!.start, span!.end)).toBe(span?.evidence);
    expect(indexOfWholeName('Anniversary party for Ann', 'Ann')).toBeGreaterThan(-1);
    expect(indexOfWholeName('Anniversary', 'Ann')).toBe(-1);
  });

  it('does not link people who only share a long document', () => {
    const text = `Elena Vargas opened the hearing. ${'unrelated background. '.repeat(40)}John Smith arrived the next week.`;
    expect(cooccurrenceSpan(text, 'Elena Vargas', 'John Smith')).toBeNull();
    const graph = deserializeGraph(buildGraph([doc(text, ['Elena Vargas', 'John Smith'])], [], null));
    expect(graph?.hasNode('elena_vargas')).toBe(true);
    expect(graph?.hasNode('john_smith')).toBe(true);
    expect(graph?.hasDirectedEdge('elena_vargas', 'john_smith')).toBe(false);
  });

  it('records a near mention as a rule with the sentence as evidence', () => {
    const text = 'Elena Vargas and John Smith signed the same page.';
    const graph = deserializeGraph(buildGraph([doc(text, ['Elena Vargas', 'John Smith'])], [], null));
    const attrs = graph?.getEdgeAttributes('elena_vargas', 'john_smith');
    expect(attrs?.type).toBe('mentioned with');
    expect(attrs?.source).toBe('rule');
    expect(attrs?.evidence).toContain('Elena Vargas and John Smith');
    expect(text.includes(attrs?.evidence || 'missing')).toBe(true);
    const snapshot = createLocalGraphStore(buildGraph([doc(text, ['Elena Vargas', 'John Smith'])], [], null)).snapshot();
    expect(snapshot.edges[0]).toMatchObject({ provenance: 'rule', confidence: 0.6 });
    expect(text.includes(snapshot.edges[0].evidence || '')).toBe(true);
  });
});
