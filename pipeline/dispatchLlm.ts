import type { LLMProvider } from '../services/ollamaService';
import { ollamaAvailable } from '../services/ollamaService';
import { checkLmStudioConnection } from '../services/lmStudioService';

/**
 * Wiki profiles and case hypotheses are not document analyses, so they do not
 * call analyzeDocumentWithActiveProvider. They do share this provider switch.
 * WebLLM stays a document Run AI path; synthesis falls back to the caller's local handler.
 */
export function providerUsesRetrievedContext(provider: LLMProvider): boolean {
  return provider === 'lmstudio' || provider === 'gemini' || provider === 'grok' || provider === 'kimi' || provider === 'claude';
}

export async function dispatchByProvider<T>(args: {
  provider: LLMProvider;
  minimizeApiCalls: boolean;
  ollama: () => Promise<T>;
  lmstudio: () => Promise<T>;
  grok: () => Promise<T>;
  kimi: () => Promise<T>;
  claude: () => Promise<T>;
  webllm: () => Promise<T>;
  gemini: () => Promise<T>;
}): Promise<T> {
  const { provider } = args;
  if (provider === 'ollama') return args.ollama();
  if (provider === 'lmstudio') return args.lmstudio();
  if (provider === 'grok') return args.grok();
  if (provider === 'kimi') return args.kimi();
  if (provider === 'claude') return args.claude();
  if (provider === 'webllm') return args.webllm();
  if (provider === 'gemini' && args.minimizeApiCalls) {
    try {
      if (await ollamaAvailable()) return args.ollama();
      const lm = await checkLmStudioConnection();
      if (lm.ok) return args.lmstudio();
      return args.gemini();
    } catch {
      return args.gemini();
    }
  }
  return args.gemini();
}
