import type { WikiProfile, WorkspaceDoc } from '../types'
import { entityKey } from './entityClean'
import { relationshipVerb } from './relationships'
import { currentTitle, titlesByName, titleWithDates, type TitleFinding } from './titles'

/**
 * Who is who in a case or a research project: what each entity is, how often it appears, how it is
 * joined to the rest, and a significance score that can be explained line by line. The pyramid and
 * the matrix are both drawn from this one profile list, so they can never disagree.
 */
export interface EntityProfile {
  key: string
  name: string
  kind: 'person' | 'organization' | 'place'
  /** Documents that mention it. */
  docs: number
  /** Outgoing and incoming relationship triples that name it. */
  relationships: { out: number; in: number }
  /** Other entities it shares a document with. */
  connections: string[]
  /** Titles found in the documents or suggested from outside, newest first. */
  titles: string[]
  /** True when the case panel keeps it as a fact or an actor. */
  onCase: boolean
  score: number
  breakdown: { documents: number; connections: number; relationships: number; case: number }
}

export interface ProfileInput {
  findings?: TitleFinding[]
  caseFacts?: string[]
  caseActors?: string[]
}

const KINDS: EntityProfile['kind'][] = ['person', 'organization', 'place']

const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value))

/**
 * The score is a sum of four explained parts, each capped so no single signal can dominate:
 *   documents   40 — how many of your documents name it at all
 *   connections 30 — how many other entities it shares a document with
 *   relationships 15 — triples that name it as subject or object
 *   case        15 — kept on the case panel, or carrying a title
 */
export function scoreOf(input: {
  docs: number
  connections: number
  relationships: { out: number; in: number }
  onCase: boolean
  titles: number
}): { score: number; breakdown: EntityProfile['breakdown'] } {
  const breakdown = {
    documents: clamp(input.docs * 12, 40),
    connections: clamp(input.connections * 4, 30),
    relationships: clamp((input.relationships.out + input.relationships.in) * 3, 15),
    case: input.onCase ? 15 : clamp(input.titles * 3, 9),
  }
  return {
    score: breakdown.documents + breakdown.connections + breakdown.relationships + breakdown.case,
    breakdown,
  }
}

