import { describe, expect, it, vi } from 'vitest';
import { GeminiService } from './geminiService';
import { registryNamesFromJson } from './registryHidden';
import { parseVaultBundle } from './vaultService';

describe('parseVaultBundle', () => {
  it('accepts an object and rejects a file that would wipe the vault', () => {
    expect(parseVaultBundle('{"documents":[]}')).toEqual({ documents: [] });
    expect(() => parseVaultBundle('[]')).toThrow(/JSON object/);
    expect(() => parseVaultBundle('{"documents":{}}')).toThrow(/array/);
  });
});

describe('registryNamesFromJson', () => {
  it('keeps only non-empty strings', () => {
    expect([...registryNamesFromJson('["Ada", 1, "", null, "Bea"]')]).toEqual(['Ada', 'Bea']);
    expect(registryNamesFromJson('{"not":"a list"}').size).toBe(0);
  });
});

describe('geocodeLocations', () => {
  it('does not send names to Nominatim while offline', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const previous = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    try {
      const result = await GeminiService.geocodeLocations(['Chicago']);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(result).toEqual([{ name: 'Chicago', lat: 0, lng: 0 }]);
    } finally {
      fetchSpy.mockRestore();
      Object.defineProperty(globalThis, 'navigator', { value: previous, configurable: true });
    }
  });
});
