import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildGraph, deserializeGraph } from '../GraphService';
import { flipCommaPerson, normalizeEntityKey, recordEntityAlias } from './entityAliases';

function doc(id: string, name: string): DocumentData {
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
    textContent: name,
    manualSummary: '',
    pagePreviews: [],
    entities: [{ name, type: 'Person' }],
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('entity aliases', () => {
  it('treats a comma-reversed person as the same name', () => {
    expect(flipCommaPerson('Vargas, Elena')).toBe('Elena Vargas');
    expect(flipCommaPerson('Harbor Foundation, Inc')).toBeNull();
    expect(normalizeEntityKey('Vargas, Elena')).toBe(normalizeEntityKey('Elena Vargas'));
  });

  it('collapses both labels into one node and keeps both documents', () => {
    const serialized = buildGraph([
      doc('letter-1', 'Elena Vargas'),
      doc('minutes-2', 'Vargas, Elena'),
    ], [], null);
    const graph = deserializeGraph(serialized);
    const labels = graph?.mapNodes((_id, attrs) => attrs.label) || [];
    expect(labels.filter((label) => /vargas/i.test(label || ''))).toEqual(['Elena Vargas']);
    const elena = graph?.findNode((_id, attrs) => attrs.label === 'Elena Vargas');
    expect(graph?.getNodeAttribute(elena!, 'evidenceDocIds')?.sort()).toEqual(['letter-1', 'minutes-2']);
    expect(graph?.getNodeAttribute(elena!, 'aliases')).toContain('Vargas, Elena');
  });

  it('records an explicit alias and folds that node into the canonical one', () => {
    const serialized = buildGraph([
      doc('letter-1', 'Elena Vargas'),
      doc('memo-2', 'E. Vargas'),
    ], [], null);
    const merged = recordEntityAlias(serialized, 'E. Vargas', 'Elena Vargas');
    const graph = deserializeGraph(merged);
    const labels = graph?.mapNodes((_id, attrs) => attrs.label) || [];
    expect(labels.filter((label) => /vargas/i.test(label || ''))).toEqual(['Elena Vargas']);
    expect(graph?.getNodeAttribute(graph.findNode((_id, attrs) => attrs.label === 'Elena Vargas')!, 'aliases')).toContain('E. Vargas');
  });
});
