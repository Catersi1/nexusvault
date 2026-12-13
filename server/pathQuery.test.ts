import { describe, expect, it } from 'vitest';
import { pathQueryForHops } from './pathQuery.mjs';

describe('pathQueryForHops', () => {
  it('uses a fixed hop range and ignores text that is not a hop count', () => {
    expect(pathQueryForHops(3)).toContain('*..3]');
    expect(pathQueryForHops(99)).toContain('*..15]');
    expect(pathQueryForHops('1; MATCH (n) DETACH DELETE n')).toContain('*..8]');
    expect(pathQueryForHops('1; MATCH (n) DETACH DELETE n')).not.toContain('DETACH');
  });
});
