import type { DocumentData } from '../types';
import { GeminiService } from '../services/geminiService';
import { getOllamaModel, analyzeDocumentOllama, ollamaAvailable, type LLMProvider } from '../services/ollamaService';
import { analyzeDocumentWithLmStudio, checkLmStudioConnection } from '../services/lmStudioService';
import { analyzeDocumentWithGrok, hasGrokApiKey } from '../services/GrokService';
import { analyzeDocumentWithKimi, hasKimiApiKey } from '../services/KimiService';
import { analyzeDocumentWithClaude, hasClaudeApiKey } from '../services/ClaudeService';
import { VaultService } from '../services/vaultService';
import { retrieve } from '../services/RagService';
import { hashForCache, keywordOverlapScore } from '../utils/llmCacheUtils';
import { extractStructuredData, isWebGPUAvailable, type ExtractedStructuredData } from '../services/llmService';
import { isWebLlmEnabled } from '../services/ollamaService';

export interface AnalyzeProviderOptions {
  ragEnabled: boolean;
  maxRagChunks: number;
  minimizeApiCalls: boolean;
  /** Fired only after a Gemini call that was not served from the vault LLM cache. */
  onGeminiApiCall: () => void;
}

/**
 * Fail fast with the same messages the Run AI button used to show inline.
 * Returns null when the selected provider is ready.
 */
export async function preflightAnalysisProvider(provider: LLMProvider): Promise<string | null> {
  if (provider === 'gemini') {
    if (!GeminiService.hasGeminiApiKey()) {
      return 'Run AI failed: Add GEMINI_API_KEY to .env in project root and restart dev server (npm run dev).';
    }
  } else if (provider === 'ollama') {
    const ok = await ollamaAvailable();
    if (!ok) {
      return 'Run AI failed: Ollama is not running. Start it with: ollama serve';
    }
  } else if (provider === 'lmstudio') {
    const result = await checkLmStudioConnection();
    if (!result.ok) {
      return `Run AI failed: ${'error' in result ? result.error : 'LM Studio connection failed.'}`;
    }
  } else if (provider === 'grok') {
    if (!hasGrokApiKey()) {
      return 'Run AI failed: Grok API key not set. Configure it in Settings.';
    }
  } else if (provider === 'kimi') {
    if (!hasKimiApiKey()) {
      return 'Run AI failed: Kimi API key not set. Configure it in Settings.';
    }
  } else if (provider === 'claude') {
    if (!hasClaudeApiKey()) {
      return 'Run AI failed: Claude API key not set. Configure it in Settings.';
    }
  } else if (provider === 'webllm') {
    if (!isWebLlmEnabled()) {
      return 'Run AI failed: In-browser WebLLM is off. Turn it on under Settings → Advanced.';
    }
    if (!(await isWebGPUAvailable())) {
      return 'Run AI failed: WebGPU is not available in this browser.';
    }
  }
  return null;
}

function webLlmEntities(extracted: ExtractedStructuredData): { name: string; type: string }[] {
  const entities: { name: string; type: string }[] = [];
  if (Array.isArray(extracted.entities)) {
    for (const entry of extracted.entities) {
      if (entry && typeof entry === 'object' && 'name' in entry) {
        const name = String((entry as { name?: string }).name || '').trim();
        const type = String((entry as { type?: string }).type || 'Other');
        if (name) entities.push({ name, type });
      }
    }
    return entities;
  }
  if (extracted.entities && typeof extracted.entities === 'object') {
    for (const [type, names] of Object.entries(extracted.entities as Record<string, string[]>)) {
      for (const name of names || []) {
        if (name?.trim()) entities.push({ name: name.trim(), type });
      }
    }
  }
  return entities;
}

function analysisFromWebLlm(doc: DocumentData, extracted: ExtractedStructuredData) {
  const entities = webLlmEntities(extracted);
  const locations = entities
    .filter((entity) => /loc/i.test(entity.type))
    .map((entity) => ({ name: entity.name, lat: 0, lng: 0 }));
  return {
    suggested_title: doc.title,
    doc_type: 'Forensic Unit',
    ai_context: extracted.summary || extracted.rawInsights || extracted.raw || '',
    full_ocr_text: doc.textContent,
    entities,
    locations,
    timeline: [],
    hotWords: [],
    author: doc.author,
    publisher: doc.publisher,
  };
}

function localAnalysisFromRag(doc: DocumentData, ragContext: string) {
  const local = GeminiService.performLocalNer(doc.title, doc.textContent);
  return {
    suggested_title: doc.title,
    doc_type: local.doc_type,
    ai_context: ragContext.slice(0, 2000),
    full_ocr_text: doc.textContent,
    entities: local.entities,
    locations: local.locations,
    timeline: local.timeline,
    hotWords: local.hotWords,
    author: doc.author,
    publisher: doc.publisher
  };
}

async function offlineFallbackAnalysis(doc: DocumentData, ragContext: string | undefined, offlineError: string) {
  const lmOk = await checkLmStudioConnection();
  if (lmOk.ok) {
    return analyzeDocumentWithLmStudio(doc.title, doc.textContent || '', doc.pagePreviews || [], ragContext);
  }
  const ollamaOk = await ollamaAvailable();
  if (ollamaOk) return analyzeDocumentOllama(getOllamaModel(), doc.title, doc.textContent || '');
  throw new Error(offlineError);
}

