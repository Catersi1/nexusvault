import { configureTransformersEnv, getTransformersPipelineOptions } from './transformersEnvSetup';

/**
 * Offline NER using @xenova/transformers (Hugging Face Transformers.js).
 * Runs in-browser (WASM/ONNX), chunks text to avoid memory issues,
 * maps to Person/Org/Other and dedupes. Used before heuristic NER in Deep Scan.
 */

export type NEREntity = { name: string; type: 'Person' | 'Org' | 'Gov' | 'Object' | 'Other' };

const CHUNK_SIZE = 3000;
const CHUNK_OVERLAP = 200;
const ALLOWED_LABELS = new Set(['PER', 'PERSON', 'ORG', 'ORGANIZATION', 'LOC', 'LOCATION', 'DATE', 'MISC', 'I-PER', 'B-PER', 'I-ORG', 'B-ORG', 'I-LOC', 'B-LOC', 'I-MISC', 'B-MISC', 'I-DATE', 'B-DATE']);

function normalizeLabel(entityGroup: string): 'Person' | 'Org' | 'Other' {
  const upper = (entityGroup || '').toUpperCase();
  if (upper === 'PER' || upper === 'PERSON' || upper.startsWith('I-PER') || upper.startsWith('B-PER')) return 'Person';
  if (upper === 'ORG' || upper === 'ORGANIZATION' || upper.startsWith('I-ORG') || upper.startsWith('B-ORG')) return 'Org';
  return 'Other';
}

function chunkText(text: string): string[] {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed.length) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < trimmed.length) {
    let end = Math.min(start + CHUNK_SIZE, trimmed.length);
    if (end < trimmed.length) {
      const nextSpace = trimmed.indexOf(' ', end - CHUNK_OVERLAP);
      if (nextSpace > start) end = nextSpace + 1;
    }
    chunks.push(trimmed.slice(start, end));
    start = end;
  }
  return chunks;
}

/** Merge consecutive tokens with same entity (B-X, I-X) into spans. */
function aggregateTokens(
  tokens: Array<{ entity?: string; word: string; [k: string]: unknown }>
): { name: string; type: string }[] {
  const result: { name: string; type: string }[] = [];
  let current: { label: string; words: string[] } | null = null;
  for (const t of tokens) {
    const rawLabel = (t.entity ?? (t as { entity_group?: string }).entity_group ?? '').toString();
    const word = (t.word ?? '').toString().replace(/^##/, '').trim();
    const normLabel = rawLabel.replace(/^[IB]-/, '');
    if (!word || (!ALLOWED_LABELS.has(normLabel.toUpperCase()) && !ALLOWED_LABELS.has(rawLabel.toUpperCase()))) {
      current = null;
      continue;
    }
    if (current && current.label === normLabel) {
      current.words.push(word);
    } else {
      if (current && current.words.length) {
        const name = current.words.join(' ').replace(/\s+/g, ' ').trim();
        if (name.length >= 2) result.push({ name, type: normalizeLabel(current.label) });
      }
      current = { label: normLabel, words: [word] };
    }
  }
  if (current && current.words.length) {
    const name = current.words.join(' ').replace(/\s+/g, ' ').trim();
    if (name.length >= 2) result.push({ name, type: normalizeLabel(current.label) });
  }
  return result;
}

type TokenClassificationPipeline = (text: string, options?: { ignore_labels?: string[] }) => Promise<Array<{ entity: string; word: string; score?: number; index?: number; start?: number; end?: number }>>;
let pipelineInstance: TokenClassificationPipeline | null = null;

async function loadPipeline(): Promise<TokenClassificationPipeline> {
  if (pipelineInstance) return pipelineInstance;
  const xenova = await import('@xenova/transformers').catch(() => null);
  if (!xenova?.pipeline) throw new Error('@xenova/transformers not available');
  configureTransformersEnv(xenova);
  const loadOpts = getTransformersPipelineOptions();
  try {
    pipelineInstance = await xenova.pipeline('token-classification', 'Xenova/bert-base-multilingual-cased-ner-hrl', loadOpts) as TokenClassificationPipeline;
  } catch {
    pipelineInstance = await xenova.pipeline('token-classification', 'Xenova/bert-base-NER', loadOpts) as TokenClassificationPipeline;
  }
  return pipelineInstance;
}

/** Drop cached NER pipeline so the next run uses current Settings / env. */
export function resetTransformersNerPipeline(): void {
  pipelineInstance = null;
}

/**
 * Extract PERSON/ORG/LOCATION/DATE entities using Transformers.js NER.
 * Chunks text, runs NER per chunk, dedupes and maps to Person | Org | Other.
 * Use merge key category|value.trim().toLowerCase() when merging into manualSignals.
 */
export async function extractEntitiesWithTransformers(
  text: string,
  onProgress?: (percent: number) => void
): Promise<NEREntity[]> {
  if (!text || text.length < 20) return [];
  const chunks = chunkText(text);
  if (!chunks.length) return [];
  const seen = new Map<string, NEREntity>();
  const key = (e: NEREntity) => `${e.type}|${e.name.trim().toLowerCase()}`;
  let pipeline: TokenClassificationPipeline;
  try {
    pipeline = await loadPipeline();
  } catch (err) {
    console.warn('Transformers NER pipeline failed to load, skipping NER:', err);
    return [];
  }
  for (let i = 0; i < chunks.length; i++) {
    try {
      const out = await pipeline(chunks[i]);
      const tokens = Array.isArray(out) ? out : [];
      const entities = aggregateTokens(tokens as Array<{ entity?: string; word: string }>);
      for (const e of entities) {
        const name = e.name.trim().slice(0, 120);
        if (name.length < 2) continue;
        const type: NEREntity['type'] = e.type === 'Person' ? 'Person' : e.type === 'Org' ? 'Org' : 'Other';
        const k = key({ name, type });
        if (!seen.has(k)) seen.set(k, { name, type });
      }
    } catch (err) {
      console.warn('Transformers NER chunk error:', err);
    }
    if (onProgress) onProgress(Math.round(((i + 1) / chunks.length) * 100));
  }
  return Array.from(seen.values()).slice(0, 80);
}
