import { describe, expect, it } from 'vitest';
import { isAllowedBridgeOrigin } from './bridgeCors.mjs';

describe('isAllowedBridgeOrigin', () => {
  it('allows missing origins and loopback pages', () => {
    expect(isAllowedBridgeOrigin(undefined)).toBe(true);
    expect(isAllowedBridgeOrigin('http://127.0.0.1:3000')).toBe(true);
    expect(isAllowedBridgeOrigin('http://localhost:3000')).toBe(true);
  });

  it('rejects public websites', () => {
    expect(isAllowedBridgeOrigin('https://evil.example')).toBe(false);
    expect(isAllowedBridgeOrigin('not a url')).toBe(false);
  });
});
