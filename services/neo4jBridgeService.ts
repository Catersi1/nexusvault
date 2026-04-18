/**
 * HTTP client for the optional local Neo4j bridge (server/neo4jBridge.mjs).
 * Configure base URL + optional API key in Settings (localStorage).
 */

import type { NexusVaultNeo4jPayload } from './nexusNeo4jVaultPayload';

const LS_BRIDGE_URL = 'nexus_neo4j_bridge_url';
const LS_BRIDGE_API_KEY = 'nexus_neo4j_bridge_api_key';
const LS_NEO4J_HEALTH = 'nexus_neo4j_health_snapshot';

export type Neo4jHealthSnapshot = {
  ok: boolean;
  message: string;
  neo4jUri?: string;
  /** Actual fetch base used (e.g. dev /neo4j-bridge proxy) */
  fetchBase?: string;
  at: number;
};

function isLocalBridge4747(u: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost):4747\/?$/i.test((u || '').trim());
}

/**
 * App is served on loopback port 3000 (Vite dev or `vite preview`) — `/neo4j-bridge` is proxied to 127.0.0.1:4747.
 * Do not use `import.meta.env.DEV` alone: preview builds are `PROD` but still need the proxy on :3000.
 */
function isNexusAppOnLocalPort3000(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1';
  return loopback && window.location.port === '3000';
}

/** Raw saved bridge URL for the Settings field (empty if using defaults). */
export function getNeo4jBridgeUrlSaved(): string {
  return localStorage.getItem(LS_BRIDGE_URL)?.trim() || '';
}

/**
 * URL the app uses for HTTP calls. In Vite dev, `http://127.0.0.1:4747` (or empty saved URL)
 * is rewritten to same-origin `/neo4j-bridge` so the browser avoids CORS failures.
 * @param draftFromInput optional unsaved text from the Settings input
 */
export function resolveNeo4jBridgeUrlForFetch(draftFromInput?: string): string {
  const draft = (draftFromInput ?? '').trim();
  const saved = getNeo4jBridgeUrlSaved();
  const effective = draft || saved;
  if (typeof window !== 'undefined' && isNexusAppOnLocalPort3000()) {
    if (!effective || isLocalBridge4747(effective)) {
      return `${window.location.origin}/neo4j-bridge`;
    }
  }
  if (effective) return effective;
  if (typeof window !== 'undefined' && isNexusAppOnLocalPort3000()) {
    return `${window.location.origin}/neo4j-bridge`;
  }
  return 'http://127.0.0.1:4747';
}

export function readNeo4jHealthSnapshot(): Neo4jHealthSnapshot | null {
  try {
    const raw = localStorage.getItem(LS_NEO4J_HEALTH);
    if (!raw) return null;
    const s = JSON.parse(raw) as Neo4jHealthSnapshot;
    if (typeof s?.ok !== 'boolean' || typeof s?.at !== 'number' || typeof s?.message !== 'string') return null;
    return s;
  } catch {
    return null;
  }
}

export function writeNeo4jHealthSnapshot(snapshot: Neo4jHealthSnapshot): void {
  try {
    localStorage.setItem(LS_NEO4J_HEALTH, JSON.stringify(snapshot));
  } catch {
    /* ignore */
  }
}

export function formatNeo4jHealthSnapshotMessage(s: Neo4jHealthSnapshot): string {
  const when = new Date(s.at).toLocaleString();
  const via = s.fetchBase ? ` · Via ${s.fetchBase}` : '';
  return `${s.message}${via} · Last checked ${when}`;
}

/** Initial Settings UI from last persisted health check. */
export function getInitialNeo4jHealthUi(): { status: 'idle' | 'ok' | 'error'; msg: string } {
  const s = readNeo4jHealthSnapshot();
  if (!s) return { status: 'idle', msg: '' };
  return { status: s.ok ? 'ok' : 'error', msg: formatNeo4jHealthSnapshotMessage(s) };
}

export type Neo4jGraphExport = {
  nodes: Array<{
    id: string;
    label: string;
    type?: string;
    evidenceDocIds?: string[];
  }>;
  links: Array<{
    source: string;
    target: string;
    type?: string;
    evidence?: string;
  }>;
};

