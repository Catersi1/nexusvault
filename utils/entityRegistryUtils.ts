import type { EntityRegistry, ManualSignal } from '../types';

/**
 * Single canonical form for registry lookups, pin checks, and deduping.
 * NFKC + lowercase + trimmed + collapsed whitespace + light trailing punctuation trim.
 */
export function normalizeRegistryKey(raw: string): string {
  if (raw == null || typeof raw !== 'string') return '';
  try {
    let s = raw.normalize('NFKC').trim().toLowerCase();
    s = s.replace(/\u00a0/g, ' ');
    s = s.replace(/[,;.]+$/g, '').trim();
    s = s.replace(/\s+/g, ' ');
    return s;
  } catch {
    return raw.trim().toLowerCase().replace(/\s+/g, ' ');
  }
}

function preferLongerDisplayName(a: string, b: string): string {
  const ta = (a || '').trim();
  const tb = (b || '').trim();
  if (tb.length > ta.length) return tb;
  return ta || tb;
}

function registryStructuralEquals(a: EntityRegistry, b: EntityRegistry): boolean {
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length) return false;
  for (let i = 0; i < ka.length; i++) {
    if (ka[i] !== kb[i]) return false;
    const ea = a[ka[i]];
    const eb = b[kb[i]];
    if (!ea || !eb) return false;
    if (ea.name !== eb.name || ea.category !== eb.category || (ea.notes || '') !== (eb.notes || '')) return false;
  }
  return true;
}

/**
 * Collapse duplicate registry rows that normalize to the same key.
 * Keys in the returned registry are always the canonical normalizeRegistryKey(name).
 */
export function dedupeEntityRegistry(reg: EntityRegistry | null | undefined): {
  registry: EntityRegistry;
  repaired: boolean;
  mergedDuplicateCount: number;
} {
  const input = reg && typeof reg === 'object' ? reg : {};
  const out: EntityRegistry = {};
  let mergedDuplicateCount = 0;

  for (const [storedKey, entry] of Object.entries(input)) {
    if (!entry || typeof entry !== 'object') continue;
    const category = entry.category ?? 'Person';
    const name = typeof entry.name === 'string' ? entry.name : '';
    const canon = normalizeRegistryKey(name || storedKey);
    if (!canon) continue;

    if (out[canon]) {
      mergedDuplicateCount += 1;
      const prev = out[canon];
      out[canon] = {
        name: preferLongerDisplayName(prev.name, name),
        category: prev.category,
        notes: prev.notes || entry.notes,
      };
    } else {
      out[canon] = {
        name: name.trim() || canon,
        category,
        notes: entry.notes,
      };
    }
  }

  const repaired = mergedDuplicateCount > 0 || !registryStructuralEquals(input, out);
  return { registry: out, repaired, mergedDuplicateCount };
}

