import type { WikiProfile, WorkspaceDoc } from '../types'
import { relationshipPhrase } from './relationships'
import { docContext } from './workspace'

/** Pages that still need a written summary — no body text at all. */
export function pagesNeedingBio(profiles: WikiProfile[]): WikiProfile[] {
  return profiles.filter((profile) => (profile.bio ?? '').trim().length === 0)
}

/** Pages whose summary was written by the model and never touched by a person. */
export function pagesWithAiBio(profiles: WikiProfile[]): WikiProfile[] {
  return profiles.filter((profile) => (profile.bioSource ?? 'ai') === 'ai' && (profile.bio ?? '').trim().length > 0)
}

/**
 * The evidence handed to the model when writing a page: the entity itself, its signals, its
 * relationships and the surrounding text of every document that mentions it. Kept deterministic
 * so the same page always reads from the same facts.
 */
export function bioContext(
  profile: WikiProfile,
  supporting: WorkspaceDoc[],
  relationships: { target: string; type: string; notes?: string }[] = profile.relationships,
): string {
  const relationshipLines = relationships.map((rel) => relationshipPhrase(profile.name, rel))
  return [
    `Entity: ${profile.name} (${profile.category}${profile.title ? `, ${profile.title}` : ''})`,
    'Known signals:',
    profile.keySignals.join('\n') || '(none)',
    'Known relationships:',
    relationshipLines.join('\n') || '(none)',
    'Supporting documents:',
    supporting.map((doc) => docContext(doc)).join('\n\n').slice(0, 18000),
  ].join('\n\n')
}

/** Sentence-long excerpt around a name, for showing a page's evidence inline. */
export function mentionSnippet(text: string, name: string, radius = 90): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  const index = clean.toLowerCase().indexOf(name.toLowerCase())
  if (index < 0) return clean.slice(0, radius * 2)
  const start = Math.max(0, index - radius)
  const end = Math.min(clean.length, index + name.length + radius)
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`
}

/**
 * Entities that share a sentence with this one, with the sentence as evidence. A weaker signal
 * than a typed relationship, so it is computed for reading only and never written to the vault.
 */
export function mentionedWith(
  profile: WikiProfile,
  docs: WorkspaceDoc[],
  others: string[],
  limit = 8,
): { name: string; evidence: string; file: string }[] {
  const results: { name: string; evidence: string; file: string }[] = []
  const seen = new Set<string>()
  const self = profile.name.toLowerCase()
  for (const doc of docs) {
    const text = (doc.text ?? '').replace(/\s+/g, ' ')
    if (!text || !text.toLowerCase().includes(self)) continue
    for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) {
      if (!sentence.toLowerCase().includes(self)) continue
      for (const other of others) {
        const key = other.toLowerCase()
        if (key === self || seen.has(key)) continue
        if (sentence.toLowerCase().includes(key)) {
          seen.add(key)
          results.push({ name: other, evidence: sentence.trim().slice(0, 240), file: doc.file.name })
        }
      }
      if (results.length >= limit) return results
    }
  }
  return results
}
