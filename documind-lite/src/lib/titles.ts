import type { WorkspaceDoc } from '../types'
import { entityKey } from './entityClean'

/**
 * A title someone or something is given, with where it came from. Titles are kept as findings rather
 * than one string per person, because a title changes: "Purchasing Manager (2024–2026)" and
 * "Vice President (2026–)" are both true, and the old one matters.
 *
 * Verification levels, the same ladder used everywhere else in the app:
 *   0 — suggested. Came from outside the system (Wikipedia or an API) or from a model that could not
 *       quote the text. Nobody has checked it: not the AI, not a person. Always shows its origin.
 *   1 — read from the user's own documents, with the sentence that says it. Auto, not human-checked.
 *   2 — confirmed by a person.
 */
export interface TitleFinding {
  id: string
  /** The person or organization the title belongs to, as written in the source. */
  name: string
  /** Normalised key, so the same entity under two spellings is one owner. */
  key: string
  title: string
  /** When the title began, when the source says so (ISO or year). */
  from?: string
  /** When it ended, when the source says so. */
  to?: string
  /** The document a level-1 title was read from. */
  docName: string
  /** The sentence the title was read from — required at level 1, never optional there. */
  quote: string
  source: 'scan' | 'ai' | 'wikipedia' | 'api'
  /** 0 suggested, 1 read from the documents, 2 confirmed by a person. */
  level: 0 | 1 | 2
  /** Where a level-0 suggestion comes from: the article or API entry, and its address. */
  origin?: { kind: 'wikipedia' | 'api'; title: string; url: string; section?: string }
  at: string
}

/**
 * Job and office words that mean the text is naming a role rather than a description. Offices come
 * first, then the trades and professions that encyclopedia prose is full of ("mathematician",
 * "programmer", "goalkeeper") — a suggestion that comes with its article and a level-0 warning can
 * afford to be broad in a way an in-system claim cannot.
 */
export const ROLE_PATTERN =
  /\b(?:President|Vice President|VP|Prime Minister|Press Secretary|Secretary|Treasurer|Chancellor|Minister|Ambassador|Chief Executive(?: Officer)?|CEO|Chief Financial Officer|CFO|Chief Operating Officer|COO|Chief Technology Officer|CTO|Manager|Managing Director|Director|Officer|Supervisor|Coordinator|Superintendent|Commissioner|Sheriff|Deputy|Captain|Lieutenant|Colonel|Major|Commander|Admiral|General|Sergeant|Chief|Mayor|Governor|Senator|Representative|Congressman|Congresswoman|Delegate|Judge|Justice|Attorney|Counsel|District Attorney|Prosecutor|Professor|Dean|Principal|Headmaster|Editor|Publisher|Journalist|Reporter|Correspondent|Anchor|Analyst|Engineer|Architect|Accountant|Auditor|Controller|Partner|Owner|Founder|Co-Founder|Chairman|Chairwoman|Chair|Spokesperson|Spokesman|Spokeswoman|Agent|Broker|Realtor|Warden|Inspector|Trustee|Executor|Beneficiary|Consultant|Contractor|Vendor|Buyer|Seller|Client|Employee|Witness|Investigator|Researcher|Librarian|Clerk|Notary|Author|Writer|Novelist|Poet|Playwright|Essayist|Historian|Philosopher|Economist|Scientist|Mathematician|Physicist|Chemist|Biologist|Astronomer|Geologist|Inventor|Programmer|Developer|Engineer|Entrepreneur|Businessman|Businesswoman|Businessperson|Banker|Investor|Trader|Diplomat|Statesman|Politician|Activist|Monarch|King|Queen|Prince|Princess|Emperor|Empress|President-elect|Physician|Surgeon|Doctor|Dentist|Nurse|Veterinarian|Psychologist|Therapist|Teacher|Lecturer|Tutor|Coach|Composer|Musician|Singer|Songwriter|Conductor|Actor|Actress|Artist|Painter|Sculptor|Photographer|Filmmaker|Producer|Animator|Designer|Illustrator|Chef|Farmer|Rancher|Fisherman|Pilot|Astronaut|Soldier|Sailor|Athlete|Player|Goalkeeper|Boxer|Wrestler|Cricketer|Cyclist|Racer|Referee|Priest|Pastor|Bishop|Rabbi|Imam|Monk|Nun|Missionary|Ambassador|Consul|Politician)\b/i

const clean = (value: string): string => value.replace(/\s+/g, ' ').trim()

/** The sentence a match sits in, so the evidence is readable on its own. */
export function sentenceAround(text: string, index: number, needleLength = 0): string {
  const flat = text.replace(/\s+/g, ' ')
  // Re-find the offset in the flattened text: collapsing whitespace moves every position.
  const before = text.slice(0, Math.max(0, index))
  const flatIndex = Math.max(0, before.replace(/\s+/g, ' ').length)
  const start = Math.max(0, flat.lastIndexOf('. ', flatIndex) + 2)
  const endAt = flatIndex + needleLength
  const stop = flat.indexOf('. ', endAt)
  const end = stop === -1 ? flat.length : stop + 1
  return clean(flat.slice(start, end)).slice(0, 400)
}

