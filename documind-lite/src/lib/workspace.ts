import { ollamaChat } from './ollama'
import { containsEntityKey, entityKey, isStreetFragment } from './entityClean'
import { emptyProject, type ProjectState, type WorkspaceDoc, type WorkspaceSettings } from '../types'

export const uid = () => Math.random().toString(36).slice(2, 10)

export function normalizeProject(project: ProjectState): ProjectState {
  const base = emptyProject()
  return {
    ...base,
    ...project,
    caseLogic: { ...base.caseLogic, ...project.caseLogic },
    canvasNodes: project.canvasNodes ?? [],
    canvasLinks: project.canvasLinks ?? [],
    wikis: project.wikis ?? [],
    bounties: project.bounties ?? [],
    researchSignals: project.researchSignals ?? [],
    researchResources: project.researchResources ?? [],
    locations: project.locations ?? [],
    interrogateTurns: project.interrogateTurns ?? [],
    timelineVerified: project.timelineVerified ?? {},
    docsVerified: project.docsVerified ?? {},
    peopleTitles: project.peopleTitles ?? {},
    titleFindings: project.titleFindings ?? [],
    pyramids: project.pyramids ?? [],
    activePyramidId: project.activePyramidId,
  }
}

export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function askLocal(
  settings: WorkspaceSettings,
  system: string,
  user: string,
  opts: { maxTokens?: number; signal?: AbortSignal } = {},
): Promise<string> {
  if (!settings.useAI || !settings.model) return ''
  return ollamaChat(settings.baseUrl, settings.model, system, user, {
    mode: settings.mode,
    maxTokens: opts.maxTokens,
    signal: opts.signal,
  })
}

export function docContext(doc: WorkspaceDoc, maxText = 14000): string {
  const extraction = doc.extraction
  return [
    `File: ${doc.file.name}`,
    `Pages: ${doc.pages?.length ?? (doc.text ? 1 : 0)}`,
    'Key data:',
    (extraction?.keyValues ?? []).map((kv) => `${kv.key}: ${kv.value}`).join('\n'),
    'Facts:',
    (doc.facts ?? []).join('\n'),
    'Signals:',
    (doc.signals ?? [])
      .map(
        (s) =>
          `${s.category}: ${s.value}${s.note ? ` — ${s.note}` : ''}${s.trustScore != null ? ` (trust ${s.trustScore})` : ''}`,
      )
      .join('\n'),
    'Info bits:',
    (doc.infoBits ?? []).map((b) => `${b.type}: ${b.text}`).join('\n'),
    'Timeline:',
    (doc.timeline ?? []).map((e) => `${e.date} — ${e.event}${e.location ? ` @ ${e.location}` : ''}`).join('\n'),
    'Document text:',
    (doc.text ?? '').slice(0, maxText),
  ].join('\n\n')
}

const ROLE_WORDS =
  /\b(author|president|owner|founder|ceo|cfo|coo|cto|editor|witness|contractor|client|vendor|buyer|seller|employee|manager|director|investor|attorney|lawyer|accountant|journalist|officer|agent|contact|executor|beneficiary|recipient|consultant|engineer|architect|nurse|doctor|professor|teacher|student|secretary|treasurer|supervisor|coordinator|analyst|specialist|representative|clerk|partner|principal|administrator|inspector|auditor|adjuster|broker|dealer|supplier|notary)\b/i

/**
 * "Marcus Webb, Purchasing Manager" → name "Marcus Webb" + title "Purchasing Manager", so the
 * same person is not indexed twice (once bare, once with the role attached) and the role still
 * shows on the profile.
 */
export function splitPersonLabel(value: string): { name: string; title?: string } {
  const clean = value.trim().replace(/\s+/g, ' ')
  const comma = clean.lastIndexOf(',')
  if (comma < 3) return { name: clean }
  const name = clean.slice(0, comma).trim()
  const tail = clean.slice(comma + 1).trim()
  if (!name || !tail || tail.length > 32 || /\d/.test(tail) || tail.split(/\s+/).length > 4) {
    return { name: clean }
  }
  if (!ROLE_WORDS.test(tail)) return { name: clean }
  return { name, title: tail }
}

