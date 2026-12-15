import type { WikiProfile as Profile, WikiRelationship } from '../types'
import { deleteRevision, loadRevisions, saveRevision, type WikiRevision } from './vault'

/** How many states of one page are kept. Enough to undo a bad run, small enough to stay light. */
export const MAX_REVISIONS = 20

type SnapshotFields = Pick<Profile, 'bio' | 'keySignals' | 'relationships' | 'title' | 'verifiedAt' | 'bioSource' | 'bioModel'>

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function sameRelationships(a: WikiRelationship[], b: WikiRelationship[]) {
  if (a.length !== b.length) return false
  return a.every((rel, index) => {
    const other = b[index]
    return rel.target === other.target && rel.type === other.type && (rel.notes ?? '') === (other.notes ?? '')
  })
}

/** True when a page's readable content changed — the id and supporting docs do not count. */
export function revisionDiffers(a: SnapshotFields, b: SnapshotFields): boolean {
  return (
    (a.bio ?? '') !== (b.bio ?? '') ||
    (a.title ?? '') !== (b.title ?? '') ||
    (a.verifiedAt ?? '') !== (b.verifiedAt ?? '') ||
    (a.bioSource ?? 'ai') !== (b.bioSource ?? 'ai') ||
    (a.bioModel ?? '') !== (b.bioModel ?? '') ||
    !sameList(a.keySignals ?? [], b.keySignals ?? []) ||
    !sameRelationships(a.relationships ?? [], b.relationships ?? [])
  )
}

/** What produced the change, so history reads as a story rather than a list of blobs. */
export function revisionSource(prev: SnapshotFields, next: SnapshotFields): WikiRevision['source'] {
  if ((prev.verifiedAt ?? '') !== (next.verifiedAt ?? '')) return 'verify'
  if ((prev.bio ?? '') !== (next.bio ?? '') && (next.bioSource ?? 'ai') === 'ai') return 'ai'
  return 'edit'
}

let counter = 0
const nextId = () => `rev-${Date.now().toString(36)}-${(counter++).toString(36)}`

/** A saved state of a page. */
export function snapshotOf(profile: Profile, source: WikiRevision['source'], at = new Date().toISOString()): WikiRevision {
  return {
    id: nextId(),
    profileId: profile.id,
    profileName: profile.name,
    at,
    source,
    bio: profile.bio ?? '',
    keySignals: [...(profile.keySignals ?? [])],
    relationships: (profile.relationships ?? []).map((rel) => ({ ...rel })),
    title: profile.title,
    verifiedAt: profile.verifiedAt,
    bioSource: profile.bioSource,
    bioModel: profile.bioModel,
  }
}

/** The fields a restore writes back. Identity, sources and review bookkeeping are left alone. */
export function revisionToPatch(revision: WikiRevision): Partial<Profile> {
  return {
    bio: revision.bio,
    keySignals: [...revision.keySignals],
    relationships: revision.relationships.map((rel) => ({ ...rel })),
    title: revision.title,
    verifiedAt: revision.verifiedAt,
    bioSource: revision.bioSource,
    bioModel: revision.bioModel,
    lastUpdated: new Date().toISOString(),
  }
}

/**
 * A burst of saves (the model writing, then a person trimming a word) should not bury the useful
 * history: a state identical to the newest one, or one saved seconds after it with the same source,
 * is skipped.
 */
export function shouldStore(newest: WikiRevision | undefined, candidate: WikiRevision, windowMs = 20000): boolean {
  if (!newest) return true
  const sameContent =
    (newest.bio ?? '') === candidate.bio &&
    sameList(newest.keySignals ?? [], candidate.keySignals ?? []) &&
    sameRelationships(newest.relationships ?? [], candidate.relationships ?? []) &&
    (newest.title ?? '') === (candidate.title ?? '') &&
    (newest.verifiedAt ?? '') === (candidate.verifiedAt ?? '')
  if (sameContent) return false
  const gap = Math.abs(new Date(candidate.at).getTime() - new Date(newest.at).getTime())
  return !(newest.source === candidate.source && gap < windowMs)
}

/** Keep the newest `keep` states, dropping the oldest. */
export function trimRevisions(revisions: WikiRevision[], keep = MAX_REVISIONS): WikiRevision[] {
  const sorted = [...revisions].sort((a, b) => b.at.localeCompare(a.at))
  return sorted.slice(0, Math.max(1, keep))
}

/** What a history row shows: the source, the time, and the start of what the page said. */
export function revisionLabel(revision: WikiRevision): string {
  const source =
    revision.source === 'ai'
      ? revision.bioModel?.trim() || 'model'
      : revision.source === 'verify'
        ? 'verified'
        : revision.source === 'restore'
          ? 'restored'
          : 'edited'
  const when = new Date(revision.at).toLocaleString()
  const text = (revision.bio || revision.keySignals.join(', ') || '(empty page)').replace(/\s+/g, ' ')
  return `${source} · ${when} — ${text.slice(0, 120)}${text.length > 120 ? '…' : ''}`
}

/**
 * Keep the state of a page before a change. Identical or immediately repeated states are skipped, and
 * old ones are dropped past the cap, so history stays short enough to read.
 */
export async function recordRevision(profile: Profile, source: WikiRevision['source']): Promise<void> {
  try {
    const existing = await loadRevisions(profile.id)
    const candidate = snapshotOf(profile, source)
    if (!shouldStore(existing[0], candidate)) return
    await saveRevision(candidate)
    const overflow = trimRevisions([candidate, ...existing])
    const kept = new Set(overflow.map((revision) => revision.id))
    await Promise.all(
      [candidate, ...existing].filter((revision) => !kept.has(revision.id)).map((revision) => deleteRevision(revision.id)),
    )
  } catch {
    // History is a safety net, never a reason to block an edit.
  }
}
