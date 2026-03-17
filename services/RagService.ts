/**
 * Offline RAG for LM Studio: embeddings via @xenova/transformers (Xenova/all-MiniLM-L6-v2),
 * chunk + embed + store in IndexedDB, retrieve by cosine similarity. Browser-only.
 */

import type { DocumentData, CaseLogic, ForensicWiki, RagVectorChunk, RagVectorChunkMetadata } from '../types';
import { VaultService } from './vaultService';

const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';
const CHUNK_MIN = 2000;
const CHUNK_MAX = 4000;

let embedder: ((text: string | string[], opts?: { pooling?: string; normalize?: boolean }) => Promise<{ data: Float32Array; dims: number[] }>) | null = null;

/** Cosine similarity between two vectors (0–1). */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom <= 0 ? 0 : Math.max(0, Math.min(1, dot / denom));
}

/** Split text into chunks of ~CHUNK_MIN–CHUNK_MAX chars, breaking on sentence/paragraph. */
export function chunkText(
  text: string,
  minChars: number = CHUNK_MIN,
  maxChars: number = CHUNK_MAX
): string[] {
  const trimmed = (text || '').replace(/\s+/g, ' ').trim();
  if (!trimmed.length) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < trimmed.length) {
    let end = Math.min(start + maxChars, trimmed.length);
    if (end < trimmed.length) {
      const searchStart = Math.max(start, end - 400);
      const nextSentence = trimmed.slice(searchStart).match(/[.!?]\s+|\.\.\.\s+|\n\n+/);
      if (nextSentence && nextSentence.index !== undefined) {
        end = searchStart + nextSentence.index + nextSentence[0].length;
      } else {
        const lastSpace = trimmed.lastIndexOf(' ', end);
        if (lastSpace > start) end = lastSpace + 1;
      }
    }
    const chunk = trimmed.slice(start, end).trim();
    if (chunk.length >= minChars || start + maxChars >= trimmed.length) {
      chunks.push(chunk);
    }
    start = end;
  }
  return chunks;
}

export type EmbedProgressCallback = (phase: 'loading' | 'embedding', progress: number) => void;

async function getEmbedder(onProgress?: EmbedProgressCallback): Promise<typeof embedder extends null ? never : NonNullable<typeof embedder>> {
  if (embedder) return embedder as NonNullable<typeof embedder>;
  onProgress?.('loading', 0);
  const env = await import('@xenova/transformers').catch(() => null);
  if (!env?.pipeline) throw new Error('@xenova/transformers not available');
  onProgress?.('loading', 50);
  const pipe = await env.pipeline('feature-extraction', EMBED_MODEL, {
    revision: 'main',
    quantized: true,
  });
  onProgress?.('loading', 100);
  embedder = (async (text: string | string[], opts?: { pooling?: string; normalize?: boolean }) => {
    const out = await pipe(text, { pooling: 'mean', normalize: true, ...opts });
    if (out && typeof out.data !== 'undefined') return { data: out.data as Float32Array, dims: (out as { dims?: number[] }).dims || [0] };
    if (out && typeof (out as { tolist?: () => number[][] }).tolist === 'function') {
      const list = (out as { tolist: () => number[][] }).tolist();
      const flat = list.flat();
      return { data: new Float32Array(flat), dims: [list.length, list[0]?.length ?? 0] };
    }
    throw new Error('Unexpected embedder output');
  }) as typeof embedder;
  return embedder as NonNullable<typeof embedder>;
}

/** Embed a single text and return vector as number[]. */
export async function embedText(text: string, onProgress?: EmbedProgressCallback): Promise<number[]> {
  const pipe = await getEmbedder(onProgress);
  const out = await pipe(text, { pooling: 'mean', normalize: true });
  return Array.from(out.data);
}

export interface ChunkSource {
  text: string;
  metadata: RagVectorChunkMetadata;
}