/** Resolves to the URL used for bridge HTTP calls (see resolveNeo4jBridgeUrlForFetch). */
export function getNeo4jBridgeUrl(): string {
  return resolveNeo4jBridgeUrlForFetch();
}

export function setNeo4jBridgeUrl(url: string): void {
  const t = url.trim();
  if (t) localStorage.setItem(LS_BRIDGE_URL, t);
  else localStorage.removeItem(LS_BRIDGE_URL);
}

export function getNeo4jBridgeApiKey(): string {
  return localStorage.getItem(LS_BRIDGE_API_KEY)?.trim() || '';
}

export function setNeo4jBridgeApiKey(key: string): void {
  const t = key.trim();
  if (t) localStorage.setItem(LS_BRIDGE_API_KEY, t);
  else localStorage.removeItem(LS_BRIDGE_API_KEY);
}

function headers(): HeadersInit {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const key = getNeo4jBridgeApiKey();
  if (key) h['x-api-key'] = key;
  return h;
}

export async function neo4jBridgeHealth(baseUrl: string): Promise<{ ok: boolean; neo4jUri?: string; error?: string }> {
  const url = baseUrl.replace(/\/$/, '') + '/health';
  try {
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    const text = await res.text();
    let data = {} as { ok?: boolean; neo4jUri?: string; error?: string };
    try {
      data = JSON.parse(text) as typeof data;
    } catch {
      /* Vite/HTML error pages when proxy misconfigured */
    }
    if (!res.ok) {
      const fallback =
        res.status === 500 && !data.error
          ? 'Neo4j bridge unreachable (nothing listening on 127.0.0.1:4747). Run: NEO4J_PASSWORD=yourpass npm run neo4j-bridge'
          : '';
      return { ok: false, error: data.error || fallback || res.statusText || `HTTP ${res.status}` };
    }
    return { ok: !!data.ok, neo4jUri: data.neo4jUri, error: data.ok ? undefined : data.error };
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    if (/Failed to fetch|NetworkError|Load failed|ECONNREFUSED/i.test(raw)) {
      const proxyHint = isNexusAppOnLocalPort3000()
        ? ` Dev/preview on :3000 uses ${typeof window !== 'undefined' ? window.location.origin : ''}/neo4j-bridge → 127.0.0.1:4747.`
        : '';
      return {
        ok: false,
        error: `${raw}.${proxyHint} Start the bridge: NEO4J_PASSWORD=yourpass npm run neo4j-bridge (Neo4j must be running). Verify http://127.0.0.1:4747/health in a browser tab.`,
      };
    }
    return { ok: false, error: raw };
  }
}

export async function neo4jBridgeSync(
  baseUrl: string,
  data: Neo4jGraphExport
): Promise<{ ok: boolean; nodes?: number; links?: number; error?: string }> {
  const url = baseUrl.replace(/\/$/, '') + '/sync';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(data),
    });
    const j = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      nodes?: number;
      links?: number;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: j.error || res.statusText };
    return { ok: true, nodes: j.nodes, links: j.links };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function humanizeNeo4jFetchError(url: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const base = url.replace(/\/sync\/nexus-vault$/, '');
  if (/aborted|timeout|TimeoutError/i.test(msg)) {
    return `${msg} — Vault payload can be large; try again or reduce documents. Bridge: ${base}`;
  }
  if (/Failed to fetch|NetworkError|Load failed|ECONNREFUSED/i.test(msg)) {
    return [
      'Cannot reach the Neo4j bridge.',
      'Start: NEO4J_PASSWORD=yourpass npm run neo4j-bridge (Neo4j must be running).',
      `Request URL: ${base}`,
      isNexusAppOnLocalPort3000()
        ? 'On port 3000, requests use the Vite proxy /neo4j-bridge → 127.0.0.1:4747 unless Settings has a custom bridge URL.'
        : 'Set the correct bridge URL in Settings if the bridge runs on another host/port.',
    ].join(' ');
  }
  return `${msg} (${base})`;
}

