/**
 * LM Studio (OpenAI-compatible local server) for vision/document extraction.
 * Uses the Local API URL from Settings (e.g. http://localhost:1234/v1).
 */

import { getEffectiveLmStudioBaseUrl } from './nexusLocalApi';

function getBaseUrl(): string {
  return getEffectiveLmStudioBaseUrl().replace(/\/$/, '');
}

export type LmStudioConnectionResult = { ok: true } | { ok: false; error: string };

function lmStudioFailedFetchHint(baseUsedForFetch: string): string {
  const viaViteProxy = baseUsedForFetch.includes('/lmstudio');
  if (viaViteProxy) {
    return (
      ' The app is using the Vite proxy (same-origin /lmstudio → 127.0.0.1:1234), so this is usually not CORS. ' +
      'Start LM Studio, open the **Local Server** tab, start the server on port **1234**, load any model, then open ' +
      '**http://127.0.0.1:1234/v1/models** in a new tab — you should see JSON. If that fails, LM Studio is not listening. ' +
      'Restart **npm run dev** after changing **vite.config**.'
    );
  }
  return (
    ' The browser is calling LM Studio **directly** (not via :3000 proxy). That often fails with “Failed to fetch” because of **CORS**. ' +
    'Fix: open the app at **http://localhost:3000** or **http://127.0.0.1:3000** and set Local API URL to **http://127.0.0.1:1234/v1** (or localhost:1234) so requests go through the built-in proxy. ' +
    'Or enable cross-origin access in LM Studio if it offers that. Also confirm **http://127.0.0.1:1234/v1/models** works in a tab.'
  );
}

/** Check if the LM Studio server is reachable (GET /v1/models). */
export async function checkLmStudioConnection(): Promise<LmStudioConnectionResult> {
  const base = getBaseUrl();
  if (!base) return { ok: false, error: 'No API URL configured' };
  const modelsUrl = `${base}/models`;
  try {
    const res = await fetch(modelsUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(12_000),
    });
    const text = await res.text();
    if (!res.ok) {
      try {
        const j = JSON.parse(text) as { error?: { message?: string } };
        const fromLmOrProxy = j?.error?.message?.trim();
        if (fromLmOrProxy) {
          return { ok: false, error: `${fromLmOrProxy} (HTTP ${res.status})` };
        }
      } catch {
        /* plain text / HTML body */
      }
      return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 120)}${text.length > 120 ? '…' : ''}` };
    }
    try {
      JSON.parse(text);
    } catch {
      return { ok: false, error: 'LM Studio returned non-JSON (is Local Server using this port?)' };
    }
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const isFailedFetch =
      /failed to fetch|network error|load failed/i.test(msg) || (e instanceof TypeError && msg.includes('fetch'));
    const hint = isFailedFetch ? lmStudioFailedFetchHint(base) : '';
    return { ok: false, error: msg + hint };
  }
}

/** Same shape as GeminiService.analyzeDocument / analyzeDocumentOllama for drop-in use in Run AI. */
export interface LmStudioAnalysisResult {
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
}

/**
 * Send document text + page images to LM Studio vision endpoint for extraction.
 * Used when "Run AI" is run with LM Studio as the provider (OCR remains PDF.js; this is the AI analysis step).
 * Optional ragContext: when RAG is enabled, prepended as "Use ONLY this context" for better grounding.
 */
export async function analyzeDocumentWithLmStudio(
  filename: string,
  textContent: string,
  pagePreviews: string[] = [],
  ragContext?: string
): Promise<LmStudioAnalysisResult> {
  const base = getBaseUrl();
  if (!base) throw new Error('LM Studio API URL not set. Configure it in Settings.');
  const chatUrl = `${base}/chat/completions`;

  // Sized for large context in LM Studio (e.g. 91k); uses more of the document for better extraction.
  const maxTextChars = 32000;
  const maxImages = 8;
  const imageParts: { type: 'image_url'; image_url: { url: string } }[] = pagePreviews
    .slice(0, maxImages)
    .map((dataUrl) => ({
      type: 'image_url' as const,
      image_url: { url: dataUrl },
    }));

  const ragBlock = (ragContext?.trim())
    ? `Use ONLY this context (vault summaries and signals) to inform your extraction. Do not contradict it.\n---\n${ragContext.slice(0, 12000)}\n---\n\n`
    : '';

  const textPrompt = `You are a forensic document analyst. Extract structured information from this document.${ragBlock}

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