/** Every entity the documents name, with the numbers the pyramid and matrix need. */
export function entityProfiles(docs: WorkspaceDoc[], input: ProfileInput = {}): EntityProfile[] {
  const titles = titlesByName(input.findings ?? [])
  const caseText = [...(input.caseFacts ?? []), ...(input.caseActors ?? [])].map((value) => value.toLowerCase())
  const caseKeys = new Set(caseText.map((value) => entityKey(value)).filter(Boolean))

  const profiles = new Map<
    string,
    {
      name: string
      kind: EntityProfile['kind']
      docs: Set<string>
      connections: Set<string>
      relationships: { out: number; in: number }
    }
  >()

  const ensure = (name: string, kind: EntityProfile['kind']) => {
    const key = entityKey(name)
    if (!key) return null
    const existing = profiles.get(key)
    if (existing) return existing
    const created = { name: name.trim(), kind, docs: new Set<string>(), connections: new Set<string>(), relationships: { out: 0, in: 0 } }
    profiles.set(key, created)
    return created
  }

  // First pass: who appears where, and in what role.
  for (const doc of docs) {
    const docName = doc.file?.name ?? 'document'
    const ex = doc.extraction
    if (!ex) continue
    for (const kind of KINDS) {
      const list = kind === 'person' ? ex.people : kind === 'organization' ? ex.organizations : ex.places
      for (const name of list) ensure(name, kind)?.docs.add(docName)
    }
  }

  // Second pass: relationships, counting each end.
  for (const doc of docs) {
    const ex = doc.extraction
    if (!ex) continue
    for (const rel of ex.relationships) {
      const subject = ensure(rel.subject, 'person')
      const object = ensure(rel.object, 'organization')
      if (subject) subject.relationships.out += 1
      if (object) object.relationships.in += 1
    }
  }

  // Third pass: who shares a document with whom.
  const byDoc = new Map<string, string[]>()
  for (const doc of docs) {
    const docName = doc.file?.name ?? 'document'
    const ex = doc.extraction
    if (!ex) continue
    byDoc.set(docName, [
      ...ex.people,
      ...ex.organizations,
      ...ex.places,
    ].map((name) => entityKey(name)).filter(Boolean))
  }
  for (const [, keys] of byDoc) {
    const unique = [...new Set(keys)]
    for (const key of unique) {
      const profile = profiles.get(key)
      if (!profile) continue
      for (const other of unique) {
        if (other === key) continue
        const otherProfile = profiles.get(other)
        if (!otherProfile) continue
        profile.connections.add(otherProfile.name)
      }
    }
  }

  return [...profiles.entries()]
    .map(([key, value]) => {
      const ownTitles = (titles.get(key) ?? []).map((finding) => titleWithDates(currentTitle([finding]) ?? finding))
      // On the case either as a kept actor, or named inside a kept fact.
      const onCase = caseKeys.has(key) || (key.length > 3 && caseText.some((value) => value.includes(key)))
      const ranked = [...new Set(ownTitles)]
      const { score, breakdown } = scoreOf({
        docs: value.docs.size,
        connections: value.connections.size,
        relationships: value.relationships,
        onCase,
        titles: ranked.length,
      })
      return {
        key,
        name: value.name,
        kind: value.kind,
        docs: value.docs.size,
        relationships: value.relationships,
        connections: [...value.connections].sort(),
        titles: ranked,
        onCase,
        score,
        breakdown,
      }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

/** How many tiers the pyramid has, and how many entities each may hold. */
const TIER_SIZES = [1, 2, 3, 4]

/**
 * The pyramid: the apex holds the single most significant entity, then bands of two, three and four,
 * with everyone else along the base. Ordered from the top down.
 */
export function significanceTiers(profiles: EntityProfile[]): EntityProfile[][] {
  if (profiles.length === 0) return []
  const tiers: EntityProfile[][] = []
  let index = 0
  for (const size of TIER_SIZES) {
    if (index >= profiles.length) break
    tiers.push(profiles.slice(index, index + size))
    index += size
  }
  const rest = profiles.slice(index)
  if (rest.length > 0) tiers.push(rest)
  return tiers
}

/** A name for each band, so the picture says what it means. */
export function tierLabel(index: number, total: number): string {
  if (index === 0) return 'Apex — the centre of this case'
  if (total > 1 && index === total - 1) return 'Base — mentioned once or twice'
  if (index === 1) return 'Inner circle'
  return `Ring ${index}`
}

export interface Matrix {
  names: string[]
  keys: string[]
  /** cells[i][j] = documents naming both i and j. */
  cells: number[][]
  max: number
}

/**
 * The connections matrix over the most significant entities: a grid of shared documents. Symmetric,
 * with the diagonal showing how many documents name that entity alone.
 */
export function cooccurrence(docs: WorkspaceDoc[], profiles: EntityProfile[], limit = 12): Matrix {
  const chosen = profiles.slice(0, limit)
  const keys = chosen.map((profile) => profile.key)
  const names = chosen.map((profile) => profile.name)
  const cells = keys.map(() => keys.map(() => 0))

  for (const doc of docs) {
    const ex = doc.extraction
    if (!ex) continue
    const present = new Set(
      [...ex.people, ...ex.organizations, ...ex.places].map((name) => entityKey(name)).filter(Boolean),
    )
    keys.forEach((key, i) => {
      if (!present.has(key)) return
      keys.forEach((other, j) => {
        if (i === j) return
        if (present.has(other)) cells[i][j] += 1
      })
      cells[i][i] += 1
    })
  }

  const max = cells.reduce((highest, row) => Math.max(highest, ...row), 0)
  return { names, keys, cells, max }
}

/** The documents that name both entities — the plain answer to "how are these two connected?". */
export function sharedDocuments(docs: WorkspaceDoc[], a: string, b: string): string[] {
  const keyA = entityKey(a)
  const keyB = entityKey(b)
  if (!keyA || !keyB) return []
  const out: string[] = []
  for (const doc of docs) {
    const ex = doc.extraction
    if (!ex) continue
    const keys = new Set(
      [...ex.people, ...ex.organizations, ...ex.places].map((name) => entityKey(name)).filter(Boolean),
    )
    if (keys.has(keyA) && keys.has(keyB)) out.push(doc.file?.name ?? 'document')
  }
  return out
}

/** The sentences where two entities appear together, for the evidence panel. */
export function sharedSentences(docs: WorkspaceDoc[], a: string, b: string, limit = 8): { docName: string; sentence: string }[] {
  const keyA = entityKey(a)
  const keyB = entityKey(b)
  if (!keyA || !keyB) return []
  const out: { docName: string; sentence: string }[] = []
  for (const doc of docs) {
    const text = (doc.text ?? '').replace(/\s+/g, ' ')
    if (!text) continue
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const flat = sentence.toLowerCase()
      if (flat.includes(keyA) && flat.includes(keyB)) {
        out.push({ docName: doc.file?.name ?? 'document', sentence: sentence.trim().slice(0, 320) })
        if (out.length >= limit) return out
      }
    }
  }
  return out
}

/** One line that says who somebody is, for a chip or a tooltip. */
export function whoLine(profile: EntityProfile): string {
  const parts = [
    profile.kind,
    `${profile.docs} document${profile.docs === 1 ? '' : 's'}`,
    `${profile.connections.length} connection${profile.connections.length === 1 ? '' : 's'}`,
    profile.titles[0] ?? '',
  ].filter(Boolean)
  return parts.join(' · ')
}

export type ProfileKindFilter = 'all' | EntityProfile['kind']
export type ProfileScope = 'all' | 'case' | 'linked' | 'alone'
export type ProfileSort = 'score' | 'documents' | 'connections' | 'name'

/** The slice of the picture the options ask for, in the order those options ask for. */
export function selectProfiles(
  profiles: EntityProfile[],
  options: { kind?: ProfileKindFilter; scope?: ProfileScope; query?: string; sort?: ProfileSort } = {},
): EntityProfile[] {
  const query = options.query?.trim().toLowerCase() ?? ''
  const kind = options.kind ?? 'all'
  const scope = options.scope ?? 'all'
  const filtered = profiles.filter((profile) => {
    if (kind !== 'all' && profile.kind !== kind) return false
    if (scope === 'case' && !profile.onCase) return false
    if (scope === 'linked' && profile.connections.length === 0) return false
    if (scope === 'alone' && profile.connections.length > 0) return false
    if (query && !`${profile.name} ${profile.titles.join(' ')}`.toLowerCase().includes(query)) return false
    return true
  })
  const sort = options.sort ?? 'score'
  return [...filtered].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name)
    if (sort === 'documents') return b.docs - a.docs || a.name.localeCompare(b.name)
    if (sort === 'connections') return b.connections.length - a.connections.length || a.name.localeCompare(b.name)
    return b.score - a.score || a.name.localeCompare(b.name)
  })
}

