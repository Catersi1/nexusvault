import { configureTransformersEnv, getTransformersPipelineOptions } from './transformersEnvSetup';

/**
 * Offline Tagalog → English translation via @xenova/transformers (NLLB).
 * Used before NER in Deep Scan when "Auto-translate Tagalog docs" is on, and for manual "Translate this doc" in Reader.
 * Browser-only; no external APIs.
 */

const NLLB_MODEL = 'Xenova/nllb-200-distilled-600M';
const SRC_LANG = 'tgl_Latn'; // Filipino/Tagalog
const TGT_LANG = 'eng_Latn'; // English
const DEFAULT_CHUNK_MAX = 2500;
const MIN_WORDS_FOR_HEURISTIC = 30;

/** Common Tagalog function words (high frequency). Used for heuristic detection. */
const TAGALOG_MARKERS = new Set([
  'sa', 'ng', 'at', 'ay', 'si', 'ni', 'ang', 'mga', 'ko', 'mo', 'na', 'pa', 'din', 'rin',
  'ito', 'iyan', 'iyon', 'nito', 'niyan', 'noon', 'dito', 'diyan', 'doon', 'kung', 'lang',
  'may', 'wag', 'hindi', 'opo', 'po', 'ba', 'raw', 'daw', 'kasi', 'para', 'pero', 'o',
  'naman', 'talaga', 'rin', 'din', 'lamang', 'lamang', 'nila', 'natin', 'ninyo', 'kanila',
  'kanya', 'amin', 'atin', 'inyo', 'kaniya', 'ganito', 'ganyan', 'ganon', 'sila', 'tayo',
  'kita', 'namin', 'bakit', 'kailan', 'saan', 'ano', 'sino', 'alin', 'gaano', 'kanino'
]);

export type TranslationProgressCallback = (phase: 'loading' | 'translating', progress: number) => void;

/**
 * Heuristic: consider text Tagalog-heavy if ≥ 10% of words (min 30 words) are common Tagalog markers.
 * Fast, no model load. Use when auto-translate is on to decide whether to run translation.
 */
export function isTagalogHeuristic(text: string): boolean {
  if (!text || text.length < 50) return false;
  const normalized = text.replace(/\s+/g, ' ').trim().toLowerCase();
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length < MIN_WORDS_FOR_HEURISTIC) return false;
  let tagalogCount = 0;
  for (const w of words) {
    const clean = w.replace(/[^\w\u00d1\u00f1]/g, '');
    if (TAGALOG_MARKERS.has(clean)) tagalogCount++;
  }
  return tagalogCount / words.length >= 0.10;
}

/** Split text into chunks of at most maxChars, breaking on sentence or paragraph. */
function chunkForTranslation(text: string, maxChars: number): string[] {
  const trimmed = (text || '').replace(/\s+/g, ' ').trim();
  if (!trimmed.length) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < trimmed.length) {
    let end = Math.min(start + maxChars, trimmed.length);
    if (end < trimmed.length) {
      const searchStart = Math.max(start, end - 400);
      const nextSentence = trimmed.slice(searchStart).match(/[.!?]\s+|\n\n+/);
      if (nextSentence && nextSentence.index !== undefined) {
        end = searchStart + nextSentence.index + nextSentence[0].length;
      } else {
        const lastSpace = trimmed.lastIndexOf(' ', end);
        if (lastSpace > start) end = lastSpace + 1;
      }
    }
    const chunk = trimmed.slice(start, end).trim();
    if (chunk.length) chunks.push(chunk);
    start = end;
  }
  return chunks;
}

type TranslationPipeline = (
  text: string,
  opts?: { src_lang?: string; tgt_lang?: string }
) => Promise<Array<{ translation_text: string }>>;

let translatorInstance: TranslationPipeline | null = null;

async function getTranslator(onProgress?: TranslationProgressCallback): Promise<TranslationPipeline> {
  if (translatorInstance) return translatorInstance;
  onProgress?.('loading', 0);
  const xenova = await import('@xenova/transformers').catch(() => null);
  if (!xenova?.pipeline) throw new Error('@xenova/transformers not available');
  configureTransformersEnv(xenova);
  onProgress?.('loading', 50);
  translatorInstance = await xenova.pipeline('translation', NLLB_MODEL, getTransformersPipelineOptions()) as TranslationPipeline;
  onProgress?.('loading', 100);
  return translatorInstance;
}

/** Drop cached translator so the next translate uses current Settings / env. */
export function resetTranslationPipeline(): void {
  translatorInstance = null;
}

/**
 * Translate Tagalog (or mixed) text to English in chunks. Lazy-loads NLLB on first use.
 * @param text Source text (assumed tgl_Latn).
 * @param maxChunkChars Max characters per chunk (1000–5000); smaller = less OOM, more calls.
 * @param onProgress Optional progress (phase, 0–100).
 */
export async function translateTagalogToEnglish(
  text: string,
  maxChunkChars: number = DEFAULT_CHUNK_MAX,
  onProgress?: TranslationProgressCallback
): Promise<string> {
  const trimmed = (text || '').trim();
  if (!trimmed.length) return '';
  const pipe = await getTranslator(onProgress);
  const chunks = chunkForTranslation(trimmed, Math.max(1000, Math.min(5000, maxChunkChars)));
  const results: string[] = [];
  const total = chunks.length;
  for (let i = 0; i < chunks.length; i++) {
    try {
      const out = await pipe(chunks[i], { src_lang: SRC_LANG, tgt_lang: TGT_LANG });
      const translated = Array.isArray(out) && out.length > 0 && out[0]?.translation_text
        ? out[0].translation_text
        : chunks[i];
      results.push(translated);
    } catch (_) {
      results.push(chunks[i]);
    }
    onProgress?.('translating', total ? Math.round(((i + 1) / total) * 100) : 100);
  }
  return results.join('\n\n').trim();
}
