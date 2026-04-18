/** Local API URL for LM Studio / vision (stored in localStorage). */

export const NEXUS_LOCAL_API_URL_KEY = 'nexus_local_api_url';
export const NEXUS_LOCAL_API_URL_DEFAULT = 'http://localhost:1234/v1';

export function getNexusLocalApiUrl(): string {
  if (typeof localStorage === 'undefined') return NEXUS_LOCAL_API_URL_DEFAULT;
  return localStorage.getItem(NEXUS_LOCAL_API_URL_KEY) || NEXUS_LOCAL_API_URL_DEFAULT;
}

/** App served on loopback port 3000 (Vite dev or preview) — `/lmstudio` is proxied to LM Studio. */
function isNexusViteOnPort3000(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1';
  return loopback && window.location.port === '3000';
}

/** Base URL to use for LM Studio requests. On local Vite :3000, if settings point at :1234, use same-origin `/lmstudio` proxy (avoids CORS). */
export function getEffectiveLmStudioBaseUrl(): string {
  const raw = getNexusLocalApiUrl().replace(/\/$/, '');
  if (typeof window === 'undefined') return raw;
  const normalized = raw.replace(/\/v1$/, '').toLowerCase();
  const isLocal1234 = normalized === 'http://localhost:1234' || normalized === 'http://127.0.0.1:1234';
  if (isLocal1234 && isNexusViteOnPort3000()) {
    return `${window.location.origin}/lmstudio/v1`;
  }
  return raw;
}

export function setNexusLocalApiUrl(url: string): void {
  localStorage.setItem(NEXUS_LOCAL_API_URL_KEY, (url || '').trim() || NEXUS_LOCAL_API_URL_DEFAULT);
}