/** Build chunk sources from vault: aiContext, textContent, manualSummary, signals, wikis, timeline, hypothesis. */
export function buildChunksFromVault(
  documents: DocumentData[],
  wikis: ForensicWiki[],
  caseLogic: CaseLogic | null
): ChunkSource[] {
  const sources: ChunkSource[] = [];

  for (const doc of documents || []) {
    const docId = doc.id;
    if (doc.aiContext?.trim()) {
      for (const chunk of chunkText(doc.aiContext)) {
        sources.push({ text: chunk, metadata: { docId, type: 'text', importance: 1 } });
      }
    }
    const fullText = [doc.textContent || '', doc.manualSummary || ''].filter(Boolean).join('\n\n');
    if (fullText.trim()) {
      for (const chunk of chunkText(fullText)) {
        sources.push({ text: chunk, metadata: { docId, type: 'text' } });
      }
    }
    for (const s of doc.manualSignals || []) {
      if (!s.value?.trim()) continue;
      const signalText = [s.value, s.bias, s.forensicRole].filter(Boolean).join(' — ');
      if (signalText.length < 50) continue;
      sources.push({ text: signalText, metadata: { docId, type: 'signal' } });
    }
    for (const e of doc.timeline || []) {
      const eventText = `${e.date || ''} ${e.event || ''}`.trim();
      if (!eventText) continue;
      sources.push({
        text: eventText,
        metadata: { docId, type: 'event', importance: e.importance === 'critical' ? 1 : undefined },
      });
    }
  }

  for (const w of wikis || []) {
    if (w.bio?.trim()) {
      for (const chunk of chunkText(w.bio)) {
        sources.push({ text: chunk, metadata: { type: 'wiki' } });
      }
    }
    for (const k of w.keySignals || []) {
      if (k?.trim()) sources.push({ text: k.trim(), metadata: { type: 'wiki' } });
    }
  }

  if (caseLogic?.hypothesis?.trim()) {
    for (const chunk of chunkText(caseLogic.hypothesis)) {
      sources.push({ text: chunk, metadata: { type: 'hypothesis' } });
    }
  }
  if (caseLogic?.aiHypothesis?.trim()) {
    for (const chunk of chunkText(caseLogic.aiHypothesis)) {
      sources.push({ text: chunk, metadata: { type: 'hypothesis' } });
    }
  }

  return sources;
}

/** Embed all chunk sources and store in vault. onProgress(phase, 0–100). */
export async function embedAndStoreChunks(
  sources: ChunkSource[],
  onProgress?: EmbedProgressCallback
): Promise<number> {
  const pipe = await getEmbedder((phase, p) => onProgress?.(phase, p));
  await VaultService.clearRagChunks();
  const total = sources.length;
  let done = 0;
  const batchSize = 8;
  for (let i = 0; i < sources.length; i += batchSize) {
    const batch = sources.slice(i, i + batchSize);
    const texts = batch.map((b) => b.text);
    const out = await pipe(texts, { pooling: 'mean', normalize: true });
    const dims = (out as { dims?: number[] }).dims;
    const size = dims?.[0] ?? batch.length;
    const dim = dims?.[1] ?? (out.data.length / (size || 1));
    for (let j = 0; j < batch.length; j++) {
      const start = j * dim;
      const vec = Array.from(out.data.slice(start, start + dim));
      const chunk: RagVectorChunk = {
        id: `rag-${Date.now()}-${i + j}`,
        vector: vec,
        text: batch[j].text,
        metadata: batch[j].metadata,
      };
      await VaultService.addRagChunk(chunk);
    }
    done += batch.length;
    onProgress?.('embedding', total ? Math.round((done / total) * 100) : 100);
  }
  return done;
}

export interface RagRetrieveResult {
  chunks: RagVectorChunk[];
  contextString: string;
}

/** Embed query, retrieve top-k by cosine similarity, return chunks and a context string for the prompt. */
export async function retrieve(
  query: string,
  k: number,
  onProgress?: EmbedProgressCallback
): Promise<RagRetrieveResult> {
  const all = await VaultService.getRagChunks();
  if (all.length === 0) return { chunks: [], contextString: '' };
  const queryVec = await embedText(query, onProgress);
  const scored = all.map((c) => ({ chunk: c, score: cosineSimilarity(c.vector, queryVec) }));
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, k).map((s) => s.chunk);
  const contextString = top
    .map((c) => `[${c.metadata.type}${c.metadata.docId ? ` doc:${c.metadata.docId}` : ''}]\n${c.text}`)
    .join('\n\n---\n\n');
  return { chunks: top, contextString };
}
