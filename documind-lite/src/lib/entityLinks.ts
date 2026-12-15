import { containsEntityKey, entityKey } from './entityClean'
import type { StanceType, WikiRelationship, WorkspaceDoc } from '../types'

const OPPOSITION_RE = /(oppos\w*|against|rival\w*|dispute\w*|conflict\w*|enemy|adversar\w*|sues|lawsuit|owes|denies|accus\w*)/i
const PRO_RE = /(support\w*|all(y|ies)|partner\w*|backed|endorse\w*|supplies|employs|owns|represents|manages|works for)/i
const FRIEND_RE = /(friend\w*|famil\w*|spouse|sibling|relative\w*|colleague\w*)/i

/** Coarse stance label for a document predicate; unknown predicates stay Neutral. */
export const inferStance = (predicate: string): StanceType => {
  if (OPPOSITION_RE.test(predicate)) return 'Opposition'
  if (FRIEND_RE.test(predicate)) return 'Friend'
  if (PRO_RE.test(predicate)) return 'Pro'
  return 'Neutral'
}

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
    if (list.some((r) => r.target.toLowerCase() === rel.target.toLowerCase() && r.type === rel.type)) return
    list.push(rel)
    byName.set(key, list)
  }
  for (const doc of docs) {
    for (const triple of doc.extraction?.relationships ?? []) {
      const subject = resolve(triple.subject)
      const object = resolve(triple.object)
      if (!subject || !object || subject.toLowerCase() === object.toLowerCase()) continue
      const type = inferStance(triple.predicate)
      add(subject, { target: object, type, notes: triple.predicate })
      add(object, { target: subject, type, notes: triple.predicate })
    }
  }
  return byName
}
