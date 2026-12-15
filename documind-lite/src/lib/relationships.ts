import type { StanceType, WikiRelationship } from '../types'

/**
 * A defined way two wiki pages can be connected. The label is the verb on this page.
 * The inverse is the verb written on the other page, so "Ada works for Acme" is also
 * "Acme employs Ada".
 */
export interface RelationshipKind {
  id: string
  label: string
  inverseId: string
  stance: StanceType
  match: RegExp
}

export const RELATIONSHIP_KINDS: RelationshipKind[] = [
  { id: 'works-for', label: 'works for', inverseId: 'employs', stance: 'Pro', match: /works for|employed by|employee of|reports to|manages/i },
  { id: 'employs', label: 'employs', inverseId: 'works-for', stance: 'Pro', match: /\bemploys\b|\bhires\b|\bhired\b/i },
  { id: 'owns', label: 'owns', inverseId: 'owned-by', stance: 'Pro', match: /\bowns\b|owner of|acquired/i },
  { id: 'owned-by', label: 'owned by', inverseId: 'owns', stance: 'Pro', match: /owned by|subsidiary of/i },
  { id: 'member-of', label: 'member of', inverseId: 'has-member', stance: 'Pro', match: /member of/i },
  { id: 'has-member', label: 'has member', inverseId: 'member-of', stance: 'Pro', match: /has member/i },
  { id: 'located-in', label: 'located in', inverseId: 'location-of', stance: 'Neutral', match: /located (at|in)|based in|lives in|resides/i },
  { id: 'location-of', label: 'location of', inverseId: 'located-in', stance: 'Neutral', match: /location of/i },
  { id: 'paid', label: 'paid', inverseId: 'paid-by', stance: 'Pro', match: /\bpaid\b|payment to|\bbilled\b/i },
  { id: 'paid-by', label: 'paid by', inverseId: 'paid', stance: 'Pro', match: /paid by/i },
  { id: 'represents', label: 'represents', inverseId: 'represented-by', stance: 'Pro', match: /represents|counsel for|attorney for|agent for/i },
  { id: 'represented-by', label: 'represented by', inverseId: 'represents', stance: 'Pro', match: /represented by/i },
  { id: 'supplies', label: 'supplies', inverseId: 'supplied-by', stance: 'Pro', match: /\bsupplies\b|supplier of|vendor for/i },
  { id: 'supplied-by', label: 'supplied by', inverseId: 'supplies', stance: 'Pro', match: /supplied by/i },
  { id: 'family', label: 'related to', inverseId: 'family', stance: 'Friend', match: /spouse|sibling|parent|child of|famil|married|relative/i },
  { id: 'friend', label: 'friend of', inverseId: 'friend', stance: 'Friend', match: /\bfriend/i },
  { id: 'colleague', label: 'works with', inverseId: 'colleague', stance: 'Friend', match: /colleague|works with|\bpartner\b|\ball(y|ies)\b/i },
  { id: 'supports', label: 'supports', inverseId: 'supported-by', stance: 'Pro', match: /support\w*|endorse\w*|\bbacked\b/i },
  { id: 'supported-by', label: 'supported by', inverseId: 'supports', stance: 'Pro', match: /supported by/i },
  { id: 'opposes', label: 'opposes', inverseId: 'opposed-by', stance: 'Opposition', match: /oppos\w*|against|rival\w*|dispute\w*|sues|lawsuit|accus\w*|denies/i },
  { id: 'opposed-by', label: 'opposed by', inverseId: 'opposes', stance: 'Opposition', match: /opposed by/i },
  { id: 'associated', label: 'associated with', inverseId: 'associated', stance: 'Neutral', match: /^$/ },
]

const byId = new Map(RELATIONSHIP_KINDS.map((kind) => [kind.id, kind]))

export function relationshipKind(id: string | undefined): RelationshipKind | undefined {
  if (!id) return undefined
  return byId.get(id)
}

/** Match a document predicate to a defined kind. Unknown words stay "associated with". */
export function classifyPredicate(predicate: string): RelationshipKind {
  const text = predicate.trim()
  for (const kind of RELATIONSHIP_KINDS) {
    if (kind.id === 'associated') continue
    if (kind.match.test(text)) return kind
  }
  return byId.get('associated')!
}

/** The verb a reader should see. A defined kind wins; older pages fall back to their note, then the stance. */
export function relationshipVerb(rel: { kind?: string; type: string; notes?: string }): string {
  const kind = relationshipKind(rel.kind)
  if (kind) return kind.label
  const note = rel.notes?.trim()
  if (note) return note
  return rel.type.toLowerCase()
}

/** "Ada Lovelace works for Analytical Engine". */
export function relationshipPhrase(subject: string, rel: { target: string; kind?: string; type: string; notes?: string }): string {
  return `${subject} ${relationshipVerb(rel)} ${rel.target}`
}

/** The document's own words, when they say more than the defined verb. */
export function relationshipEvidence(rel: Pick<WikiRelationship, 'kind' | 'notes'>): string {
  const note = rel.notes?.trim()
  if (!note) return ''
  const kind = relationshipKind(rel.kind)
  if (kind && note.toLowerCase() === kind.label.toLowerCase()) return ''
  return note
}

export function makeRelationship(target: string, kindId: string, notes?: string): WikiRelationship {
  const kind = relationshipKind(kindId) ?? relationshipKind('associated')!
  const detail = notes?.trim()
  return {
    target: target.trim(),
    type: kind.stance,
    kind: kind.id,
    notes: detail || undefined,
  }
}

/** The same fact written from the other page. */
export function inverseRelationship(subject: string, rel: WikiRelationship): WikiRelationship {
  const kind = relationshipKind(rel.kind)
  const inverse = relationshipKind(kind?.inverseId) ?? relationshipKind('associated')!
  return {
    target: subject.trim(),
    type: inverse.stance,
    kind: inverse.id,
    notes: rel.notes,
  }
}

/** True when two links are the same fact, so a second pass does not stack a duplicate. */
export function sameRelationship(a: WikiRelationship, b: WikiRelationship): boolean {
  if (a.target.trim().toLowerCase() !== b.target.trim().toLowerCase()) return false
  if (a.kind && b.kind) return a.kind === b.kind
  const noteA = (a.notes ?? '').trim().toLowerCase()
  const noteB = (b.notes ?? '').trim().toLowerCase()
  if (noteA && noteA === noteB) return true
  return !a.kind && !b.kind && !noteA && !noteB && a.type === b.type
}
