/**
 * Where RAG gets text embeddings: in-browser Xenova or LM Studio /v1/embeddings.
 */

export const LS_RAG_EMBED_BACKEND = 'nexus_rag_embed_backend';
export const LS_RAG_LMSTUDIO_EMBED_MODEL = 'nexus_rag_lmstudio_embed_model';

export type RagEmbeddingBackend = 'xenova' | 'lmstudio';

export function getRagEmbeddingBackend(): RagEmbeddingBackend {
  try {
    const v = localStorage.getItem(LS_RAG_EMBED_BACKEND);
    if (v === 'lmstudio') return 'lmstudio';
  } catch {
    /* ignore */
  }
  return 'xenova';
}

/** Optional; empty = LM Studio uses whatever embedding model is loaded. */
export function getRagLmStudioEmbedModelId(): string {
  try {
    return localStorage.getItem(LS_RAG_LMSTUDIO_EMBED_MODEL)?.trim() || '';
  } catch {
    return '';
  }
}