/**
 * Run the selected AI provider (with the existing RAG-overlap, cache, and offline fallbacks).
 * Does not write the document; the caller applies suppressions and persists.
 */
export async function analyzeDocumentWithActiveProvider(
  doc: DocumentData,
  provider: LLMProvider,
  options: AnalyzeProviderOptions
): Promise<any> {
  const { ragEnabled, maxRagChunks, minimizeApiCalls, onGeminiApiCall } = options;

  if (provider === 'webllm') {
    const extracted = await extractStructuredData(doc.textContent || '', { temperature: 0.1, maxTokens: 1024 });
    return analysisFromWebLlm(doc, extracted);
  }

  if (provider === 'ollama') {
    return analyzeDocumentOllama(getOllamaModel(), doc.title, doc.textContent || '');
  }

  if (provider === 'lmstudio') {
    let ragContext: string | undefined;
    if (ragEnabled) {
      try {
        const query = `${doc.title} ${(doc.aiContext || doc.textContent || '').slice(0, 500)}`;
        const { contextString } = await retrieve(query, maxRagChunks);
        ragContext = contextString;
      } catch (_) { /* non-fatal */ }
    }
    return analyzeDocumentWithLmStudio(doc.title, doc.textContent || '', doc.pagePreviews || [], ragContext);
  }

  if (provider === 'grok' || provider === 'kimi' || provider === 'claude') {
    const query = `${doc.title} ${(doc.aiContext || doc.textContent || '').slice(0, 500)}`;
    let ragContext: string | undefined;
    if (ragEnabled) {
      try {
        const { contextString } = await retrieve(query, Math.min(5, maxRagChunks));
        ragContext = contextString;
      } catch (_) { /* non-fatal */ }
    }
    if (minimizeApiCalls && ragContext && keywordOverlapScore(query, ragContext) >= 0.8) {
      return localAnalysisFromRag(doc, ragContext);
    }
    if (!navigator.onLine) {
      return offlineFallbackAnalysis(doc, ragContext, 'Offline — use LM Studio or Ollama, or go online for cloud providers.');
    }
    if (provider === 'grok') {
      return analyzeDocumentWithGrok(doc.title, doc.textContent || '', ragContext);
    }
    if (provider === 'kimi') {
      return analyzeDocumentWithKimi(doc.title, doc.textContent || '', ragContext);
    }
    return analyzeDocumentWithClaude(doc.title, doc.textContent || '', ragContext);
  }

  const query = `${doc.title} ${(doc.aiContext || doc.textContent || '').slice(0, 500)}`;
  let ragContext: string | undefined;
  if (ragEnabled) {
    try {
      const { contextString } = await retrieve(query, Math.min(5, maxRagChunks));
      ragContext = contextString;
    } catch (_) { /* non-fatal */ }
  }
  if (minimizeApiCalls && ragContext && keywordOverlapScore(query, ragContext) >= 0.8) {
    return localAnalysisFromRag(doc, ragContext);
  }
  if (!navigator.onLine) {
    return offlineFallbackAnalysis(doc, ragContext, 'Offline — use LM Studio or Ollama, or go online for Gemini.');
  }
  const textForGemini = ragContext ? ragContext.slice(0, 3000) + '\n\n---\n\n' + (doc.textContent || '') : (doc.textContent || '');
  const cacheKey = hashForCache('runAi:' + doc.id + ':' + doc.title + ':' + textForGemini.slice(0, 10000));
  const cached = await VaultService.getLlmCache<any>(cacheKey);
  if (cached) {
    return cached;
  }
  const analysis = await GeminiService.analyzeDocument(doc.title, textForGemini.slice(0, 32000), doc.pagePreviews);
  await VaultService.saveLlmCache(cacheKey, analysis);
  onGeminiApiCall();
  return analysis;
}

/** Same user-facing hint the Run AI catch block used to build. */
export function formatRunAiFailure(provider: LLMProvider, err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const lower = message.toLowerCase();
  const isNetwork = /failed to fetch|network error|load failed|connection refused/i.test(message) || (err instanceof TypeError && message.includes('fetch'));
  let hint = 'Run AI failed';
  if (provider === 'gemini') {
    if (lower.includes('api key') || lower.includes('api_key') || lower.includes('api key not set')) {
      hint = 'Run AI failed: Set GEMINI_API_KEY in .env and restart dev server.';
    } else {
      hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
    }
  } else if (provider === 'ollama') {
    if (isNetwork || lower.includes('ollama')) {
      hint = 'Run AI failed: Ollama not reachable. Run: ollama serve';
    } else {
      hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
    }
  } else if (provider === 'lmstudio') {
    if (lower.includes('api url') || lower.includes('not set') || isNetwork) {
      hint = 'Run AI failed: LM Studio not reachable. Check URL in Settings and start Local Server.';
    } else {
      hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
    }
  } else if (provider === 'webllm') {
    hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : 'Run AI failed: WebLLM could not run in this browser.';
  } else {
    hint = message ? `Run AI failed: ${message.slice(0, 90)}${message.length > 90 ? '…' : ''}` : hint;
  }
  return hint;
}