export async function neo4jBridgeSyncNexusVault(
  baseUrl: string,
  payload: NexusVaultNeo4jPayload
): Promise<{
  ok: boolean;
  counts?: Record<string, number>;
  error?: string;
}> {
  const url = baseUrl.replace(/\/$/, '') + '/sync/nexus-vault';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180_000),
    });
    const text = await res.text();
    let j = {} as { ok?: boolean; counts?: Record<string, number>; error?: string };
    try {
      j = JSON.parse(text) as typeof j;
    } catch {
      if (!res.ok) {
        return {
          ok: false,
          error: `HTTP ${res.status}: ${text.slice(0, 400)}${text.length > 400 ? '…' : ''}`,
        };
      }
    }
    if (!res.ok) return { ok: false, error: j.error || text.slice(0, 300) || res.statusText };
    return { ok: true, counts: j.counts };
  } catch (e) {
    return { ok: false, error: humanizeNeo4jFetchError(url, e) };
  }
}

export type Neo4jNeighborEdge = {
  neighborId: string;
  neighborName: string;
  neighborType?: string;
  relType?: string;
  evidence?: string;
};

export type Neo4jNeighborRow = {
  centerId: string;
  centerName: string;
  centerType?: string;
  edges: Neo4jNeighborEdge[];
};

export async function neo4jBridgeNeighbors(
  baseUrl: string,
  name: string
): Promise<{ ok: boolean; matches?: Neo4jNeighborRow[]; error?: string }> {
  const url = baseUrl.replace(/\/$/, '') + '/query/neighbors';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ name }),
    });
    const j = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      matches?: Neo4jNeighborRow[];
      error?: string;
    };
    if (!res.ok) return { ok: false, error: j.error || res.statusText };
    return { ok: true, matches: j.matches || [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export type Neo4jPathNode = { id: string; name: string; type?: string };

export type Neo4jExportNode = { id: string; name?: string; type?: string; docIds?: string[] };
export type Neo4jExportRel = { source: string; target: string; type?: string; evidence?: string };

export type Neo4jVaultExportSnapshot = {
  documents: Array<{
    docId: string;
    title?: string;
    date?: string;
    status?: string;
    excerptPreview: string;
  }>;
  ragEntries: Array<{ id: string; title?: string; category?: string; preview: string }>;
  vectorChunks: Array<{ id: string; chunkType?: string; preview: string }>;
  wikis: Array<{
    id: string;
    name?: string;
    category?: string;
    valuation?: number;
    bioPreview: string;
  }>;
  caseNotes: Array<{ id: string; kind?: string; preview: string }>;
  manualSignals: Array<{ id: string; category?: string; value?: string }>;
  informationBits: Array<{ id: string; bitType?: string; preview: string }>;
};

export async function neo4jBridgeExportAll(
  baseUrl: string,
  opts?: { maxNodes?: number; maxRels?: number; includeVault?: boolean }
): Promise<{
  ok: boolean;
  nodes?: Neo4jExportNode[];
  relationships?: Neo4jExportRel[];
  limits?: { maxNodes: number; maxRels: number };
  vault?: Neo4jVaultExportSnapshot;
  error?: string;
}> {
  const q = new URLSearchParams();
  if (opts?.maxNodes != null) q.set('maxNodes', String(opts.maxNodes));
  if (opts?.maxRels != null) q.set('maxRels', String(opts.maxRels));
  if (opts?.includeVault) q.set('vault', '1');
  const suffix = q.toString() ? `?${q}` : '';
  const url = baseUrl.replace(/\/$/, '') + '/export' + suffix;
  try {
    const res = await fetch(url, { method: 'GET', headers: headers() });
    const j = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      nodes?: Neo4jExportNode[];
      relationships?: Neo4jExportRel[];
      limits?: { maxNodes: number; maxRels: number };
      vault?: Neo4jVaultExportSnapshot;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: j.error || res.statusText };
    return {
      ok: true,
      nodes: j.nodes || [],
      relationships: j.relationships || [],
      limits: j.limits,
      vault: j.vault,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function neo4jBridgePath(
  baseUrl: string,
  from: string,
  to: string,
  maxHops?: number
): Promise<{ ok: boolean; paths?: Array<{ nodes: Neo4jPathNode[]; hops: number }>; error?: string }> {
  const url = baseUrl.replace(/\/$/, '') + '/query/path';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ from, to, maxHops }),
    });
    const j = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      paths?: Array<{ nodes: Neo4jPathNode[]; hops: number }>;
      error?: string;
    };
    if (!res.ok) return { ok: false, error: j.error || res.statusText };
    return { ok: true, paths: j.paths || [] };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
