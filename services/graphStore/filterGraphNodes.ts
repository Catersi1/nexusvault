import type { LocalGraphNode } from './localGraphStore';

export function filterGraphNodes(nodes: LocalGraphNode[], query: string, type: string): LocalGraphNode[] {
  const q = query.trim().toLowerCase();
  return nodes.filter((node) => {
    if (type && type !== 'All' && node.type !== type) return false;
    if (!q) return true;
    const haystack = [node.label, node.id, ...(node.aliases || [])].join('\n').toLowerCase();
    return haystack.includes(q);
  });
}