export interface NamedLink {
  from: string
  to: string
  verb: string
  /** The document name, or "wiki" when the link was written on a page. */
  where: string
}

/** The verbs the documents state, then the verbs written on wiki pages. Duplicates are dropped. */
export function namedLinks(docs: WorkspaceDoc[], pages: Pick<WikiProfile, 'name' | 'relationships'>[] = []): NamedLink[] {
  const out: NamedLink[] = []
  const seen = new Set<string>()
  const add = (from: string, to: string, verb: string, where: string) => {
    const left = from.trim()
    const right = to.trim()
    const word = verb.trim()
    if (!left || !right || !word) return
    const key = `${entityKey(left)}|${word.toLowerCase()}|${entityKey(right)}|${where}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ from: left, to: right, verb: word, where })
  }
  for (const doc of docs) {
    const where = doc.file?.name ?? 'document'
    for (const rel of doc.extraction?.relationships ?? []) add(rel.subject, rel.object, rel.predicate, where)
  }
  for (const page of pages) {
    for (const rel of page.relationships ?? []) add(page.name, rel.target, relationshipVerb(rel), 'wiki')
  }
  return out
}

export interface PathHop {
  from: string
  to: string
  verb: string
}

/**
 * The shortest chain between two names. A named verb is kept ahead of a plain shared document.
 * Returns null when nothing joins them.
 */
export function connectionPath(
  profiles: EntityProfile[],
  links: NamedLink[],
  fromName: string,
  toName: string,
): PathHop[] | null {
  const start = entityKey(fromName)
  const goal = entityKey(toName)
  if (!start || !goal || start === goal) return null
  const nameOf = new Map<string, string>()
  const neighbors = new Map<string, { key: string; verb: string }[]>()
  const join = (leftName: string, rightName: string, verb: string) => {
    const left = entityKey(leftName)
    const right = entityKey(rightName)
    if (!left || !right || left === right) return
    if (!nameOf.has(left)) nameOf.set(left, leftName.trim())
    if (!nameOf.has(right)) nameOf.set(right, rightName.trim())
    const list = neighbors.get(left) ?? []
    if (!list.some((item) => item.key === right)) list.push({ key: right, verb })
    neighbors.set(left, list)
  }
  for (const link of links) join(link.from, link.to, link.verb)
  for (const profile of profiles) {
    if (!nameOf.has(profile.key)) nameOf.set(profile.key, profile.name)
    for (const other of profile.connections) join(profile.name, other, 'shares a document')
  }
  const prev = new Map<string, { key: string; verb: string }>()
  const seen = new Set<string>([start])
  const queue = [start]
  while (queue.length > 0) {
    const current = queue.shift()!
    if (current === goal) break
    for (const next of neighbors.get(current) ?? []) {
      if (seen.has(next.key)) continue
      seen.add(next.key)
      prev.set(next.key, { key: current, verb: next.verb })
      queue.push(next.key)
    }
  }
  if (!seen.has(goal)) return null
  const hops: PathHop[] = []
  let cursor = goal
  const guard = new Set<string>()
  while (cursor !== start) {
    if (guard.has(cursor)) return null
    guard.add(cursor)
    const step = prev.get(cursor)
    if (!step) return null
    hops.push({ from: nameOf.get(step.key) ?? step.key, to: nameOf.get(cursor) ?? cursor, verb: step.verb })
    cursor = step.key
  }
  return hops.reverse()
}

/** Why a profile ranks where it does, in words — the score must never be a black box. */
export function whyLines(profile: EntityProfile): string[] {
  return [
    `${profile.breakdown.documents}/40 documents: named in ${profile.docs}`,
    `${profile.breakdown.connections}/30 connections: joined to ${profile.connections.length} other entit${profile.connections.length === 1 ? 'y' : 'ies'}`,
    `${profile.breakdown.relationships}/15 relationships: ${profile.relationships.out} outgoing, ${profile.relationships.in} incoming`,
    `${profile.breakdown.case}/15 case: ${profile.onCase ? 'kept on the case panel' : profile.titles.length > 0 ? `carries ${profile.titles.length} title(s)` : 'nothing kept yet'}`,
  ]
}
