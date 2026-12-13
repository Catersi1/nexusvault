import path from 'path';
import { describe, expect, it } from 'vitest';
import { isPathInsideRoot } from './safePath';

describe('isPathInsideRoot', () => {
  const root = path.join('/tmp', 'xenova');

  it('allows files inside the model root', () => {
    expect(isPathInsideRoot(root, path.join(root, 'Xenova', 'config.json'))).toBe(true);
  });

  it('rejects a sibling directory that only shares the prefix', () => {
    expect(isPathInsideRoot(root, '/tmp/xenova-other/secret.txt')).toBe(false);
    expect(isPathInsideRoot(root, path.join(root, '..', 'other.txt'))).toBe(false);
  });
});
