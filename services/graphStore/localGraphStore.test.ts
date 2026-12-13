import { describe, expect, it } from 'vitest';
import type { DocumentData, ForensicWiki } from '../../types';
import type { SerializedGraphState } from '../GraphService';
import { buildGraph } from '../GraphService';
import { createLocalGraphStore } from './localGraphStore';
import { migrateVaultGraph, vaultMirrorTables } from './migrateVaultGraph';

function doc(id: string, names: string[], text = 'Elena Vargas met Harbor Foundation.'): DocumentData {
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
    entities: names.map((name) => ({ name, type: name.includes(' ') ? 'Org' as const : 'Person' as const })),
    locations: [],
    timeline: [],
    hotWords: [],
    manualSignals: [{ id: 'sig-1', category: 'Person', value: 'Elena Vargas', bias: 'Neutral' }],
    infoFound: [{ id: 'bit-1', text: 'Signed the minutes.', type: 'Quote', timestamp: '2024-03-12' }],
    manualFacts: [],
  };
}

describe('local graph store', () => {
  it('searches labels and walks a same-document link without a database server', () => {
    const serialized = buildGraph([doc('letter-1', ['Elena Vargas', 'Harbor Foundation'])], [], null);
    const store = createLocalGraphStore(serialized);
    expect(store.kind).toBe('local');
    expect(store.search('harbor').map((node) => node.label)).toEqual(['Harbor Foundation']);
    expect(store.neighbors('elena_vargas').map((edge) => edge.type)).toEqual(['mentioned with']);
    expect(store.shortestPath('Elena', 'Harbor').map((node) => node.label)).toEqual(['Elena Vargas', 'Harbor Foundation']);
  });

  it('round-trips the snapshot back into a store', () => {
    const serialized = buildGraph([doc('letter-1', ['Elena Vargas', 'Harbor Foundation'])], [], null);
    const store = createLocalGraphStore(serialized);
    const again = createLocalGraphStore(store.serialized());
    expect(again.snapshot().nodes.map((node) => node.label).sort()).toEqual(['Elena Vargas', 'Harbor Foundation']);
  });
});

describe('migrateVaultGraph', () => {
  it('builds a graph from vault entities when the saved graph is empty', () => {
    const migrated = migrateVaultGraph([doc('letter-1', ['Elena Vargas', 'Harbor Foundation'])], null);
    expect(migrated.created).toBe(true);
    expect(migrated.snapshot.nodes.map((node) => node.id).sort()).toEqual(['elena_vargas', 'harbor_foundation']);
    expect(migrated.snapshot.edges[0].type).toBe('mentioned with');
  });

  it('keeps an existing serialized graph instead of rebuilding it', () => {
    const documents = [doc('letter-1', ['Elena Vargas', 'Harbor Foundation'])];
    const existing = buildGraph(documents, [], null);
    const migrated = migrateVaultGraph(documents, existing as SerializedGraphState);
    expect(migrated.created).toBe(false);
    expect(migrated.snapshot.nodes).toHaveLength(2);
  });

  it('fills the graph-library tables from the vault, including the case file', () => {
    const tables = vaultMirrorTables(
      [doc('letter-1', ['Elena Vargas'])],
      [{ id: 'rag-1', title: 'Theory', content: 'The chair signed.', category: 'case' }],
      [{ id: 'wiki-1', name: 'Elena Vargas', category: 'Person', bio: 'Chair.', valuation: 10, keySignals: [], supportingDocIds: [], relationships: [], politicalLean: 'None' } as ForensicWiki],
      { hypothesis: 'The letter names the chair.', aiHypothesis: '', facts: [], actors: [], notes: 'Check the signature page.' }
    );
    expect(tables.documents[0].docId).toBe('letter-1');
    expect(tables.ragEntries[0].title).toBe('Theory');
    expect(tables.caseNotes.map((note) => note.kind)).toEqual(['hypothesis', 'case-file']);
    expect(tables.manualSignals[0].value).toBe('Elena Vargas');
    expect(tables.informationBits[0].preview).toContain('minutes');
  });
});