/** A date or year written in a sentence, used as the "from" of a title. */
export function yearIn(sentence: string): string | undefined {
  const iso = sentence.match(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/)
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`
  const year = sentence.match(/\b((?:19|20)\d{2})\b/)
  return year ? year[1] : undefined
}

const uidLike = (parts: string[]): string => parts.join('|').toLowerCase().replace(/[^a-z0-9|]+/g, '-')

export interface RoleAttachment {
  name: string
  title: string
  sentence: string
}

/**
 * The three patterns that attach a role to a name in ordinary prose:
 *   "Marcus Webb, Purchasing Manager, signed …"  (appositive)
 *   "President Joe Biden"                        (title first)
 *   "Dana Reed was appointed Press Secretary"    (role after the name)
 * Shared by the in-system scan and the outside suggestion pass, so both are equally strict — a role
 * word merely *present* in a sentence is not a title ("Juris Doctor", "general election", "major").
 */
export function roleAttachments(text: string): RoleAttachment[] {
  const out: RoleAttachment[] = []
  const seen = new Set<string>()
  const push = (name: string, title: string, sentence: string) => {
    const key = `${entityKey(name)}|${title.toLowerCase()}`
    if (!name || !title || seen.has(key)) return
    seen.add(key)
    out.push({ name, title, sentence })
  }

  for (const match of text.matchAll(
    /([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){1,2}),[ \t]+((?:[A-Za-z]+[ \t]+){0,3}[A-Za-z]+)(?=[,;])/g,
  )) {
    const candidate = clean(match[2])
    if (!ROLE_PATTERN.test(candidate) || /\b(?:election|law school|doctorate)\b/i.test(candidate)) continue
    push(match[1], candidate, sentenceAround(text, match.index ?? 0, match[0].length))
  }

  for (const match of text.matchAll(
    /\b((?:[A-Z][A-Za-z.]+[ \t]+){0,2}[A-Z][A-Za-z.]+)[ \t]+([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){1,2})\b/g,
  )) {
    const title = clean(match[1])
    if (!ROLE_PATTERN.test(title)) continue
    push(match[2], title, sentenceAround(text, match.index ?? 0, match[0].length))
  }

  for (const match of text.matchAll(
    /\b([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){1,2})\b[^.!?]{0,40}?\b(?:is|was|became|serves as|served as|was named|was appointed|named|appointed)\b[ \t]+(?:the[ \t]+|a[ \t]+)?((?:[A-Z][A-Za-z]+[ \t]+){0,3}[A-Z][A-Za-z]+)\b/g,
  )) {
    const candidate = clean(match[2])
    if (!ROLE_PATTERN.test(candidate)) continue
    push(match[1], candidate, sentenceAround(text, match.index ?? 0, match[0].length))
  }

  return out
}

interface ScanContext {
  docName: string
  at: string
  /** Only these keys are reported, so a stray capitalised phrase is not made into a person. */
  wanted: Set<string>
}

/**
 * The deterministic baseline: role patterns in the text that clearly attach a title to a known
 * entity. It runs on every document with no model at all, and it always carries the sentence as
 * evidence, so a title in the wiki can be checked.
 */
export function scanTitles(docs: WorkspaceDoc[], knownEntities: string[], at = new Date().toISOString()): TitleFinding[] {
  const wanted = new Set(knownEntities.map((name) => entityKey(name)).filter(Boolean))
  const findings: TitleFinding[] = []
  const seen = new Set<string>()
  const context: ScanContext = { docName: '', at, wanted }

  const push = (name: string, title: string, sentence: string, source: 'scan' | 'ai') => {
    const key = entityKey(name)
    const titleText = clean(title)
    if (!key || !titleText) return
    // The rule that keeps this honest: the title must be attached to an entity the app already knows
    // (or a name-shaped phrase next to it) and must sit in a sentence we can quote.
    if (wanted.size > 0 && !wanted.has(key)) return
    const from = yearIn(sentence)
    const id = uidLike([key, titleText, from ?? '', context.docName])
    if (seen.has(id)) return
    seen.add(id)
    findings.push({
      id,
      name: clean(name),
      key,
      title: titleText,
      from,
      docName: context.docName,
      quote: sentence,
      source,
      // Read from the user's own documents with a quote: auto-verified, not human-checked.
      level: 1,
      at: context.at,
    })
  }

  for (const doc of docs) {
    context.docName = doc.file?.name ?? 'document'
    const text = doc.text ?? ''
    if (!text) continue
    for (const attachment of roleAttachments(text)) {
      push(attachment.name, attachment.title, attachment.sentence, 'scan')
    }
  }

  return findings.sort((a, b) => a.name.localeCompare(b.name) || (b.from ?? '').localeCompare(a.from ?? ''))
}

/** Entities worth asking a model about: the people and organizations that appear most often. */
export function entitiesForTitles(docs: WorkspaceDoc[], limit = 12): { name: string; mentions: number }[] {
  const counts = new Map<string, { name: string; mentions: number }>()
  for (const doc of docs) {
    const ex = doc.extraction
    if (!ex) continue
    for (const name of [...ex.people, ...ex.organizations]) {
      const key = entityKey(name)
      if (!key) continue
      const existing = counts.get(key)
      counts.set(key, { name: existing?.name ?? name.trim(), mentions: (existing?.mentions ?? 0) + 1 })
    }
  }
  return [...counts.values()].sort((a, b) => b.mentions - a.mentions).slice(0, limit)
}

/** The sentences in the corpus that mention an entity — the only material the model may use. */
export function evidenceFor(docs: WorkspaceDoc[], entity: string, maxSentences = 8): { docName: string; sentence: string }[] {
  const key = entityKey(entity)
  if (!key) return []
  const out: { docName: string; sentence: string }[] = []
  for (const doc of docs) {
    const text = doc.text ?? ''
    if (!text) continue
    const flat = text.replace(/\s+/g, ' ')
    for (const sentence of flat.split(/(?<=[.!?])\s+/)) {
      if (entityKey(sentence).includes(key) && out.length < maxSentences) {
        out.push({ docName: doc.file?.name ?? 'document', sentence: sentence.trim().slice(0, 400) })
      }
    }
  }
  return out
}

/** The instruction given to the local model. Every title it returns must quote the text. */
export function buildTitlePrompt(entity: string, evidence: { docName: string; sentence: string }[]): string {
  const lines = evidence.map((item, index) => `[${index + 1}] (${item.docName}) ${item.sentence}`)
  return [
    `You are reading documents for one entity: "${entity}".`,
    'List every job title, office or role this entity is given, including titles they held in the past.',
    'Rules:',
    '- Use ONLY the numbered lines below. If they do not state a title, return an empty list.',
    '- Never guess, infer or complete a title. A title that is not written in the lines is wrong.',
    '- For each title, copy the exact words that prove it into "quote", and name the line\'s document in "docName".',
    '- If a year or date in the line shows when the title started or ended, put it in "from"/"to" (year or YYYY-MM-DD). Otherwise leave them out.',
    '- Copy the title wording as written ("Purchasing Manager", not "Manager of purchasing").',
    '',
    'Lines:',
    ...lines,
    '',
    'Reply with JSON only, no commentary:',
    '{"titles":[{"title":"...","from":"...","to":"...","quote":"...","docName":"..."}]}',
  ].join('\n')
}

/** The subset of a model reply this feature believes, and why the rest is dropped. */
export function parseTitleResponse(
  reply: unknown,
  context: { entity: string; evidence: { docName: string; sentence: string }[]; at?: string },
): { findings: TitleFinding[]; dropped: number } {
  const at = context.at ?? new Date().toISOString()
  const raw = (reply as { titles?: unknown })?.titles
  if (!Array.isArray(raw)) return { findings: [], dropped: 0 }
  const evidenceText = context.evidence.map((item) => item.sentence.replace(/\s+/g, ' ').toLowerCase())
  const findings: TitleFinding[] = []
  let dropped = 0

  for (const item of raw) {
    const entry = item as { title?: unknown; from?: unknown; to?: unknown; quote?: unknown; docName?: unknown }
    const title = clean(String(entry.title ?? ''))
    const quote = clean(String(entry.quote ?? ''))
    // A title is only kept when the quote exists in the evidence we supplied. This is the guard that
    // stops a model from inventing a plausible-sounding office.
    const supported = Boolean(quote) && evidenceText.some((sentence) => sentence.includes(quote.toLowerCase()))
    if (!title || !ROLE_PATTERN.test(title) || !supported) {
      dropped += 1
      continue
    }
    const key = entityKey(context.entity)
    if (!key) continue
    const from = typeof entry.from === 'string' && entry.from.trim() ? entry.from.trim() : undefined
    const to = typeof entry.to === 'string' && entry.to.trim() ? entry.to.trim() : undefined
    findings.push({
      id: uidLike([key, title, from ?? '', to ?? '', String(entry.docName ?? '')]),
      name: context.entity.trim(),
      key,
      title,
      from,
      to,
      docName: clean(String(entry.docName ?? context.evidence[0]?.docName ?? 'document')),
      quote,
      source: 'ai',
      // The quote had to exist in the documents we supplied, so this is a real in-system reading.
      level: 1,
      at,
    })
  }
  return { findings, dropped }
}

/**
 * Titles suggested from an outside source (a Wikipedia article, an API entry). These are level 0:
 * nobody in the system has verified them, so each one carries the article and address it came from.
 * The sentence is still stored, so the suggestion can be read where it came from.
 */
export function suggestTitlesFromArticle(input: {
  entity: string
  article: { title: string; url: string; text: string; kind?: 'wikipedia' | 'api' }
  at?: string
}): TitleFinding[] {
  const at = input.at ?? new Date().toISOString()
  const key = entityKey(input.entity)
  const text = (input.article.text ?? '').replace(/\s+/g, ' ')
  if (!key || !text) return []
  const surname = input.entity.trim().split(/\s+/).slice(-1)[0]
  const out: TitleFinding[] = []
  const seen = new Set<string>()

  // The same role-attachment patterns the in-system scan uses, so a suggestion is as precise as a
  // reading from your own files: only sentences that tie a role to this entity count.
  for (const attachment of roleAttachments(text)) {
    const mentionsEntity = new RegExp(
      `\\b${escapeRegExp(input.entity.trim())}\\b|\\b${escapeRegExp(surname)}\\b`,
      'i',
    ).test(attachment.name)
    if (!mentionsEntity) continue
    const id = `${key}|suggested|${attachment.title.toLowerCase()}`
    if (seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      name: input.entity.trim(),
      key,
      title: attachment.title,
      docName: input.article.title,
      quote: attachment.sentence.slice(0, 400),
      source: input.article.kind ?? 'wikipedia',
      level: 0,
      origin: { kind: input.article.kind ?? 'wikipedia', title: input.article.title, url: input.article.url },
      at,
    })
  }
  return out.slice(0, 6)
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** How a level reads to a person. */
export function levelLabel(level: 0 | 1 | 2): string {
  if (level === 0) return 'suggested · not verified by AI or a person'
  if (level === 1) return 'read from your documents · not human-checked'
  return 'confirmed by a person'
}

/** Add findings to the list, keeping one entry per (entity, title, from) — the best-evidenced one. */
export function mergeFindings(existing: TitleFinding[], incoming: TitleFinding[]): TitleFinding[] {
  const byId = new Map<string, TitleFinding>()
  for (const finding of [...existing, ...incoming]) {
    const previous = byId.get(finding.id)
    // A suggestion never replaces something a document or a person established.
    if (!previous || finding.level >= previous.level) byId.set(finding.id, finding)
  }
  return [...byId.values()]
}

/**
 * The title that holds now. A verified reading beats a suggestion, an open-ended title beats a closed
 * one, and the latest start beats an older one.
 */
export function currentTitle(findings: TitleFinding[]): TitleFinding | undefined {
  const rank = (finding: TitleFinding): [number, number, string] => [
    finding.level,
    finding.to ? 0 : 1,
    finding.from ?? '',
  ]
  return [...findings].sort((a, b) => {
    const [levelB, openB, fromB] = rank(b)
    const [levelA, openA, fromA] = rank(a)
    return levelB - levelA || openB - openA || fromB.localeCompare(fromA)
  })[0]
}

/** Titles grouped by entity, newest first, for a profile page. */
export function titlesByName(findings: TitleFinding[]): Map<string, TitleFinding[]> {
  const map = new Map<string, TitleFinding[]>()
  for (const finding of findings) {
    const list = map.get(finding.key) ?? []
    list.push(finding)
    map.set(finding.key, list)
  }
  for (const [, list] of map) {
    list.sort((a, b) => (b.from ?? '').localeCompare(a.from ?? '') || a.title.localeCompare(b.title))
  }
  return map
}

/** "President (2021–2024)", "Purchasing Manager (2024–)" — how a title reads with its dates. */
export function titleWithDates(finding: TitleFinding): string {
  if (!finding.from && !finding.to) return finding.title
  return `${finding.title} (${finding.from ?? '?'}–${finding.to ?? ''})`
}

/**
 * Fetch a Wikipedia article's plain text for an entity, to suggest titles from. Outside-source
 * material only: the caller marks the result as a level-0 suggestion.
 */
export async function fetchArticleText(name: string): Promise<{ title: string; url: string; text: string } | null> {
  const query = name.replace(/^.*?:\s*/, '')
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&redirects=1&format=json&origin=*&titles=${encodeURIComponent(query)}`
  const res = await fetch(url)
  if (!res.ok) return null
  const data = (await res.json()) as {
    query?: { pages?: Record<string, { title?: string; extract?: string; fullurl?: string }> }
  }
  const page = Object.values(data.query?.pages ?? {})[0]
  if (!page?.extract) return null
  return {
    title: page.title ?? query,
    url: page.fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title ?? query)}`,
    text: page.extract,
  }
}
