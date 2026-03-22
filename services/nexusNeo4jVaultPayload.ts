/**
 * Build a JSON payload for POST /sync/nexus-vault on the Neo4j bridge.
 * Pushes vault documents, curated RAG (Case Logic), embedded RAG chunks (IndexedDB),
 * wikis, case logic notes, manual signals, info bits, and the serialized knowledge graph.
 */

import type { DocumentData, RagChunk, ForensicWiki, CaseLogic } from '../types';
import { deserializeGraph, getGraphData, type SerializedGraphState } from './GraphService';
import { VaultService } from './vaultService';

const DOC_EXCERPT = 6000;
const SUMMARY_CAP = 4000;
const RAG_CONTENT = 12000;
const VECTOR_TEXT = 6000;
const WIKI_BIO = 12000;
const MAX_VECTOR_CHUNKS = 4000;
const MAX_SIGNALS = 8000;
const MAX_INFO_BITS = 4000;

function slice(s: string | undefined | null, max: number): string {
  if (s == null) return '';
  return String(s).slice(0, max);
}

export type NexusVaultNeo4jPayload = {
  graph: {
    nodes: Array<{ id: string; label: string; type?: string; evidenceDocIds?: string[] }>;
    links: Array<{ source: string; target: string; type?: string; evidence?: string }>;
  };
  documents: Array<{
    docId: string;
    title: string;
    date: string;
    docType: string;
    status: string;
    excerpt: string;
    hasAiAnalysis: boolean;
    manualSummary: string;
    aiContext: string;
  }>;
  ragChunks: Array<{ id: string; title: string; category: string; content: string }>;
  vectorChunks: Array<{ id: string; text: string; docId: string; chunkType: string }>;
  wikis: Array<{
    wikiId: string;
    name: string;
    category: string;
    bio: string;
    valuation: number;
    supportingDocIds: string[];
  }>;
  /** Case Logic / synthesis text as Neo4j :NexusCaseNote nodes */
  caseNotes: Array<{ noteId: string; kind: string; text: string }>;
  manualSignals: Array<{
    signalKey: string;
    docId: string;
    category: string;
    value: string;
    trustScore: number | null;
    bias: string;
  }>;
  informationBits: Array<{
    bitKey: string;
    docId: string;
    text: string;
    bitType: string;
  }>;
};

export async function buildNexusVaultNeo4jPayload(
  documents: DocumentData[],
  ragChunks: RagChunk[],
  wikis: ForensicWiki[],
  caseLogic: CaseLogic,
  graphSerialized: SerializedGraphState | null
): Promise<NexusVaultNeo4jPayload> {
  const graph = deserializeGraph(graphSerialized);
  const gd = getGraphData(graph);
  const graphOut = {
    nodes: gd.nodes.map((n) => ({
      id: String(n.id),
      label: String(n.label ?? n.id),
      type: String(n.type ?? 'Other'),
      evidenceDocIds: Array.isArray(n.evidenceDocIds)
        ? (n.evidenceDocIds as string[]).map((x) => String(x).slice(0, 120)).slice(0, 50)
        : [],
    })),
    links: gd.links.map((l) => ({
      source: String(l.source),
      target: String(l.target),
      type: String(l.type ?? 'related'),
      evidence: l.evidence != null ? String(l.evidence).slice(0, 500) : '',
    })),
  };

  const documentsOut = documents.map((d) => ({
    docId: slice(d.id, 120),
    title: slice(d.title, 500),
    date: slice(d.date, 120),
    docType: slice(d.type, 120),
    status: d.status,
    excerpt: slice(d.textContent, DOC_EXCERPT),
    hasAiAnalysis: !!d.hasAiAnalysis,
    manualSummary: slice(d.manualSummary, SUMMARY_CAP),
    aiContext: slice(d.aiContext, SUMMARY_CAP),
  }));

  const ragOut = ragChunks.map((r) => ({
    id: slice(r.id, 120),
    title: slice(r.title, 300),
    category: slice(r.category, 120),
    content: slice(r.content, RAG_CONTENT),
  }));

  let vectorRows: NexusVaultNeo4jPayload['vectorChunks'] = [];
  try {
    const stored = await VaultService.getRagChunks();
    vectorRows = stored.slice(0, MAX_VECTOR_CHUNKS).map((c) => ({
      id: slice(c.id, 120),
      text: slice(c.text, VECTOR_TEXT),
      docId: slice(c.metadata?.docId, 120),
      chunkType: slice(c.metadata?.type || 'text', 40),
    }));
  } catch {
    vectorRows = [];
  }

  const wikisOut = wikis.map((w) => ({
    wikiId: slice(w.id, 120),
    name: slice(w.name, 400),
    category: slice(w.category, 120),
    bio: slice(w.bio, WIKI_BIO),
    valuation: typeof w.valuation === 'number' ? w.valuation : 0,
    supportingDocIds: (w.supportingDocIds || []).map((id) => slice(id, 120)).slice(0, 100),
  }));

  const manualSignals: NexusVaultNeo4jPayload['manualSignals'] = [];
  for (const doc of documents) {
    const docId = slice(doc.id, 120);
    for (const sig of doc.manualSignals || []) {
      if (manualSignals.length >= MAX_SIGNALS) break;
      const signalKey = `${docId}:${slice(sig.id, 80)}`;
      manualSignals.push({
        signalKey,
        docId,
        category: slice(sig.category, 80),
        value: slice(sig.value, 500),
        trustScore: typeof sig.trustScore === 'number' ? sig.trustScore : null,
        bias: slice(sig.bias, 300),
      });
    }
    if (manualSignals.length >= MAX_SIGNALS) break;
  }

  const informationBits: NexusVaultNeo4jPayload['informationBits'] = [];
  for (const doc of documents) {
    const docId = slice(doc.id, 120);
    for (const bit of doc.infoFound || []) {
      if (informationBits.length >= MAX_INFO_BITS) break;
      informationBits.push({
        bitKey: `${docId}:${slice(bit.id, 80)}`,
        docId,
        text: slice(bit.text, 2000),
        bitType: slice(bit.type, 40),
      });
    }
    if (informationBits.length >= MAX_INFO_BITS) break;
  }

  const caseNotes: Array<{ noteId: string; kind: string; text: string }> = [];
  const hyp = (caseLogic.hypothesis || '').trim();
  if (hyp) caseNotes.push({ noteId: 'case-hypothesis', kind: 'hypothesis', text: slice(hyp, 8000) });
  const aiH = (caseLogic.aiHypothesis || '').trim();
  if (aiH) caseNotes.push({ noteId: 'case-aiHypothesis', kind: 'aiHypothesis', text: slice(aiH, 8000) });
  (caseLogic.facts || []).forEach((f, i) => {
    const t = (f || '').trim();
    if (t) caseNotes.push({ noteId: `case-fact-${i}`, kind: 'fact', text: slice(t, 2000) });
  });
  (caseLogic.actors || []).forEach((a, i) => {
    const t = (a || '').trim();
    if (t) caseNotes.push({ noteId: `case-actor-${i}`, kind: 'actor', text: slice(t, 500) });
  });

  return {
    graph: graphOut,
    documents: documentsOut,
    ragChunks: ragOut,
    vectorChunks: vectorRows,
    wikis: wikisOut,
    caseNotes,
    manualSignals,
    informationBits,
  };
}
