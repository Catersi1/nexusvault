import { containsEntityKey, entityKey } from './entityClean'
import { classifyPredicate, inverseRelationship, makeRelationship } from './relationships'
import type { StanceType, WikiRelationship, WorkspaceDoc } from '../types'

/** Coarse stance label for a document predicate; unknown predicates stay Neutral. */
export const inferStance = (predicate: string): StanceType => classifyPredicate(predicate).stance

/**
 * Turn document relationship triples into entity↔entity links, resolved against the
 * vault's known entities. Keyed by lowercased entity name.
 */
export function deriveLinks(
  docs: WorkspaceDoc[],
  registry: Map<string, string>,
): Map<string, WikiRelationship[]> {
  const byName = new Map<string, WikiRelationship[]>()
  const resolve = (value: string): string | undefined => {
    const key = entityKey(value)
    if (!key) return undefined
    const exact = registry.get(key)
    if (exact) return exact
    for (const [registryKey, name] of registry) {
      if (containsEntityKey(registryKey, key) || containsEntityKey(key, registryKey)) return name
    }
    return undefined
  }
  const add = (from: string, rel: WikiRelationship) => {
    const key = from.toLowerCase()
    const list = byName.get(key) ?? []
    if (list.some((r) => r.target.toLowerCase() === rel.target.toLowerCase() && r.kind === rel.kind)) return
    list.push(rel)
    byName.set(key, list)
  }
  for (const doc of docs) {
    for (const triple of doc.extraction?.relationships ?? []) {
      const subject = resolve(triple.subject)
      const object = resolve(triple.object)
      if (!subject || !object || subject.toLowerCase() === object.toLowerCase()) continue
      const kind = classifyPredicate(triple.predicate)
      const forward = makeRelationship(object, kind.id, triple.predicate)
      add(subject, forward)
      add(object, inverseRelationship(subject, forward))
    }
  }
  return byName
}
