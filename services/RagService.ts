/**
 * RAG embeddings: either in-browser @xenova/transformers (MiniLM) or LM Studio OpenAI /v1/embeddings.
 * Chunks stored in IndexedDB; retrieve by cosine similarity.
 */

import type { DocumentData, CaseLogic, ForensicWiki, RagVectorChunk, RagVectorChunkMetadata } from '../types';
import { VaultService } from './vaultService';
import { configureTransformersEnv, getTransformersPipelineOptions } from './transformersEnvSetup';
import { getEffectiveLmStudioBaseUrl } from './nexusLocalApi';
import { getRagEmbeddingBackend, getRagLmStudioEmbedModelId, type RagEmbeddingBackend } from './ragEmbeddingConfig';

const EMBED_MODEL = 'Xenova/all-MiniLM-L6-v2';
const CHUNK_MIN = 2000;
const CHUNK_MAX = 4000;

/** When /models/* returns SPA index.html, Transformers.js throws JSON parse errors — explain for users. */
function humanizeXenovaLoadError(raw: string): string {
  if (/Unexpected token|DOCTYPE|not valid JSON/i.test(raw)) {
    return [
      'Model loader received HTML instead of JSON (usually missing files under /models/ or wrong local path).',
      'Fix: Settings → Offline Xenova — either allow Hub downloads (uncheck “Local only”) or mirror Xenova/all-MiniLM-L6-v2 into ~/Downloads/xenova/.',
      `Detail: ${raw.slice(0, 180)}${raw.length > 180 ? '…' : ''}`,
    ].join(' ');
  }
  return raw;
}

function humanizeLmEmbeddingError(raw: string): string {
  if (/Unexpected token|DOCTYPE|not valid JSON/i.test(raw)) {
    return [
      'LM Studio returned HTML instead of JSON — is Local Server running on your API URL?',
      'Use Settings → Local API (e.g. http://127.0.0.1:1234/v1) and load an embedding model in LM Studio.',
      `Detail: ${raw.slice(0, 120)}${raw.length > 120 ? '…' : ''}`,
    ].join(' ');
  }
  return raw;
}

/** OpenAI-compatible POST /v1/embeddings (LM Studio). */
async function embedTextsLmStudio(inputs: string[]): Promise<number[][]> {
  const base = getEffectiveLmStudioBaseUrl().replace(/\/$/, '');
  if (!base) throw new Error('LM Studio API URL not set. Settings → Local API URL (e.g. http://127.0.0.1:1234/v1).');
  const url = `${base}/embeddings`;
  const modelId = getRagLmStudioEmbedModelId();
  const body: { input: string | string[]; model?: string } = {
    input: inputs.length === 1 ? inputs[0]! : inputs,
  };
  if (modelId) body.model = modelId;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(300_000),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const viaProxy = url.includes('/lmstudio/');
    const hint = viaProxy
      ? ' (Requests use the Vite proxy → 127.0.0.1:1234. If LM Studio runs on another port, set Local API URL in Settings to that full URL, e.g. http://127.0.0.1:1235/v1.)'
      : '';
    throw new Error(
      `Cannot reach LM Studio embeddings (${url}). Is the server running? ${msg}${hint}`
    );
  }

  const text = await res.text();
  let json: { data?: Array<{ embedding?: number[]; index?: number }>; error?: { message?: string } };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    throw new Error(humanizeLmEmbeddingError(text.slice(0, 500)));
  }
  if (!res.ok) {
    const errMsg = json?.error?.message || text.slice(0, 240);
    throw new Error(`LM Studio embeddings HTTP ${res.status}: ${errMsg}`);
  }
  const data = json.data;
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('LM Studio embeddings: empty response. Load an embedding model in LM Studio.');
  }
  const sorted = [...data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const vectors = sorted.map((d) => d.embedding);
  if (vectors.some((v) => !Array.isArray(v) || v.length === 0)) {
    throw new Error('LM Studio embeddings: invalid vectors in response.');
  }
  return vectors as number[][];
}

let embedder: ((text: string | string[], opts?: { pooling?: string; normalize?: boolean }) => Promise<{ data: Float32Array; dims: number[] }>) | null = null;

/** RAG embedding pipeline ↔ Xenova / Transformers.js */
export type RagXenovaStatus = 'idle' | 'loading' | 'ready' | 'error';

let ragXenovaLoadStatus: RagXenovaStatus = 'idle';
let ragXenovaLastError: string | null = null;
let ragXenovaLastVectorDims: number | null = null;