Document text (first ${maxTextChars} chars):\n${(textContent || '').slice(0, maxTextChars)}`;

  const content: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> = [
    { type: 'text', text: textPrompt },
    ...imageParts,
  ];

  const payload = {
    model: 'local-model',
    messages: [{ role: 'user' as const, content }],
    temperature: 0.1,
    max_tokens: 4096,
  };

  const res = await fetch(chatUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(120000),
  });

  if (!res.ok) {
    const errText = await res.text();
    if (res.status === 400 && /no models? loaded|load a model/i.test(errText)) {
      throw new Error('No model loaded in LM Studio. Load a model in LM Studio (left sidebar), then try Run AI again.');
    }
    if (res.status === 400 && /context size|context length|exceeded/i.test(errText)) {
      throw new Error('Context size exceeded. Use a model with a larger context window in LM Studio, or try a shorter document.');
    }
    throw new Error(`LM Studio API error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const rawText =
    data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? '';

  if (!rawText || typeof rawText !== 'string') {
    throw new Error('No content in LM Studio response');
  }

  try {
    const cleaned = rawText.replace(/^[\s\S]*?\{/, '{').replace(/\}[\s\S]*$/, '}');
    const parsed = JSON.parse(cleaned) as LmStudioAnalysisResult;
    return {
      suggested_title: parsed.suggested_title ?? filename,
      doc_type: parsed.doc_type ?? 'Forensic Unit',
      ai_context: parsed.ai_context ?? rawText.slice(0, 500),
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
      ai_context: rawText.slice(0, 800),
      full_ocr_text: textContent,
      entities: [],
      hotWords: [],
      locations: [],
      timeline: [],
    };
  }
}

/** Generic text completion (no images). Used for hypothesis and wiki. */
async function lmStudioChat(prompt: string, options?: { temperature?: number; max_tokens?: number }): Promise<string> {
  const base = getBaseUrl();
  if (!base) throw new Error('LM Studio API URL not set. Configure it in Settings.');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'local-model',
      messages: [{ role: 'user' as const, content: prompt }],
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.max_tokens ?? 2048,
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) {
    const err = await res.text();
    if (res.status === 400 && /no models? loaded|load a model/i.test(err)) {
      throw new Error('No model loaded in LM Studio. Load a model in LM Studio (left sidebar), then try again.');
    }
    throw new Error(`LM Studio: ${res.status} ${err.slice(0, 150)}`);
  }
  const data = await res.json();
  const text = data.choices?.[0]?.message?.content ?? data.choices?.[0]?.text ?? '';
  return typeof text === 'string' ? text.trim() : '';
}

/** Generate master hypothesis for Case Logic. Same role as Gemini/Ollama. */
export async function generateAiHypothesisLmStudio(documentSummaries: string[], ragContext?: string): Promise<string> {
  const ragBlock = ragContext?.trim()
    ? `Use the following case-logic definitions and context. Do not contradict them.\n---\n${ragContext}\n---\n\n`
    : '';
  const prompt = `You are a forensic analyst. Synthesize a single master hypothesis (2-5 sentences) based on the document summaries below. Be concise and factual.${ragBlock}

Summaries:
${documentSummaries.join('\n\n')}

Master hypothesis:`;
  const out = await lmStudioChat(prompt, { temperature: 0.2, max_tokens: 512 });
  return out || 'Inconclusive results.';
}

/** Generate forensic wiki profile (bio, keySignals, valuation). Same role as Gemini/Ollama. Optional ragContext from RAG retrieval. */
export async function generateForensicWikiLmStudio(
  personName: string,
  docContexts: string[],
  ragContext?: string
): Promise<{ bio: string; keySignals: string[]; valuation: number }> {
  const context = docContexts.join('\n---\n').slice(0, 12000);
  const ragBlock = (ragContext?.trim())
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
  const text = await lmStudioChat(prompt, { temperature: 0.2, max_tokens: 1024 });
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

/** Relation format for knowledge graph edges. */
export type ExtractedRelation = { source: string; target: string; type: string; evidence?: string };

/**
 * Extract relations between entities from document text for the knowledge graph.
 * Prompt LM Studio to return a JSON array of { source, target, type, evidence }.
 */
export async function extractRelationsFromDocumentLmStudio(
  documentTitle: string,
  textContent: string
): Promise<ExtractedRelation[]> {
  const text = (textContent || '').trim().slice(0, 16000);
  const prompt = `You are a forensic analyst. From the following document, extract relationships between people and organizations as a JSON array. Each item must have: "source" (person or org name), "target" (person or org name), "type" (e.g. appointed, threatened, reported, worked_with, supervised, member_of), and optionally "evidence" (short quote or snippet). Use exact names as they appear. Reply with valid JSON only: an array of objects, no markdown, no code fence.

Document: "${documentTitle}"

Text:
${text}

JSON array of relations:`;
  const raw = await lmStudioChat(prompt, { temperature: 0.1, max_tokens: 2048 });
  try {
    const cleaned = raw.replace(/^[\s\S]*?\[/, '[').replace(/\][\s\S]*$/, ']');
    const arr = JSON.parse(cleaned) as unknown[];
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((r): r is Record<string, unknown> => r != null && typeof r === 'object')
      .map(r => ({
        source: String(r.source ?? '').trim(),
        target: String(r.target ?? '').trim(),
        type: String(r.type ?? 'related').trim() || 'related',
        evidence: typeof r.evidence === 'string' ? r.evidence.trim().slice(0, 300) : undefined,
      }))
      .filter(r => r.source.length >= 2 && r.target.length >= 2);
  } catch {
    return [];
  }
}
