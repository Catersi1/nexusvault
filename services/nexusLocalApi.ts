/** Local API URL for LM Studio / vision (stored in localStorage). */

export const NEXUS_LOCAL_API_URL_KEY = 'nexus_local_api_url';
export const NEXUS_LOCAL_API_URL_DEFAULT = 'http://localhost:1234/v1';

export function getNexusLocalApiUrl(): string {
  if (typeof localStorage === 'undefined') return NEXUS_LOCAL_API_URL_DEFAULT;
  return localStorage.getItem(NEXUS_LOCAL_API_URL_KEY) || NEXUS_LOCAL_API_URL_DEFAULT;
}

/** Base URL to use for LM Studio requests. In dev, if the configured URL is localhost:1234, use the Vite proxy (same-origin) to avoid CORS. */
export function getEffectiveLmStudioBaseUrl(): string {
  const raw = getNexusLocalApiUrl().replace(/\/$/, '');
  if (typeof window === 'undefined') return raw;
  const normalized = raw.replace(/\/v1$/, '').toLowerCase();
  const isLocal1234 = normalized === 'http://localhost:1234' || normalized === 'http://127.0.0.1:1234';
  if (isLocal1234 && window.location.origin.includes('localhost:3000')) {
    return `${window.location.origin}/lmstudio/v1`;
  }
  return raw;
}

export function setNexusLocalApiUrl(url: string): void {
  localStorage.setItem(NEXUS_LOCAL_API_URL_KEY, (url || '').trim() || NEXUS_LOCAL_API_URL_DEFAULT);
}
