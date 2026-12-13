import { describe, expect, it, vi } from 'vitest';
import type { DocumentData } from '../types';
import { addFromAiRelations, buildGraph, deserializeGraph } from '../services/GraphService';
import { documentsForTypedRelations, extractTypedRelationsWithChat, parseTypedRelations } from './typedRelations';

function doc(id: string, text: string, entities: string[] = []): DocumentData {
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
    textContent: text,
    manualSummary: '',
    pagePreviews: [],
    entities: entities.map((name) => ({ name, type: 'Person' as const })),
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [],
    infoFound: [],
    manualFacts: [],
  };
}

describe('typed relations', () => {
  it('parses a fenced JSON array and ignores a source that matches its target', () => {
    const raw = '```json\n[{"source":"Elena Vargas","target":"Harbor Foundation","type":"employed_by","evidence":"signed the minutes"},{"source":"Elena Vargas","target":"Elena Vargas","type":"related"}]\n```';
    expect(parseTypedRelations(raw)).toEqual([
      { source: 'Elena Vargas', target: 'Harbor Foundation', type: 'employed_by', evidence: 'signed the minutes' },
    ]);
    expect(parseTypedRelations('no array here')).toEqual([]);
  });

  it('asks the local model only through the supplied chat function', async () => {
    const chat = vi.fn(async (prompt: string) => {
      expect(prompt).toContain('Harbor letter');
      expect(prompt).toContain('Elena Vargas');
      return '[{"source":"Elena Vargas","target":"Harbor Foundation","type":"member_of"}]';
    });
    const relations = await extractTypedRelationsWithChat(doc('Harbor letter', 'Elena Vargas chairs the board.', ['Elena Vargas']), chat);
    expect(relations[0].type).toBe('member_of');
    expect(chat).toHaveBeenCalledOnce();
  });

  it('prefers documents that already have entities and caps the batch', () => {
    const chosen = documentsForTypedRelations([
      doc('empty', ''),
      doc('plain', 'some text'),
      doc('rich', 'named text', ['Elena Vargas']),
      doc('also', 'more text', ['John Smith']),
      doc('third', 'third text', ['Ada']),
    ], 2);
    expect(chosen.map((item) => item.id)).toEqual(['rich', 'also']);
  });

  it('replaces a same-document co-occurrence link with the typed relation', () => {
    const serialized = buildGraph([doc('letter-1', 'Elena Vargas and Harbor Foundation.', ['Elena Vargas', 'Harbor Foundation'])], [], null);
    const graph = deserializeGraph(serialized);
    expect(graph).toBeTruthy();
    addFromAiRelations(graph!, [{ source: 'Elena Vargas', target: 'Harbor Foundation', type: 'employed_by', evidence: 'signed' }], 'letter-1');
    expect(graph!.getEdgeAttributes('elena_vargas', 'harbor_foundation').type).toBe('employed_by');
  });
});
