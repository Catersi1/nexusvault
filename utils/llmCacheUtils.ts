/**
 * Utils for LLM cache keys and RAG-based skip logic. No new deps; offline-first.
 */

/** Simple non-crypto hash for cache keys (djb2-style). Deterministic. */
export function hashForCache(input: string): string {
  let h = 5381;
  const s = input + '';
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i);
  }
  return (h >>> 0).toString(36);
}

/** Normalize for token overlap: lowercase, split on non-alphanumeric, filter short. */
function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);
}

/**
 * Keyword overlap: share of query words that appear in context.
 * Returns 0–1. If >= 0.8, caller may skip LLM and use RAG output.
 */
export function keywordOverlapScore(query: string, contextText: string): number {
  const queryWords = tokenize(query);
  if (queryWords.length === 0) return 0;
  const contextSet = new Set(tokenize(contextText));
  let hit = 0;
  for (const w of queryWords) {
    if (contextSet.has(w)) hit++;
  }
  return Math.min(1, hit / queryWords.length);
}

const MINIMIZE_API_KEY = 'nexus_minimize_api';
const API_CALLS_SESSION_KEY = 'nexus_api_calls_session';

export function getMinimizeApiCalls(): boolean {
  try {
    const v = localStorage.getItem(MINIMIZE_API_KEY);
    return v === null || v === 'true';
  } catch {
    return true;
  }
}

export function setMinimizeApiCalls(value: boolean): void {
  try {
    localStorage.setItem(MINIMIZE_API_KEY, String(value));
  } catch (_) {}
}

export function getApiCallsSession(): number {
  try {
    const v = localStorage.getItem(API_CALLS_SESSION_KEY);
    return Math.max(0, parseInt(v || '0', 10));
  } catch {
    return 0;
  }
}

export function incrementApiCallsSession(): number {
  const n = getApiCallsSession() + 1;
  try {
    localStorage.setItem(API_CALLS_SESSION_KEY, String(n));
  } catch (_) {}
  return n;
}

export function resetApiCallsSession(): void {
  try {
    localStorage.setItem(API_CALLS_SESSION_KEY, '0');
  } catch (_) {}
}
