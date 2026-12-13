import type { CaseLogic, DocumentData, ForensicWiki, RagChunk } from '../../types';
import type { SerializedGraphState } from '../GraphService';
import { buildGraph, deserializeGraph } from '../GraphService';
import { createLocalGraphStore, type LocalGraphSnapshot } from './localGraphStore';

export type VaultGraphMigration = {
  serialized: SerializedGraphState;
  created: boolean;
  snapshot: LocalGraphSnapshot;
};

/**
 * Load an existing vault into the local graph.
 * A graph that already has nodes is kept. An empty graph is built from document entities.
 */
export function migrateVaultGraph(
  documents: DocumentData[],
  serialized: SerializedGraphState | null,
  wikis: ForensicWiki[] = []
): VaultGraphMigration {
  const existing = deserializeGraph(serialized);
  const created = !existing || existing.order === 0;
  const next = created ? buildGraph(documents, wikis, serialized) : serialized!;
  const store = createLocalGraphStore(next);
  return { serialized: store.serialized(), created, snapshot: store.snapshot() };
}

export type VaultMirrorTables = {
  documents: Array<{ docId: string; title?: string; date?: string; status?: string; excerptPreview: string }>;
  ragEntries: Array<{ id: string; title?: string; category?: string; preview: string }>;
  vectorChunks: Array<{ id: string; chunkType?: string; preview: string }>;
  wikis: Array<{ id: string; name?: string; category?: string; valuation?: number; bioPreview: string }>;
  caseNotes: Array<{ id: string; kind?: string; preview: string }>;
  manualSignals: Array<{ id: string; category?: string; value?: string }>;
  informationBits: Array<{ id: string; bitType?: string; preview: string }>;
};

/** The same rows the graph library used to read from Neo4j, built from the open vault. */
export function vaultMirrorTables(
  documents: DocumentData[],
  ragChunks: RagChunk[] = [],
  wikis: ForensicWiki[] = [],
  caseLogic: CaseLogic | null = null
): VaultMirrorTables {
  return {
    documents: documents
      .filter((doc) => parseFloat(doc.size) !== 0)
      .map((doc) => ({
        docId: doc.id,
        title: doc.title,
        date: doc.date,
        status: doc.status,
        excerptPreview: (doc.textContent || '').slice(0, 240),
      })),
    ragEntries: ragChunks.map((chunk) => ({
      id: chunk.id,
      title: chunk.title,
      category: chunk.category,
      preview: (chunk.content || '').slice(0, 240),
    })),
    vectorChunks: [],
    wikis: wikis.map((wiki) => ({
      id: wiki.id,
      name: wiki.name,
      category: wiki.category,
      valuation: wiki.valuation,
      bioPreview: (wiki.bio || '').slice(0, 240),
    })),
    caseNotes: [
      caseLogic?.hypothesis?.trim() ? { id: 'hypothesis', kind: 'hypothesis', preview: caseLogic.hypothesis.slice(0, 240) } : null,
      caseLogic?.notes?.trim() ? { id: 'notes', kind: 'case-file', preview: caseLogic.notes.slice(0, 240) } : null,
    ].filter((note): note is { id: string; kind: string; preview: string } => note != null),
    manualSignals: documents.flatMap((doc) =>
      (doc.manualSignals || []).map((signal) => ({
        id: signal.id,
        category: signal.category,
        value: signal.value,
      }))
    ),
    informationBits: documents.flatMap((doc) =>
      (doc.infoFound || []).map((bit) => ({
        id: bit.id,
        bitType: bit.type,
        preview: (bit.text || '').slice(0, 240),
      }))
    ),
  };
}
