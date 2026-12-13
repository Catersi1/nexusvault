import { describe, expect, it } from 'vitest';
import type { LocalGraphNode } from './localGraphStore';
import { filterGraphNodes } from './filterGraphNodes';

const nodes: LocalGraphNode[] = [
  { id: 'elena_vargas', label: 'Elena Vargas', type: 'Person', evidenceDocIds: ['letter-1'], aliases: ['Vargas, Elena'] },
  { id: 'harbor_foundation', label: 'Harbor Foundation', type: 'Org', evidenceDocIds: ['letter-1'], aliases: [] },
];

describe('filterGraphNodes', () => {
  it('filters by type and matches an alias', () => {
    expect(filterGraphNodes(nodes, '', 'Org').map((node) => node.label)).toEqual(['Harbor Foundation']);
    expect(filterGraphNodes(nodes, 'vargas, elena', 'All').map((node) => node.id)).toEqual(['elena_vargas']);
    expect(filterGraphNodes(nodes, 'harbor', 'Person')).toEqual([]);
  });
});