export interface RagXenovaConnectionSnapshot {
  backend: RagEmbeddingBackend;
  status: RagXenovaStatus;
  lastError: string | null;
  embedModel: string;
  hasEmbedderCached: boolean;
  lastVectorDims: number | null;
  /** Effective LM Studio API base when backend is lmstudio */
  lmStudioEmbeddingsUrl?: string;
}

function setRagXenovaLoadState(status: RagXenovaStatus, err: string | null = null): void {
  ragXenovaLoadStatus = status;
  ragXenovaLastError = err;
}

/** Current RAG embedding backend state (for Settings UI). */
export function getRagXenovaConnectionSnapshot(): RagXenovaConnectionSnapshot {
  const backend = getRagEmbeddingBackend();
  if (backend === 'lmstudio') {
    const base = getEffectiveLmStudioBaseUrl().replace(/\/$/, '');
    return {
      backend: 'lmstudio',
      status: ragXenovaLoadStatus,
      lastError: ragXenovaLastError,
      embedModel: getRagLmStudioEmbedModelId() || '(use loaded embedding model)',
      hasEmbedderCached: false,
      lastVectorDims: ragXenovaLastVectorDims,
      lmStudioEmbeddingsUrl: `${base}/embeddings`,
    };
  }
  const has = Boolean(embedder);
  return {
    backend: 'xenova',
    status: has ? 'ready' : ragXenovaLoadStatus,
    lastError: ragXenovaLastError,
    embedModel: EMBED_MODEL,
    hasEmbedderCached: has,
    lastVectorDims: ragXenovaLastVectorDims,
  };
}

/**
 * Load MiniLM and run a tiny embedding to verify RAG ↔ Xenova works.
 * Does not clear cache unless resetEmbedder first.
 */
export async function probeRagXenovaEmbedder(): Promise<{ ok: boolean; message: string; vectorDims?: number }> {
  try {
    const vec = await embedText('nexus rag xenova probe', undefined);
    ragXenovaLastVectorDims = vec.length;
    setRagXenovaLoadState('idle');
    return { ok: true, message: `Embedding OK — ${vec.length}-dim vector`, vectorDims: vec.length };
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const msg = getRagEmbeddingBackend() === 'lmstudio' ? raw : humanizeXenovaLoadError(raw);
    setRagXenovaLoadState('error', msg);
    return { ok: false, message: msg };
  }
}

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
  setRagXenovaLoadState('loading', null);
  try {
    const xenova = await import('@xenova/transformers').catch(() => null);
    if (!xenova?.pipeline) throw new Error('@xenova/transformers not available');
    configureTransformersEnv(xenova);
    onProgress?.('loading', 50);
    const pipe = await xenova.pipeline('feature-extraction', EMBED_MODEL, getTransformersPipelineOptions());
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
    setRagXenovaLoadState('idle', null);
    return embedder as NonNullable<typeof embedder>;
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    const msg = humanizeXenovaLoadError(raw);
    setRagXenovaLoadState('error', msg);
    throw new Error(msg);
  }
}

/** Embed a single text and return vector as number[]. */
export async function embedText(text: string, onProgress?: EmbedProgressCallback): Promise<number[]> {
  if (getRagEmbeddingBackend() === 'lmstudio') {
    onProgress?.('loading', 10);
    setRagXenovaLoadState('loading', null);
    try {
      const [vec] = await embedTextsLmStudio([text]);
      ragXenovaLastVectorDims = vec.length;
      setRagXenovaLoadState('idle', null);
      onProgress?.('embedding', 100);
      return vec;
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      setRagXenovaLoadState('error', raw);
      throw e;
    }
  }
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
  if (caseLogic?.notes?.trim()) {
    for (const chunk of chunkText(caseLogic.notes)) {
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
  if (getRagEmbeddingBackend() === 'lmstudio') {
    onProgress?.('loading', 5);
    setRagXenovaLoadState('loading', null);
    await VaultService.clearRagChunks();
    const total = sources.length;
    let done = 0;
    const batchSize = 16;
    try {
      for (let i = 0; i < sources.length; i += batchSize) {
        const batch = sources.slice(i, i + batchSize);
        const texts = batch.map((b) => b.text);
        const vectors = await embedTextsLmStudio(texts);
        for (let j = 0; j < batch.length; j++) {
          const vec = vectors[j];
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
      setRagXenovaLoadState('idle', null);
      return done;
    } catch (e) {
      const raw = e instanceof Error ? e.message : String(e);
      setRagXenovaLoadState('error', raw);
      throw e;
    }
  }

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

/** Drop cached embedder so the next embed uses current Settings / env. */
export function resetRagEmbedder(): void {
  embedder = null;
  setRagXenovaLoadState('idle', null);
}