export function dedupeManualSignals(signals: ManualSignal[]): ManualSignal[] {
  const seen = new Set<string>();
  const out: ManualSignal[] = [];
  for (const s of signals) {
    const k = `${s.category}|${normalizeRegistryKey(s.value || '')}`;
    if (!normalizeRegistryKey(s.value || '')) {
      out.push(s);
      continue;
    }
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

const ENTITY_LIKE_CATEGORIES: ManualSignal['category'][] = ['Person', 'Entity', 'Author', 'Publisher'];
const ENTITY_LIKE_RANK: Partial<Record<ManualSignal['category'], number>> = {
  Person: 0,
  Entity: 1,
  Author: 2,
  Publisher: 3,
};

function entityLikeRank(c: ManualSignal['category']): number {
  return ENTITY_LIKE_RANK[c] ?? 99;
}

/**
 * Merges Person/Entity/Author/Publisher rows that share the same normalized value (common when NER
 * adds both Person and Entity for one name). Preserves first-seen order; keeps best category rank.
 */
function mergeEntityLikeSubjectsByValue(strict: ManualSignal[]): ManualSignal[] {
  const groups = new Map<string, ManualSignal[]>();
  for (const s of strict) {
    const nk = normalizeRegistryKey(s.value || '');
    if (!nk || !ENTITY_LIKE_CATEGORIES.includes(s.category)) continue;
    const g = groups.get(nk);
    if (g) g.push(s);
    else groups.set(nk, [s]);
  }

  const seenNk = new Set<string>();
  const out: ManualSignal[] = [];
  for (const s of strict) {
    const nk = normalizeRegistryKey(s.value || '');
    if (!nk || !ENTITY_LIKE_CATEGORIES.includes(s.category)) {
      out.push(s);
      continue;
    }
    if (seenNk.has(nk)) continue;
    seenNk.add(nk);
    const group = groups.get(nk)!;
    if (group.length === 1) {
      out.push(group[0]);
      continue;
    }
    const sorted = [...group].sort((a, b) => entityLikeRank(a.category) - entityLikeRank(b.category));
    const primary = sorted[0];
    const bits = new Set<string>([...(primary.linkedBitIds || [])]);
    let anyManual = !primary.autoDetected;
    for (let i = 1; i < sorted.length; i++) {
      sorted[i].linkedBitIds?.forEach((id) => bits.add(id));
      if (!sorted[i].autoDetected) anyManual = true;
    }
    out.push({
      ...primary,
      linkedBitIds: [...bits],
      autoDetected: anyManual ? false : primary.autoDetected,
    });
  }
  return out;
}

/** Strict category|value dedupe, then collapse entity-like rows that only differ by category. */
export function dedupeManualSignalsAggressive(signals: ManualSignal[]): ManualSignal[] {
  return mergeEntityLikeSubjectsByValue(dedupeManualSignals(signals));
}

export type MergeEntitiesOptions = {
  /** Do not add auto-extracted entities whose canonical name is already globally pinned. */
  skipIfPinnedKey?: Set<string>;
  /** Do not add Person/Entity rows whose `category|normalizedName` was removed by the user (re-Process). */
  suppressEntityKeys?: Set<string>;
};

/**
 * Merge NER/heuristic entities into manual signals using canonical keys; optional skip for pinned names.
 * Output is deduped by category|canonical value.
 */
export function mergeEntitiesIntoManualSignals(
  existing: ManualSignal[],
  entities: { name: string; type: string }[],
  options?: MergeEntitiesOptions
): ManualSignal[] {
  const sigKey = (s: ManualSignal) => `${s.category}|${normalizeRegistryKey(s.value || '')}`;
  const existingKeys = new Set(existing.map(sigKey));
  const added: ManualSignal[] = [];
  const skip = options?.skipIfPinnedKey;
  const suppressEntity = options?.suppressEntityKeys;

  for (const e of entities) {
    const name = e.name.trim();
    if (!name) continue;
    const category: ManualSignal['category'] = e.type === 'Person' ? 'Person' : 'Entity';
    const nk = normalizeRegistryKey(name);
    if (!nk) continue;
    if (skip?.has(nk)) continue;
    if (suppressEntity?.has(`${category}|${nk}`)) continue;
    if (existingKeys.has(`${category}|${nk}`)) continue;
    existingKeys.add(`${category}|${nk}`);
    added.push({
      id: `sig-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      category,
      value: name,
      autoDetected: true,
      bias: 'Neutral',
      politicalBias: 'None',
      trustScore: 50,
      priorConvictions: 'Unknown',
      linkedBitIds: [],
    });
  }

  return dedupeManualSignalsAggressive([...existing, ...added]);
}

export function applyEntityRegistryToSignals(
  signals: ManualSignal[],
  registry: EntityRegistry | null | undefined
): ManualSignal[] {
  if (!registry || Object.keys(registry).length === 0) return signals;
  return signals.map((sig) => {
    const key = normalizeRegistryKey(sig.value || '');
    if (!key) return sig;
    const entry = registry[key];
    if (!entry) return sig;
    if (sig.category === entry.category) return sig;
    return { ...sig, category: entry.category };
  });
}
