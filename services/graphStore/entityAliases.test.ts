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

  it('applies a comma reversal automatically, records that a rule did it, and does not reapply after undo', () => {
    const serialized = buildGraph([
      doc('letter-1', 'Elena Vargas'),
      doc('minutes-2', 'Vargas, Elena'),
      doc('memo-3', 'J. Smith'),
      doc('memo-4', 'John Smith'),
      doc('memo-5', 'Ann Lee'),
      doc('memo-6', 'Lee, Ann Marie'),
    ], [], null);
    const graph = deserializeGraph(serialized);
    const labels = graph?.mapNodes((_id, attrs) => attrs.label) || [];
    expect(labels.filter((label) => /vargas/i.test(label || ''))).toEqual(['Elena Vargas']);
    const elena = graph?.findNode((_id, attrs) => attrs.label === 'Elena Vargas');
    expect(graph?.getNodeAttribute(elena!, 'evidenceDocIds')?.sort()).toEqual(['letter-1', 'minutes-2']);
    expect(graph?.getNodeAttribute(elena!, 'aliasSource')).toBe('rule');
    expect(graph?.getNodeAttribute(elena!, 'aliasConfidence')).toBe(0.72);
    expect(labels.filter((label) => /smith/i.test(label || '')).sort()).toEqual(['J. Smith', 'John Smith']);
    expect(labels.filter((label) => /lee|ann/i.test(label || '')).sort()).toEqual(['Ann Lee', 'Lee, Ann Marie']);

    const undone = undoEntityAlias(serialized, 'Vargas, Elena');
    const restored = deserializeGraph(undone);
    expect(restored?.mapNodes((_id, attrs) => attrs.label).filter((label) => /vargas/i.test(label || '')).sort()).toEqual(['Elena Vargas', 'Vargas, Elena']);
    const again = buildGraph([
      doc('letter-1', 'Elena Vargas'),
      doc('minutes-2', 'Vargas, Elena'),
    ], [], undone);
    const kept = deserializeGraph(again)?.mapNodes((_id, attrs) => attrs.label).filter((label) => /vargas/i.test(label || '')).sort();
    expect(kept).toEqual(['Elena Vargas', 'Vargas, Elena']);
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
