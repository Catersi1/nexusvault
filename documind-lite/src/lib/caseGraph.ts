import type { ProjectState, WorkspaceDoc } from '../types'
import { entityKey } from './entityClean'

/** Where a fact on the case panel came from. */
export type CaseFactKind = 'stated' | 'kept' | 'signal' | 'amount' | 'key value' | 'relationship'

export interface CaseFact {
  text: string
  docName: string
  kind: CaseFactKind
}

/**
 * Everything the documents themselves state, ready for the case panel. This is what was missing: the
 * panel only ever showed facts a person typed, so a parsed vault left it empty until someone pressed
 * a button.
 */
export function documentFacts(docs: WorkspaceDoc[]): CaseFact[] {
  const out: CaseFact[] = []
  const seen = new Set<string>()
  const push = (text: string, docName: string, kind: CaseFactKind) => {
    const clean = text.replace(/\s+/g, ' ').trim()
    if (clean.length < 4 || clean.length > 400) return
    const key = clean.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push({ text: clean, docName, kind })
  }

  for (const doc of docs) {
    const name = doc.file?.name ?? 'document'
    const ex = doc.extraction
    for (const fact of ex?.facts ?? []) push(fact, name, 'stated')
    for (const fact of doc.facts ?? []) push(fact, name, 'kept')
    for (const kv of ex?.keyValues ?? []) push(`${kv.key}: ${kv.value}`, name, 'key value')
    for (const amount of ex?.amounts ?? []) push(`Amount: ${amount}`, name, 'amount')
    for (const rel of ex?.relationships ?? []) push(`${rel.subject} ${rel.predicate} ${rel.object}`, name, 'relationship')
    for (const signal of doc.signals ?? []) {
      push(`${signal.category}: ${signal.value}${signal.note ? ` — ${signal.note}` : ''}`, name, 'signal')
    }
  }
  return out
}

export interface CaseActor {
  name: string
  kind: 'person' | 'organization' | 'place'
  /** Documents that mention them. */
  docs: number
}

/** People, organizations and places the documents name, ranked by how often they come up. */
export function documentActors(docs: WorkspaceDoc[]): CaseActor[] {
  const counts = new Map<string, CaseActor & { sets: Set<string> }>()
  const add = (name: string, kind: CaseActor['kind'], docName: string) => {
    const key = entityKey(name)
    if (!key) return
    const existing = counts.get(key)
    if (existing) {
      existing.sets.add(docName)
      existing.docs = existing.sets.size
      return
    }
    counts.set(key, { name: name.trim(), kind, docs: 1, sets: new Set([docName]) })
  }

  for (const doc of docs) {
    const ex = doc.extraction
    if (!ex) continue
    const name = doc.file?.name ?? 'document'
    for (const person of ex.people) add(person, 'person', name)
    for (const org of ex.organizations) add(org, 'organization', name)
    for (const place of ex.places) add(place, 'place', name)
  }
  return [...counts.values()]
    .map(({ sets: _sets, ...actor }) => actor)
    .sort((a, b) => b.docs - a.docs || a.name.localeCompare(b.name))
}

export type EvidenceKind = 'text' | 'fact' | 'key value' | 'relationship' | 'entity' | 'signal' | 'amount'

export interface EvidenceHit {
  docName: string
  kind: EvidenceKind
  text: string
  /** For a text hit, the excerpt around the match. */
  excerpt?: string
}

/**
 * Every place a term appears: the document text, the facts, the labelled values, the relationships,
 * the extracted entities and the signals. The old search only looked at text, facts and signals, so a
 * term that only existed as a relationship or a key value came back empty.
 */
export function evidenceFor(docs: WorkspaceDoc[], keyword: string, limit = 25): EvidenceHit[] {
  const needle = keyword.replace(/\s+/g, ' ').trim().toLowerCase()
  if (needle.length < 2) return []
  const hits: EvidenceHit[] = []
  const add = (docName: string, kind: EvidenceKind, text: string, excerpt?: string) => {
    if (hits.length >= limit) return
    hits.push({ docName, kind, text: text.slice(0, 300), excerpt })
  }

  for (const doc of docs) {
    const name = doc.file?.name ?? 'document'
    const text = doc.text ?? ''
    const flat = text.replace(/\s+/g, ' ')
    const index = flat.toLowerCase().indexOf(needle)
    if (index !== -1) {
      const start = Math.max(0, index - 120)
      add(name, 'text', flat.slice(index, index + needle.length), `…${flat.slice(start, index + 240)}…`)
    }
    const ex = doc.extraction
    for (const fact of [...(ex?.facts ?? []), ...(doc.facts ?? [])]) {
      if (fact.toLowerCase().includes(needle)) add(name, 'fact', fact)
    }
    for (const kv of ex?.keyValues ?? []) {
      if (`${kv.key}: ${kv.value}`.toLowerCase().includes(needle)) add(name, 'key value', `${kv.key}: ${kv.value}`)
    }
    for (const rel of ex?.relationships ?? []) {
      const triple = `${rel.subject} ${rel.predicate} ${rel.object}`
      if (triple.toLowerCase().includes(needle)) add(name, 'relationship', triple)
    }
    for (const amount of ex?.amounts ?? []) {
      if (amount.toLowerCase().includes(needle)) add(name, 'amount', `Amount: ${amount}`)
    }
    for (const entity of [...(ex?.people ?? []), ...(ex?.organizations ?? []), ...(ex?.places ?? [])]) {
      if (entity.toLowerCase().includes(needle)) add(name, 'entity', entity)
    }
    for (const signal of doc.signals ?? []) {
      const line = `${signal.category}: ${signal.value}`
      if (line.toLowerCase().includes(needle)) add(name, 'signal', line)
    }
  }
  return hits
}

/** The numbers the panel shows: kept by hand versus found in the documents. */
export function caseStats(project: ProjectState, docs: WorkspaceDoc[]) {
  const foundFacts = documentFacts(docs)
  const foundActors = documentActors(docs)
  const keptFacts = project.caseLogic?.facts ?? []
  const keptActors = project.caseLogic?.actors ?? []
  const keptFactKeys = new Set(keptFacts.map((fact) => fact.toLowerCase()))
  const keptActorKeys = new Set(keptActors.map((actor) => entityKey(actor)))
  return {
    documents: docs.length,
    factsFound: foundFacts.length,
    factsKept: keptFacts.length,
    actorsFound: foundActors.length,
    actorsKept: keptActors.length,
    /** What is still available to keep. */
    factsToKeep: foundFacts.filter((fact) => !keptFactKeys.has(fact.text.toLowerCase())),
    actorsToKeep: foundActors.filter((actor) => !keptActorKeys.has(entityKey(actor.name))),
  }
}
