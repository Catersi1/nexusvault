import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../../types';
import { buildGraph, deserializeGraph } from '../GraphService';
import { flipCommaPerson, normalizeEntityKey, recordEntityAlias, suggestCommaMerges, undoEntityAlias } from './entityAliases';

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
  it('suggests a comma reversal and does not treat initials or a different given name as the same person', () => {
    expect(flipCommaPerson('Vargas, Elena')).toBe('Elena Vargas');
    expect(flipCommaPerson('Harbor Foundation, Inc')).toBeNull();
    expect(normalizeEntityKey('J. Smith')).not.toBe(normalizeEntityKey('John Smith'));
    const suggestions = suggestCommaMerges(['Elena Vargas', 'Vargas, Elena', 'Ann Lee', 'Lee, Ann Marie', 'John Smith']);
    expect(suggestions.map((item) => item.alias)).toEqual(['Vargas, Elena']);
    expect(suggestions[0].canonical).toBe('Elena Vargas');
    expect(suggestions[0].source).toBe('rule');
  });

  it('keeps comma-reversed names apart until a person confirms the merge, and can undo it', () => {
    const serialized = buildGraph([
      doc('letter-1', 'Elena Vargas'),
      doc('minutes-2', 'Vargas, Elena'),
    ], [], null);
    const before = deserializeGraph(serialized);
    const labels = before?.mapNodes((_id, attrs) => attrs.label) || [];
    expect(labels.filter((label) => /vargas/i.test(label || '')).sort()).toEqual(['Elena Vargas', 'Vargas, Elena']);

    const merged = recordEntityAlias(serialized, 'Vargas, Elena', 'Elena Vargas');
    const graph = deserializeGraph(merged);
    const mergedLabels = graph?.mapNodes((_id, attrs) => attrs.label) || [];
    expect(mergedLabels.filter((label) => /vargas/i.test(label || ''))).toEqual(['Elena Vargas']);
    const elena = graph?.findNode((_id, attrs) => attrs.label === 'Elena Vargas');
    expect(graph?.getNodeAttribute(elena!, 'evidenceDocIds')?.sort()).toEqual(['letter-1', 'minutes-2']);
    expect(graph?.getNodeAttribute(elena!, 'aliasSource')).toBe('user');

    const undone = deserializeGraph(undoEntityAlias(merged, 'Vargas, Elena'));
    const restored = undone?.mapNodes((_id, attrs) => attrs.label).filter((label) => /vargas/i.test(label || '')).sort();
    expect(restored).toEqual(['Elena Vargas', 'Vargas, Elena']);
    const restoredElena = undone?.findNode((_id, attrs) => attrs.label === 'Elena Vargas');
    expect(undone?.getNodeAttribute(restoredElena!, 'evidenceDocIds')).toEqual(['letter-1']);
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