export function entityIndex(docs: WorkspaceDoc[]) {
  type EntityType = 'person' | 'org' | 'place'
  const collected: Array<{ name: string; type: EntityType; fileName: string; title?: string }> = []
  const push = (name: string | undefined, type: EntityType, fileName: string) => {
    const value = (name ?? '').trim()
    if (!value) return
    // A label that carries a role ("Marcus Webb, Purchasing Manager") is a person with a title,
    // whichever bucket the model put it in — otherwise the same name is indexed twice.
    const split = splitPersonLabel(value)
    collected.push({
      name: split.name,
      type: split.title ? 'person' : type,
      fileName,
      title: split.title,
    })
  }
  for (const doc of docs) {
    const ex = doc.extraction
    for (const p of ex?.people ?? []) push(p, 'person', doc.file.name)
    for (const p of ex?.organizations ?? []) push(p, 'org', doc.file.name)
    for (const p of ex?.places ?? []) push(p, 'place', doc.file.name)
    for (const s of doc.signals ?? []) {
      if (s.category === 'Person') push(s.value, 'person', doc.file.name)
      else if (s.category === 'Location') push(s.value, 'place', doc.file.name)
      else if (s.category === 'Publisher' || s.category === 'Author') push(s.value, 'org', doc.file.name)
    }
  }

  const entries: Array<{ name: string; type: EntityType; docs: Set<string>; title?: string }> = []
  // One name is one entity: it keeps the first type that claims it (person, then org, then place)
  // instead of appearing twice in the registry under two headings.
  const claimed = new Set<string>()
  for (const type of ['person', 'org', 'place'] as EntityType[]) {
    const groups = new Map<string, { name: string; docs: Set<string>; title?: string }>()
    for (const item of collected) {
      if (item.type !== type) continue
      if (type === 'place' && isStreetFragment(item.name)) continue
      const key = entityKey(item.name)
      if (!key) continue
      const group = groups.get(key)
      if (group) {
        group.docs.add(item.fileName)
        if (!group.title && item.title) group.title = item.title
      } else groups.set(key, { name: item.name, docs: new Set([item.fileName]), title: item.title })
    }
    // Collapse "Shawnee" into "Shawnee, OK 74864" and "ACME SUPPLY" into "ACME SUPPLY CO.".
    const byLength = [...groups.values()].sort((a, b) => entityKey(b.name).length - entityKey(a.name).length)
    const kept: Array<{ name: string; docs: Set<string>; title?: string }> = []
    for (const group of byLength) {
      const longer = kept.find((k) => containsEntityKey(entityKey(k.name), entityKey(group.name)))
      if (longer) {
        for (const fileName of group.docs) longer.docs.add(fileName)
        continue
      }
      kept.push(group)
    }
    for (const group of kept) {
      const key = entityKey(group.name)
      if (claimed.has(key)) continue
      claimed.add(key)
      entries.push({ name: group.name, type, docs: group.docs, title: group.title })
    }
  }

  return entries.sort((a, b) => b.docs.size - a.docs.size || a.name.localeCompare(b.name))
}

export function projectLocations(docs: WorkspaceDoc[]) {
  const groups = new Map<string, { name: string; docs: Set<string> }>()
  const add = (name: string, fileName: string) => {
    const clean = name.trim()
    if (!clean || isStreetFragment(clean)) return
    const key = entityKey(clean)
    if (!key) return
    const existing = groups.get(key)
    if (existing) existing.docs.add(fileName)
    else groups.set(key, { name: clean, docs: new Set([fileName]) })
  }
  for (const doc of docs) {
    for (const place of doc.extraction?.places ?? []) add(place, doc.file.name)
    for (const event of doc.timeline ?? []) {
      if (event.location) add(event.location, doc.file.name)
    }
  }
  const byLength = [...groups.values()].sort((a, b) => entityKey(b.name).length - entityKey(a.name).length)
  const kept: Array<{ name: string; docs: Set<string> }> = []
  for (const group of byLength) {
    const longer = kept.find((k) => containsEntityKey(entityKey(k.name), entityKey(group.name)))
    if (longer) {
      for (const fileName of group.docs) longer.docs.add(fileName)
      continue
    }
    kept.push(group)
  }
  return kept.sort((a, b) => b.docs.size - a.docs.size || a.name.localeCompare(b.name))
}

export function researchReport(project: ProjectState): string {
  return [
    'DOCUMIND NEXUS — INTELLIGENCE REPORT',
    `Generated: ${new Date().toISOString()}`,
    '',
    'CASE HYPOTHESIS',
    project.caseLogic.hypothesis || '(none)',
    '',
    'AI HYPOTHESIS',
    project.caseLogic.aiHypothesis || '(none)',
    '',
    'FACTS',
    project.caseLogic.facts.length ? project.caseLogic.facts.map((f) => `- ${f}`).join('\n') : '(none)',
    '',
    'ACTORS',
    project.caseLogic.actors.length ? project.caseLogic.actors.map((a) => `- ${a}`).join('\n') : '(none)',
    '',
    'ENTITIES',
    project.wikis.map((w) => `- ${w.name} [${w.category}] — ${w.bio || '(no bio)'}`).join('\n') || '(none)',
    '',
    'RESEARCH SIGNALS',
    project.researchSignals.length
      ? project.researchSignals.map((r) => `- ${r.title} — ${r.url}`).join('\n')
      : '(none)',
    '',
    'BOUNTIES',
    project.bounties.length
      ? project.bounties
          .map(
            (b) =>
              `- [${b.status}] ${b.title} — ${b.importance} · reward ${b.rewardValue} · ${b.answers.length} answer(s)`,
          )
          .join('\n')
      : '(none)',
  ].join('\n')
}