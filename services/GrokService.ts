import { LmStudioAnalysisResult } from './lmStudioService';

const GROK_API_KEY_STORAGE_KEY = 'nexus_grok_api_key';
const GROK_BASE_URL = 'https://api.x.ai/v1';

export function getGrokApiKeyFromStorage(): string | null {
  if (typeof localStorage === 'undefined') return null;
  const v = localStorage.getItem(GROK_API_KEY_STORAGE_KEY);
  return v && v.trim() ? v.trim() : null;
}

export function setGrokApiKeyInStorage(key: string) {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(GROK_API_KEY_STORAGE_KEY, key.trim());
}

export function hasGrokApiKey(): boolean {
  return !!getGrokApiKeyFromStorage();
}

async function grokChat(prompt: string, options?: { temperature?: number; max_tokens?: number }): Promise<string> {
  const apiKey = getGrokApiKeyFromStorage();
  if (!apiKey) throw new Error('Grok API key not set. Configure it in Settings.');

  const res = await fetch(`${GROK_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'grok-beta',
      messages: [{ role: 'user', content: prompt }],
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.max_tokens ?? 2048,
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Grok API error ${res.status}: ${text.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? '';
  if (!content || typeof content !== 'string') {
    throw new Error('No content in Grok response');
  }
  return content.trim();
}

export async function analyzeDocumentWithGrok(
  filename: string,
  textContent: string,
  ragContext?: string
): Promise<LmStudioAnalysisResult> {
  const maxTextChars = 32000;
  const ragBlock = ragContext?.trim()
    ? `Use ONLY this context (vault summaries and signals) to inform your extraction. Do not contradict it.\n---\n${ragContext.slice(0, 12000)}\n---\n\n`
    : '';

  const prompt = `You are a forensic document analyst. Extract structured information from this document for a case intelligence system.${ragBlock}

Document filename: "${filename}"

Extract and reply with valid JSON only (no markdown). Use these exact keys:
- suggested_title: string (short document title)
- doc_type: string (e.g. "Report", "Memo", "Forensic Unit")
- ai_context: string (2-4 sentence summary)
- full_ocr_text: string (you may use "Same as input" if no change)
- author: string (document author if identifiable; empty string if not)
- publisher: string (publishing organization or imprint if identifiable; empty string if not)
- entities: array of { "name": string, "type": "Person"|"Organization"|"Location"|"Other" }
- hotWords: array of { "word": string, "count": number } (5-10 key terms)
- locations: array of { "name": string, "lat": 0, "lng": 0 }
- timeline: array of { "date": string (YYYY-MM-DD or year), "event": string }

Document text (first ${maxTextChars} chars):
${(textContent || '').slice(0, maxTextChars)}

JSON:`;

  const raw = await grokChat(prompt, { temperature: 0.2, max_tokens: 4096 });
  try {
    const cleaned = raw.replace(/^[\s\S]*?\{/, '{').replace(/\}[\s\S]*$/, '}');
    const parsed = JSON.parse(cleaned) as LmStudioAnalysisResult;
    return {
      suggested_title: parsed.suggested_title ?? filename,
      doc_type: parsed.doc_type ?? 'Forensic Unit',
      ai_context: parsed.ai_context ?? raw.slice(0, 800),
      full_ocr_text: parsed.full_ocr_text ?? textContent,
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
      ai_context: raw.slice(0, 800),
      full_ocr_text: textContent,
      entities: [],
      hotWords: [],
      locations: [],
      timeline: [],
    };
  }
}

export async function generateAiHypothesisGrok(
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
  const out = await grokChat(prompt, { temperature: 0.2, max_tokens: 512 });
  return out || 'Inconclusive results.';
}

export async function generateForensicWikiGrok(
  personName: string,
  docContexts: string[],
  ragContext?: string
): Promise<{ bio: string; keySignals: string[]; valuation: number }> {
  const context = docContexts.join('\n---\n').slice(0, 12000);
  const ragBlock = ragContext?.trim()
    ? `Use ONLY this context (vault intel) to inform the profile. Do not contradict it.\n---\n${ragContext.slice(0, 8000)}\n---\n\n`
    : '';
  const prompt = `You are a forensic analyst. Generate a short forensic profile for the person/entity "${personName}" based only on the following document excerpts.${ragBlock}
Reply with valid JSON only, no markdown, with these exact keys:
- "bio": string (2-4 sentences summary)
- "keySignals": array of strings (3-6 bullet points)
- "valuation": number (0-100 threat/importance score)

Document excerpts:
${context}

JSON:`;
  const text = await grokChat(prompt, { temperature: 0.2, max_tokens: 1024 });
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

