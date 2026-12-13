import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../types';
import { buildGraph, deserializeGraph } from './GraphService';

function doc(id: string, names: Array<[string, 'Person' | 'Org']>): DocumentData {
  return {
    id,
    title: id,
    date: '2024-03-12',
    size: '0.02 MB',
    type: 'application/pdf',
    status: 'complete',
    hasAiAnalysis: true,
    aiContext: '',
    manualContext: '',
    textContent: names.map(([name]) => name).join(' '),
    manualSummary: '',
    pagePreviews: [],
    entities: names.map(([name, type]) => ({ name, type })),
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('buildGraph', () => {
  it('stores entities, the source document, and a same-document link', () => {
    const serialized = buildGraph([
      doc('letter-1', [['Elena Vargas', 'Person'], ['Harbor Foundation', 'Org']]),
      doc('minutes-2', [['Elena Vargas', 'Person']]),
    ], [], null);
    const graph = deserializeGraph(serialized);
    expect(graph?.hasNode('elena_vargas')).toBe(true);
    expect(graph?.getNodeAttributes('elena_vargas').evidenceDocIds?.sort()).toEqual(['letter-1', 'minutes-2']);
    expect(graph?.getNodeAttributes('harbor_foundation').type).toBe('Org');
    expect(graph?.hasDirectedEdge('elena_vargas', 'harbor_foundation')).toBe(true);
    expect(graph?.getEdgeAttributes('elena_vargas', 'harbor_foundation').type).toBe('mentioned with');
  });
});
