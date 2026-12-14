import type { DocumentData, ForensicWiki } from '../../types';
import { deserializeGraph, type SerializedGraphState } from '../GraphService';
import { normalizeEntityKey } from './entityAliases';

export type ProfileKind = 'People' | 'Places' | 'Organizations' | 'Other';

export const PROFILE_KINDS: ProfileKind[] = ['People', 'Places', 'Organizations', 'Other'];

function kindFromLabel(label: string): ProfileKind | null {
  if (label === 'location' || label === 'place' || label.includes('location') || label.includes('place')) return 'Places';
  if (label === 'organization' || label === 'org' || label === 'gov' || label.includes('organization')) return 'Organizations';
  if (label === 'person' || label.includes('person') || label.includes('people') || label === 'subject') return 'People';
  return null;
}

export function profileKind(input: { entityType?: string; wikiCategory?: string }): ProfileKind {
  const category = (input.wikiCategory || '').trim().toLowerCase();
  const type = (input.entityType || '').trim().toLowerCase();
  return (category && kindFromLabel(category)) || kindFromLabel(type) || 'Other';
}

export type ProfileEntry = {
  name: string;
  kind: ProfileKind;
  titles: string[];
};

/**
 * One card per name. A wiki category wins over a guessed entity type so a
 * person who was also extracted as an organization stays with the wiki.
 */
/** The graph's surviving label when this name was merged in as an alias. */
export function canonicalProfileName(serialized: SerializedGraphState | null, name: string): string {
  const graph = deserializeGraph(serialized);
  if (!graph) return name.trim();
  const key = normalizeEntityKey(name);
  let label = name.trim();
  graph.forEachNode((_id, attrs) => {
    const names = [attrs.label || '', ...(attrs.aliases || [])];
    if (attrs.label && names.some((item) => normalizeEntityKey(item) === key)) label = attrs.label;
  });
  return label;
}

export function collectProfiles(
  documents: Pick<DocumentData, 'entities' | 'locations'>[],
  wikis: Pick<ForensicWiki, 'name' | 'category'>[],
  titlesFor: (name: string) => string[],
  canonical: (name: string) => string = (name) => name.trim()
): ProfileEntry[] {
  const byName = new Map<string, { name: string; entityType?: string; wikiCategory?: string }>();
  const remember = (name: string, patch: { entityType?: string; wikiCategory?: string }) => {
    const trimmed = canonical(name).trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    const current = byName.get(key) || { name: trimmed };
    byName.set(key, {
      name: current.name,
      entityType: patch.entityType || current.entityType,
      wikiCategory: patch.wikiCategory || current.wikiCategory,
    });
  };
  for (const wiki of wikis) remember(wiki.name, { wikiCategory: wiki.category });
  for (const doc of documents) {
    for (const entity of doc.entities || []) remember(entity.name, { entityType: entity.type });
    for (const place of doc.locations || []) remember(place.name, { entityType: 'Location' });
  }
  return [...byName.values()]
    .map((entry) => ({
      name: entry.name,
      kind: profileKind(entry),
      titles: titlesFor(entry.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
