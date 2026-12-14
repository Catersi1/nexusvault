/**
 * OllamaService.ts – local LLM via Ollama (http://localhost:11434).
 * Use when user selects "Ollama (local)" in Settings; 100% offline after model is pulled.
 */

const OLLAMA_BASE = 'http://127.0.0.1:11434';

export const LOCAL_OLLAMA_MESSAGE = 'This requires local Ollama. The hosted preview cannot reach a model on this phone or computer.';

/** Ollama listens on this machine. A GitHub Pages preview is a different host. */
export function hostRunsOllama(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function ollamaRunsHere(): boolean {
  if (typeof window === 'undefined') return true;
  return hostRunsOllama(window.location.hostname);
}

export const LLM_PROVIDER_KEY = 'nexus_llm_provider';
export const OLLAMA_MODEL_KEY = 'nexus_ollama_model';

// Cloud + local providers. Stored in localStorage under LLM_PROVIDER_KEY.
// New installs default to Ollama. WebLLM is only offered when the feature flag is on.
export type LLMProvider = 'gemini' | 'ollama' | 'lmstudio' | 'grok' | 'kimi' | 'claude' | 'webllm';
export type OllamaModel = { name: string; modified?: string };

const KNOWN_PROVIDERS: LLMProvider[] = ['gemini', 'ollama', 'lmstudio', 'grok', 'kimi', 'claude', 'webllm'];

export function isKnownLlmProvider(value: string | null | undefined): value is LLMProvider {
  return !!value && (KNOWN_PROVIDERS as string[]).includes(value);
}

export function getLLMProvider(): LLMProvider {
  if (typeof localStorage === 'undefined') return 'ollama';
  const saved = localStorage.getItem(LLM_PROVIDER_KEY);
  if (isKnownLlmProvider(saved)) return saved;
  return 'ollama';
}

/**
 * Existing vaults with no saved provider were implicitly Gemini.
 * Persist that choice so a default change does not flip them.
 * Empty vaults (new installs) are written as Ollama.
 */
export function migrateLlmProviderDefault(hasExistingVault: boolean): void {
  if (typeof localStorage === 'undefined') return;
  const saved = localStorage.getItem(LLM_PROVIDER_KEY);
  if (isKnownLlmProvider(saved)) return;
  try {
    localStorage.setItem(LLM_PROVIDER_KEY, hasExistingVault ? 'gemini' : 'ollama');
  } catch {
    /* ignore */
  }
}

export const WEBLLM_FLAG_KEY = 'nexus_enable_webllm';

/** In-browser WebLLM stays off unless the env flag or this browser flag is set. */
export function isWebLlmEnabled(): boolean {
  try {
    if (import.meta.env?.VITE_ENABLE_WEBLLM === 'true') return true;
    return localStorage.getItem(WEBLLM_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setWebLlmEnabled(on: boolean): void {
  try {
    localStorage.setItem(WEBLLM_FLAG_KEY, on ? 'true' : 'false');
  } catch {
    /* ignore */
  }
}

export function getOllamaModel(): string {
  if (typeof localStorage === 'undefined') return 'llama3.2';
  return localStorage.getItem(OLLAMA_MODEL_KEY) || 'llama3.2';
}

/** Check if Ollama server is reachable. */
export async function ollamaAvailable(): Promise<boolean> {
  try {
    const r = await fetch(`${OLLAMA_BASE}/api/tags`, { method: 'GET', signal: AbortSignal.timeout(3000) });
    return r.ok;
  } catch {
    return false;
  }
}

/** List available models. */
export async function ollamaListModels(): Promise<OllamaModel[]> {
  try {
    const r = await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return [];
    const data = await r.json();
    const models = (data.models || []).map((m: { name: string; modified_at?: string }) => ({
      name: m.name,
      modified: m.modified_at,
    }));
    return models;
  } catch {
    return [];
  }
}

/** Send a single prompt and return the model's text response. */
export async function ollamaChat(model: string, prompt: string): Promise<string> {
  if (!ollamaRunsHere()) throw new Error(LOCAL_OLLAMA_MESSAGE);
  const r = await fetch(`${OLLAMA_BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
    }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) {
    const err = await r.text();
    throw new Error(err || `Ollama error ${r.status}`);
  }
  const data = await r.json();
  return (data.message?.content ?? '').trim();
}

/** Generate forensic wiki profile (bio, keySignals, valuation) using local model. */
export async function generateForensicWikiOllama(
  model: string,
  personName: string,
  docContexts: string[]
): Promise<{ bio: string; keySignals: string[]; valuation: number }> {
  const context = docContexts.join('\n---\n').slice(0, 12000);
  const prompt = `You are a forensic analyst. Generate a short forensic profile for the person/entity "${personName}" based only on the following document excerpts. Reply with valid JSON only, no markdown, with these exact keys:
- "bio": string (2-4 sentences summary)
- "keySignals": array of strings (3-6 bullet points)
- "valuation": number (0-100 threat/importance score)

Document excerpts:
${context}

JSON:`;
  const text = await ollamaChat(model, prompt);
  try {
    const cleaned = text.replace(/^[\s\S]*?\{/, '{').replace(/\}[\s\S]*$/, '}');
    const parsed = JSON.parse(cleaned);
    return {
      bio: typeof parsed.bio === 'string' ? parsed.bio : 'No summary generated.',
      keySignals: Array.isArray(parsed.keySignals) ? parsed.keySignals : [],
      valuation: typeof parsed.valuation === 'number' ? parsed.valuation : 0,
    };
  } catch {
    return { bio: text.slice(0, 1000), keySignals: [], valuation: 0 };
  }
}

/** Generate AI hypothesis for case logic using local model. */
export async function generateAiHypothesisOllama(
  model: string,
  documentSummaries: string[],
  ragContext?: string
): Promise<string> {
  const ragBlock = ragContext?.trim()
    ? `Use the following case-logic definitions and context. Do not contradict them.\n---\n${ragContext}\n---\n\n`
    : '';
  const prompt = `You are a forensic analyst. Synthesize a single master hypothesis (2-5 sentences) based on the document summaries below. Be concise and factual.${ragBlock}

Summaries:
${documentSummaries.join('\n\n')}

Master hypothesis:`;
  return ollamaChat(model, prompt);
}

/** Run AI document analysis (Run AI) using local model. Returns same shape as Gemini analyzeDocument. */
export async function analyzeDocumentOllama(
  model: string,
  filename: string,
  text: string
): Promise<{
  suggested_title?: string;
  doc_type?: string;
  ai_context?: string;
  full_ocr_text?: string;
  author?: string;
  publisher?: string;
  entities?: { name: string; type: string }[];
  hotWords?: { word: string; count: number }[];
  locations?: { name: string; lat?: number; lng?: number }[];
  timeline?: { date: string; event: string }[];
}> {
  const excerpt = text.slice(0, 10000);
  const prompt = `You are a forensic document analyst. Analyze this document and reply with valid JSON only (no markdown). Use these exact keys:
- suggested_title: string (short document title)
- doc_type: string (e.g. "Report", "Memo", "Forensic Unit")
- ai_context: string (2-4 sentence summary)
- full_ocr_text: string (you may use "Same as input" if no change)
- author: string (document author if identifiable; empty string if not)
- publisher: string (publishing organization or imprint if identifiable; empty string if not)
- entities: array of { "name": string, "type": "Person"|"Organization"|"Location"|"Other" }
- hotWords: array of { "word": string, "count": number } (5-10 key terms)
- locations: array of { "name": string, "lat": 0, "lng": 0 } (place names; use 0,0 if unknown)
- timeline: array of { "date": string (YYYY-MM-DD or year), "event": string }

Document filename: "${filename}"

Text:
${excerpt}

JSON:`;
  const raw = await ollamaChat(model, prompt);
  try {
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
    const source = fenced ? fenced[1] : raw;
    const start = source.indexOf('{');
    const end = source.lastIndexOf('}');
    if (start < 0 || end <= start) throw new Error('no json object');
    const parsed = JSON.parse(source.slice(start, end + 1));
    return {
      suggested_title: parsed.suggested_title ?? filename,
      doc_type: parsed.doc_type ?? 'Forensic Unit',
      ai_context: parsed.ai_context ?? '',
      full_ocr_text: parsed.full_ocr_text ?? text,
      author: typeof parsed.author === 'string' ? parsed.author.trim() || undefined : undefined,
      publisher: typeof parsed.publisher === 'string' ? parsed.publisher.trim() || undefined : undefined,
      entities: Array.isArray(parsed.entities) ? parsed.entities : [],
      hotWords: Array.isArray(parsed.hotWords) ? parsed.hotWords : [],
      locations: Array.isArray(parsed.locations) ? parsed.locations : [],
      timeline: Array.isArray(parsed.timeline) ? parsed.timeline : [],
    };
  } catch {
    return {
      suggested_title: filename,
      doc_type: 'Forensic Unit',
      ai_context: raw.slice(0, 500),
      full_ocr_text: text,
      entities: [],
      hotWords: [],
      locations: [],
      timeline: [],
    };
  }
}
