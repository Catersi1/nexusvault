/**
 * Shared "hidden from Intel Registry" list.
 * When a user removes an item from the Wiki tab registry, it is hidden here
 * so it also disappears from the Canvas tab Intelligence Bank.
 */

export const REGISTRY_HIDDEN_KEY = 'nexus_registry_hidden';

export function registryNamesFromJson(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((item): item is string => typeof item === 'string' && item.length > 0));
  } catch {
    return new Set();
  }
}

export function loadRegistryHidden(): Set<string> {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(REGISTRY_HIDDEN_KEY) : null;
    return registryNamesFromJson(raw);
  } catch {
    return new Set();
  }
}

export function saveRegistryHidden(set: Set<string>): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(REGISTRY_HIDDEN_KEY, JSON.stringify([...set]));
}
