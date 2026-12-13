import type { SerializedGraphState } from '../GraphService';
import { createLocalGraphStore } from './localGraphStore';

/** Link lines for names the question already mentions. Built only from the local graph. */
export function graphLinesForQuestion(serialized: SerializedGraphState | null, question: string): string[] {
  const store = createLocalGraphStore(serialized);
  const terms = question.toLowerCase().split(/\s+/).filter((term) => term.length > 2);
  if (terms.length === 0) return [];
  const nodes = store.snapshot().nodes.filter((node) => {
    const haystack = [node.label, ...(node.aliases || [])].join(' ').toLowerCase();
    return terms.some((term) => haystack.includes(term));
  }).slice(0, 4);
  const labels = new Map(store.snapshot().nodes.map((node) => [node.id, node.label]));
  return nodes.flatMap((node) => {
    const links = store.neighbors(node.id).slice(0, 6);
    if (links.length === 0) return [];
    const rendered = links.map((edge) => {
      const other = edge.source === node.id ? edge.target : edge.source;
      return `${labels.get(other) || other} (${edge.type})`;
    });
    return [`${node.label}: ${rendered.join('; ')}`];
  });
}
