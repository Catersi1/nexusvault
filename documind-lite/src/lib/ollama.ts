import type { Extraction, KeyValue, Relationship } from '../types'
import { cleanEntityValue as canonicalClean, entityKey, refineEntityList } from './entityClean'
import { localNetworkInit } from './localNetwork'
import { grokReasoningEffort, providerByMode } from './providers'
import { dedupe } from './util'

export interface ModelInfo {
  name: string
  size: number
}

export type ServerMode = 'ollama' | 'openai' | 'deepseek' | 'grok'

/**
 * Cloud keys live here for the life of the page, put there from Settings. They are never written
 * into a file by this app: each one goes from the browser to this app's own server, which adds it
 * to the request. DeepSeek and Grok keep separate keys. The server also accepts DEEPSEEK_API_KEY
 * or XAI_API_KEY from the environment when the browser sends none.
 */
const cloudKeys: Partial<Record<ServerMode, string>> = {}
export const setCloudKey = (mode: ServerMode, key: string | undefined) => {
  cloudKeys[mode] = (key ?? '').trim()
}
export const setDeepseekKey = (key: string | undefined) => setCloudKey('deepseek', key)
export const setGrokKey = (key: string | undefined) => setCloudKey('grok', key)
export const hasDeepseekKey = () => Boolean(cloudKeys.deepseek)
export const hasGrokKey = () => Boolean(cloudKeys.grok)

/** Cloud providers are reached through this app's server, so the key never calls the vendor from the page. */
const usesChatApi = (mode: ServerMode | undefined): boolean =>
  mode === 'openai' || Boolean(mode && providerByMode(mode).proxyPath)

/** The base to call for a mode, and the headers that go with it. */
const endpoointFor = (baseUrl: string, mode: ServerMode | undefined) => {
  const proxy = mode ? providerByMode(mode).proxyPath : undefined
  return proxy ?? baseUrl.replace(/\/+$/, '')
}

const authFor = (mode: ServerMode | undefined): Record<string, string> => {
  const key = mode ? cloudKeys[mode] : ''
  return key ? { Authorization: `Bearer ${key}` } : {}
}

/** What to call the server in an error message, so a failure names the right thing. */
export const serverLabel = (mode: ServerMode | undefined): string => {
  if (!mode) return 'server'
  if (mode === 'openai') return 'LM Studio'
  return providerByMode(mode).name.replace(/ API$/, '')
}

const SYSTEM_EXTRACT = `You extract structured fields from document text.

Reply with raw JSON only, no markdown, no comments. Use exactly this shape:
{"summary":"string","keyValues":[{"key":"string","value":"string"}],"people":[],"organizations":[],"places":[],"dates":[],"amounts":[],"facts":[],"actionItems":[],"relationships":[{"subject":"string","predicate":"string","object":"string"}]}

Rules:
- Use only facts that appear in the document text below.
- Never repeat this instruction, these rules, or any part of this prompt as data.
- Keep each value short (under 300 characters) and faithful to the source.
- keyValues holds up to 40 labeled fields such as names, IDs, dates, addresses, totals, and statuses.
- people, organizations, places, dates, amounts, facts, and actionItems hold up to 30 short entries each.
- facts is an array of short, self-contained claims the document itself states (who did what, to whom, with any amounts or dates). One claim per entry, no combining, no inference, no advice.
- actionItems is an array of strings; if an action has an assignee, use "Task - Assignee".
- relationships holds up to 30 explicit triples, e.g. "Alice" -> "works for" -> "Acme", or "Invoice 12" -> "totals" -> "$758.12". Do not infer connections the text does not support.
- Entity types: people are humans; organizations are companies/groups (especially with Inc/LLC/Corp/Co/Company/Ltd suffixes); places are geographic locations or sites.
- Use the nearest label: Billed to/Attention/Contact/Client/Customer/Recipient -> people; Vendor/Supplier/Company/Organization -> organizations; Ship to/Site/Location/Address/warehouse/facility -> places. Do not put a person in organizations or an organization in people.
- Keep exact names; do not merge, split, or translate them.
- If a field has no matches, use an empty array. If there is nothing to summarize, use an empty string.`

const SYSTEM_CHUNK = `You extract structured fields from one chunk of a larger document.

Reply with raw JSON only, no markdown, no comments. Use exactly this shape:
{"summary":"","keyValues":[{"key":"string","value":"string"}],"people":[],"organizations":[],"places":[],"dates":[],"amounts":[],"facts":[],"actionItems":[],"relationships":[{"subject":"string","predicate":"string","object":"string"}]}

Leave summary empty. Follow all other rules exactly. Do not repeat this instruction or any part of this prompt as data.

Rules:
- Use only facts from the chunk. actionItems is an array of strings; include the assignee when the chunk gives one.
- Entity types: people are humans; organizations are companies/groups (especially with Inc/LLC/Corp/Co/Company/Ltd suffixes); places are geographic locations or sites.
- Use the nearest label: Billed to/Attention/Contact/Client/Customer/Recipient -> people; Vendor/Supplier/Company/Organization -> organizations; Ship to/Site/Location/Address/warehouse/facility -> places. Do not mix categories.
- Keep exact names; do not merge, split, or translate them.`

const SYSTEM_CHUNK_SIMPLE = `You extract fields from one chunk of a larger document. Reply with raw JSON only, no markdown:
{"summary":"","keyValues":[{"key":"string","value":"string"}],"people":[],"organizations":[],"places":[],"dates":[],"amounts":[],"facts":[],"actionItems":[],"relationships":[{"subject":"string","predicate":"string","object":"string"}]}

Use only facts from the chunk. Leave summary empty. Do not copy these instructions into the output.
People are humans; organizations are companies/groups; places are locations/sites. Use labels: Attention/Contact/Billed to -> people; Vendor/Supplier/Company -> organizations; Ship to/Site/Location -> places. Keep exact names.`

const SYSTEM_EXTRACT_SIMPLE = `You extract fields from document text. Reply with raw JSON only, no markdown:
{"summary":"string","keyValues":[{"key":"string","value":"string"}],"people":[],"organizations":[],"places":[],"dates":[],"amounts":[],"facts":[],"actionItems":[],"relationships":[{"subject":"string","predicate":"string","object":"string"}]}

Use only facts from the document. Do not copy these instructions into the output.
People are humans; organizations are companies/groups; places are locations/sites. Use labels: Attention/Contact/Billed to -> people; Vendor/Supplier/Company -> organizations; Ship to/Site/Location -> places. Keep exact names.`

const SYSTEM_SUMMARY = `You write concise summaries of documents. You are given extracted points from a document. Return plain text only: a 3-5 sentence summary. No JSON, no headers, no bullet points, no invented details.`

// Local extraction is small JSON, but leave room for reasoning and retried
// generations instead of capping at the old 2k output limit.
const DEFAULT_OUTPUT_TOKENS = 10000
/** Output budget per model call. Raised or lowered from Settings; shared by every AI call. */
let MAX_OUTPUT_TOKENS = DEFAULT_OUTPUT_TOKENS

export function setOutputBudget(tokens?: number) {
  const value = Math.round(Number(tokens) || 0)
  MAX_OUTPUT_TOKENS = value > 0 ? Math.min(32000, Math.max(256, value)) : DEFAULT_OUTPUT_TOKENS
}

export function currentOutputBudget(): number {
  return MAX_OUTPUT_TOKENS
}

const looksEmpty = (e: Extraction): boolean =>
  e.keyValues.length === 0 &&
  e.people.length === 0 &&
  e.organizations.length === 0 &&
  e.places.length === 0 &&
  e.dates.length === 0 &&
  e.amounts.length === 0 &&
  e.actionItems.length === 0 &&
  e.relationships.length === 0 &&
  !e.summary

const cap = <T,>(items: T[], n: number): T[] => items.slice(0, n)

function asStringArray(value: unknown, n = 30): string[] {
  if (!Array.isArray(value)) return []
  return cap(
    dedupe(value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean)),
    n,
  )
}

function asKeyValues(value: unknown, n = 40): KeyValue[] {
  if (!Array.isArray(value)) return []
  const out: KeyValue[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (out.length >= n) break
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const key = typeof record.key === 'string' ? record.key.trim() : ''
    const value = typeof record.value === 'string' ? record.value.trim() : ''
    if (!key || !value) continue
    const k = key.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ key: key.slice(0, 80), value: value.slice(0, 500) })
  }
  return out
}

const relKey = (r: Relationship) => `${r.subject.toLowerCase()}|${r.predicate.toLowerCase()}|${r.object.toLowerCase()}`

function asRelationships(value: unknown, n = 40): Relationship[] {
  if (!Array.isArray(value)) return []
  const out: Relationship[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (out.length >= n) break
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const subject = typeof record.subject === 'string' ? record.subject.trim() : ''
    const predicate = typeof record.predicate === 'string' ? record.predicate.trim() : ''
    const object = typeof record.object === 'string' ? record.object.trim() : ''
    if (!subject || !predicate || !object) continue
    const key = relKey({ subject, predicate, object })
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      subject: subject.slice(0, 120),
      predicate: predicate.slice(0, 120),
      object: object.slice(0, 240),
    })
  }
  return out
}

const asActionItems = (value: unknown, n = 40): string[] => {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (out.length >= n) break
    let text = ''
    if (typeof item === 'string') {
      text = item.trim()
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>
      const candidate = [record.description, record.action, record.task, record.text, record.value].find(
        (v) => typeof v === 'string' && v.trim(),
      ) as string | undefined
      if (candidate) {
        const assignee = typeof record.assignee === 'string' ? record.assignee.trim() : ''
        text = assignee ? `${candidate.trim()} (assignee: ${assignee})` : candidate.trim()
      }
    }
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text.slice(0, 500))
  }
  return out
}

const ORG_SUFFIX_RE =
  /\b(?:Inc|LLC|L\.L\.C|Corp|Corporation|Co|Company|Ltd|Limited|University|College|Institute|Academy|Hospital|Bank|Group|Holdings|Partners|Labs?|Foundation|Association|Society|Department|Agency|Ministry|City|County|State|Police|Fire|Dispatch)\b\.?$/i

const PERSON_LABEL_RE =
  /\b(?:billed\s+to|attention|attn\.?|contact|client|customer|recipient|sold\s+to|attendee|guest|employee|representative|agent|operator|technician)\b\s*:?\s*$/i
const ORG_LABEL_RE =
  /\b(?:vendor|supplier|seller|company|organization|business|merchant|manufacturer|distributor|publisher|employer|contractor)\b\s*:?\s*$/i
const PLACE_LABEL_RE =
  /\b(?:ship\s+to|sell\s+to|site|location|address|warehouse|facility|office|branch|destination)\b\s*:?\s*$/i
const CITY_STATE_RE =
  /^[A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*)?,\s*[A-Z][A-Za-z.'-]*(?:\s+[A-Z][A-Za-z.'-]*)?$/
const GENERIC_ENTITY_RE =
  /^(?:n\/?a|none|unknown|various|multiple|other|same|above|below|here|there|this document|the company|the organization|tbd|tba)$/i

const normalizeEntity = (value: string): string =>
  value
    .replace(/\u2019/g, "'")
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/, '')
    .trim()
    .toLowerCase()

const stripEntityTitle = (value: string): string =>
  value.replace(/^(?:mr|mrs|ms|dr|sr|jr)\.?\s+/i, '').trim()

const entityAppears = (source: string, value: string): boolean => {
  const src = normalizeEntity(source)
  const key = normalizeEntity(value)
  if (!key) return false
  const stripped = normalizeEntity(stripEntityTitle(value))
  return src.includes(key) || (Boolean(stripped) && stripped !== key && src.includes(stripped))
}

const isGenericEntity = (value: string): boolean => GENERIC_ENTITY_RE.test(normalizeEntity(value))

const classifyEntity = (
  value: string,
  source: string,
): 'person' | 'organization' | 'place' | null => {
  const key = normalizeEntity(value)
  if (!key) return null
  const lines = source.split(/\r?\n/)
  const scores = { person: 0, organization: 0, place: 0 }

  for (const line of lines) {
    const lower = line.toLowerCase()
    let index = lower.indexOf(key)
    while (index !== -1) {
      const before = line.slice(0, index)
      if (ORG_SUFFIX_RE.test(value.trim())) scores.organization += 3
      if (PERSON_LABEL_RE.test(before) && !ORG_LABEL_RE.test(before)) scores.person += 2
      if (ORG_LABEL_RE.test(before) && !PERSON_LABEL_RE.test(before)) scores.organization += 2
      if (
        PLACE_LABEL_RE.test(before) ||
        CITY_STATE_RE.test(value.trim()) ||
        /\b(?:site|location|address|warehouse|facility|office|branch)\b\s*:?\s*$/i.test(before)
      ) {
        scores.place += 2
      }
      index = lower.indexOf(key, index + key.length)
    }
  }

  const ranked = (Object.entries(scores) as [string, number][]).sort((a, b) => b[1] - a[1])
  const best = ranked[0]
  if (best && best[1] >= 2 && best[1] > (ranked[1]?.[1] ?? 0)) {
    return best[0] as 'person' | 'organization' | 'place'
  }
  return null
}

const sameEntity = (a: string, b: string): boolean => normalizeEntity(a) === normalizeEntity(b)

const addEntity = (set: Set<string>, value: string): void => {
  if (![...set].some((existing) => sameEntity(existing, value))) set.add(value)
}

const refineEntities = (extraction: Extraction, source: string): Extraction => {
  const sourceText = source.replace(/\s+/g, ' ').trim()
  const keep = (values: string[]): string[] =>
    [...new Set(values.map((value) => value.trim()).filter((value) => !isGenericEntity(value) && entityAppears(sourceText, value)))]

  const people = new Set(keep(extraction.people))
  const organizations = new Set(keep(extraction.organizations))
  const places = new Set(keep(extraction.places))
  const all = [...new Set([...people, ...organizations, ...places])]

  for (const value of all) {
    const suggested = classifyEntity(value, sourceText)
    if (!suggested) continue
    if (!people.has(value) && !organizations.has(value) && !places.has(value)) continue
    people.delete(value)
    organizations.delete(value)
    places.delete(value)
    if (suggested === 'person') addEntity(people, value)
    else if (suggested === 'organization') addEntity(organizations, value)
    else addEntity(places, value)
  }

  return {
    ...extraction,
    people: refineEntityList([...people], 'person').slice(0, 40),
    organizations: refineEntityList([...organizations], 'org').slice(0, 40),
    places: refineEntityList([...places], 'place').slice(0, 40),
  }
}

function normalize(
  data: unknown,
  fileName: string,
  chars: number,
  mode: 'heuristic' | 'ai',
  sourceText = '',
): Extraction {
  const record = (data ?? {}) as Record<string, unknown>
  const result: Extraction = {
    fileName,
    chars,
    ocr: false,
    ocrConfidence: undefined,
    summary: typeof record.summary === 'string' ? record.summary.trim().slice(0, 2000) : '',
    keyValues: asKeyValues(record.keyValues),
    people: asStringArray(record.people),
    organizations: asStringArray(record.organizations),
    places: asStringArray(record.places),
    dates: asStringArray(record.dates),
    amounts: asStringArray(record.amounts),
    facts: asActionItems(record.facts),
    actionItems: asActionItems(record.actionItems),
    relationships: asRelationships(record.relationships),
    warnings: [],
    mode,
  }
  return sourceText ? refineEntities(result, sourceText) : result
}

export const parseJson = (raw: string): unknown => {
  const text = raw.replace(/\r/g, '')

  const parseObjectAt = (start: number): unknown | null => {
    let depth = 0
    let inString = false
    let escaped = false
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i]
      if (inString) {
        if (escaped) escaped = false
        else if (ch === '\\') escaped = true
        else if (ch === '"') inString = false
        continue
      }
      if (ch === '"') {
        inString = true
        continue
      }
      if (ch === '{') depth += 1
      else if (ch === '}') {
        depth -= 1
        if (depth === 0) {
          const candidate = text.slice(start, i + 1)
          const relaxed = candidate.replace(/,\s*([}\]])/g, '$1')
          try {
            return JSON.parse(candidate)
          } catch {
            try {
              return JSON.parse(relaxed)
            } catch {
              return null
            }
          }
        }
      }
    }
    return null
  }

  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') {
      const parsed = parseObjectAt(i)
      if (parsed !== null) return parsed
    }
  }
  throw new Error('Model did not return a complete JSON object')
}

/**
 * The AI sometimes puts "Name\nTitle" into one field, so the first line is taken before cleaning.
 * The identity itself comes from entityClean, the same one the local scan and the wiki use — two
 * different notions of "the same entity" is how one person ends up as two.
 */
const cleanEntityValue = (value: string): string => canonicalClean(value.split(/\r?\n|\t/)[0].trim())

const isEntityAlias = (short: string, long: string): boolean => {
  const s = entityKey(short)
  const l = entityKey(long)
  if (!s || !l || s === l) return true
  if (!l.startsWith(s)) return false
  const rest = long.slice(short.length)
  return rest.startsWith(',') || rest.startsWith(' ') || rest.startsWith(' -') || rest.startsWith('–')
}

const mergeEntityList = (
  base: string[],
  extra: string[],
  kind: 'person' | 'org' | 'place',
): string[] => {
  const combined = [...extra, ...base].map(cleanEntityValue).filter(Boolean)
  const unique: string[] = []
  const seenKeys = new Set<string>()
  for (const value of combined) {
    const key = entityKey(value)
    if (!key || seenKeys.has(key)) continue
    seenKeys.add(key)
    unique.push(value)
  }
  const kept: string[] = []
  for (const value of [...unique].sort((a, b) => b.length - a.length)) {
    if (kept.some((existing) => isEntityAlias(value, existing))) continue
    kept.push(value)
  }
  return refineEntityList(kept, kind)
}

export function mergeExtract(base: Extraction, extra: Extraction): Extraction {
  const union = (a: string[], b: string[]): string[] => cap(dedupe([...a, ...b]), 60)
  /** Identity of a value, so the same fact under two labels is stored once. */
  const valueIdentity = (value: string): string => {
    const digits = (value ?? '').replace(/\D/g, '')
    if (digits.length >= 7) return `digits:${digits}`
    return `text:${(value ?? '').trim().toLowerCase()}`
  }
  const seen = new Set(base.keyValues.map((kv) => kv.key.toLowerCase()))
  const seenValues = new Set(
    base.keyValues.map((kv) => valueIdentity(kv.value ?? '')).filter((identity) => identity !== 'text:'),
  )
  const keyValues = [...base.keyValues]
  for (const kv of extra.keyValues) {
    const key = kv.key.toLowerCase()
    if (seen.has(key)) continue
    const identity = valueIdentity(kv.value ?? '')
    // The model re-states facts the local scan already found, under its own labels
    // ("billing_email" for "Email"). The value is what matters, not the label.
    if (identity !== 'text:' && seenValues.has(identity)) continue
    seen.add(key)
    if (identity !== 'text:') seenValues.add(identity)
    keyValues.push(kv)
  }
  const seenRelations = new Set(base.relationships.map(relKey))
  const relationships = [...base.relationships]
  for (const rel of extra.relationships) {
    const key = relKey(rel)
    if (seenRelations.has(key)) continue
    seenRelations.add(key)
    relationships.push(rel)
  }
  return {
    fileName: base.fileName,
    chars: base.chars,
    ocr: base.ocr || extra.ocr,
    ocrConfidence: base.ocrConfidence ?? extra.ocrConfidence,
    summary: extra.summary || base.summary,
    keyValues: cap(keyValues, 60),
    people: mergeEntityList(base.people, extra.people, 'person'),
    organizations: mergeEntityList(base.organizations, extra.organizations, 'org'),
    places: mergeEntityList(base.places, extra.places, 'place'),
    dates: union(base.dates, extra.dates),
    amounts: union(base.amounts, extra.amounts),
    facts: union(base.facts, extra.facts),
    actionItems: union(base.actionItems, extra.actionItems),
    relationships: cap(relationships, 60),
    warnings: [...base.warnings, ...extra.warnings],
    mode: extra.mode === 'ai' ? 'ai' : base.mode,
  }
}

function chunkText(text: string, size = 3500, overlap = 450): string[] {
  if (text.length <= size) return [text]
  const chunks: string[] = []
  let start = 0
  while (start < text.length) {
    let end = Math.min(start + size, text.length)
    if (end < text.length) {
      const cut = text.lastIndexOf('\n', end)
      if (cut > start + Math.floor(size * 0.6)) end = cut
    }
    chunks.push(text.slice(start, end))
    if (end >= text.length) break
    start = Math.max(end - overlap, start + 1)
  }
  return chunks
}

const pageLocation = () =>
  typeof window === 'undefined'
    ? { protocol: 'http:', hostname: 'localhost' }
    : { protocol: window.location.protocol, hostname: window.location.hostname }

/** Fetch that may reach LM Studio or Ollama on the LAN from the published https app. */
const lanFetch = (url: string, init: RequestInit): Promise<Response> => {
  const extra = localNetworkInit(url, pageLocation())
  return fetch(url, extra.targetAddressSpace ? ({ ...init, ...extra } as RequestInit) : init)
}

export async function listModels(baseUrl: string, mode: ServerMode = 'ollama'): Promise<ModelInfo[]> {
  const base = endpoointFor(baseUrl, mode)
  if (usesChatApi(mode)) {
    const res = await lanFetch(`${base}/v1/models`, { cache: 'no-store', headers: { ...authFor(mode) } })
    if (!res.ok) throw new Error(`${serverLabel(mode)} responded with ${res.status}`)
    const data = (await res.json()) as { data?: { id?: string }[] }
    return (data.data ?? [])
      .map((m) => ({ name: m.id ?? '', size: 0 }))
      .filter((m) => m.name && !/embedding|embed|image|vision|clip|whisper|tts/i.test(m.name))
  }
  const res = await lanFetch(`${base}/api/tags`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`Ollama responded with ${res.status}`)
  const data = (await res.json()) as { models?: { name?: string; size?: number }[] }
  return (data.models ?? [])
    .map((m) => ({ name: m.name ?? '', size: m.size ?? 0 }))
    .filter((m) => m.name)
    .sort((a, b) => b.size - a.size)
}

const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value.trim()
  if (!Array.isArray(value)) return ''
  return value
    .map((part) => {
      if (typeof part === 'string') return part
      if (part && typeof part === 'object' && 'text' in part && typeof part.text === 'string') return part.text
      return ''
    })
    .join('')
    .trim()
}

/**
 * The words the model meant to return. A reasoning trace is not the extraction: when JSON was
 * requested, keep only a JSON object found in that trace, so a thinking pass is not parsed as the answer
 * and then sent again.
 */
const assistantText = (
  message: { content?: unknown; reasoning_content?: unknown } | undefined,
  wantJson: boolean,
): string => {
  const content = textOf(message?.content)
  if (content) return content
  const reasoning = textOf(message?.reasoning_content)
  if (!wantJson) return reasoning
  return reasoning.match(/\{[\s\S]*\}/)?.[0] ?? ''
}

export async function ollamaChat(
  baseUrl: string,
  model: string,
  system: string,
  user: string,
  opts: { json?: boolean; signal?: AbortSignal; mode?: ServerMode; maxTokens?: number } = {},
): Promise<string> {
  const maxTokens = opts.maxTokens ?? MAX_OUTPUT_TOKENS
  const base = endpoointFor(baseUrl, opts.mode)
  const messages = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]

  if (usesChatApi(opts.mode)) {
    const provider = opts.mode ? providerByMode(opts.mode) : undefined
    // A Grok reasoning pass is not bounded by max_tokens. Cap the wait so a stalled call ends
    // and the document leaves "parsing", instead of sitting on the last percent.
    const signal =
      opts.mode === 'grok'
        ? AbortSignal.any([opts.signal, AbortSignal.timeout(90_000)].filter((item): item is AbortSignal => Boolean(item)))
        : opts.signal
    const call = async (extra: Record<string, unknown>) => {
      const tokenField = opts.mode === 'grok' ? 'max_completion_tokens' : 'max_tokens'
      const res = await lanFetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authFor(opts.mode) },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.1,
          stream: false,
          [tokenField]: opts.mode === 'grok' ? Math.min(maxTokens, 2048) : maxTokens,
          ...extra,
        }),
        signal,
      })
      if (!res.ok) {
        const detail = await res.text().catch(() => '')
        const hint =
          res.status === 401
            ? provider?.cloud
              ? ` — check the ${provider.keyLabel ?? provider.name + ' key'} in Settings.`
              : ' — check the server.'
            : ''
        throw new Error(`${serverLabel(opts.mode)} responded with ${res.status}${hint}${detail ? `: ${detail.slice(0, 200)}` : ''}`)
      }
      const data = (await res.json()) as {
        choices?: { message?: { content?: unknown; reasoning_content?: unknown } }[]
      }
      return assistantText(data.choices?.[0]?.message, Boolean(opts.json))
    }
    // LM Studio can be told to skip chain-of-thought. Grok 4.5+ defaults to high effort, which
    // holds the connection open; ask for the fastest effort that model accepts, and retry once
    // without it if the server refuses the field.
    const extra =
      opts.mode === 'openai'
        ? { chat_template_kwargs: { enable_thinking: false } }
        : opts.mode === 'grok'
          ? {
              reasoning_effort: grokReasoningEffort(model),
              ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
            }
          : {}
    try {
      return await call(extra)
    } catch (error) {
      if (opts.mode === 'grok' && error instanceof Error && /reasoning_effort|response_format|reasoningEffort/i.test(error.message)) {
        return await call({})
      }
      throw error
    }
  }

  const res = await lanFetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      messages,
      options: { temperature: 0.1, num_ctx: Math.max(8192, maxTokens + 2048), num_predict: maxTokens },
      format: opts.json ? 'json' : '',
    }),
    signal: opts.signal,
  })
  if (!res.ok) throw new Error(`Ollama responded with ${res.status}`)
  const data = (await res.json()) as { message?: { content?: string; thinking?: string } }
  return data.message?.content?.trim() || data.message?.thinking?.trim() || ''
}

const extractWithPrompts = async (
  baseUrl: string,
  model: string,
  prompts: string[],
  user: string,
  fileName: string,
  chars: number,
  signal: AbortSignal | undefined,
  mode: ServerMode,
): Promise<Extraction> => {
  let lastError: unknown = null
  for (const prompt of prompts) {
    try {
      const raw = await ollamaChat(baseUrl, model, prompt, user, {
        json: true,
        signal,
        mode,
      })
      const sourceText = user.replace(/=== DOCUMENT START ===|=== DOCUMENT END ===/g, ' ')
      const result = normalize(parseJson(raw), fileName, chars, 'ai', sourceText)
      if (!looksEmpty(result)) return result
      lastError = new Error('Model returned an empty extraction')
    } catch (e) {
      lastError = e
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Model did not return JSON')
}

export async function analyzeWithOllama(
  baseUrl: string,
  model: string,
  fileName: string,
  text: string,
  signal?: AbortSignal,
  mode: ServerMode = 'ollama',
  onProgress?: (percent: number) => void,
): Promise<Extraction> {
  const documentUser = `=== DOCUMENT START ===\n${text}\n=== DOCUMENT END ===`

  if (text.length <= 4000) {
    onProgress?.(10)
    const single = await extractWithPrompts(
      baseUrl,
      model,
      [SYSTEM_EXTRACT, SYSTEM_EXTRACT_SIMPLE],
      documentUser,
      fileName,
      text.length,
      signal,
      mode,
    )
    onProgress?.(100)
    return single
  }

  let merged: Extraction = {
    fileName,
    chars: text.length,
    ocr: false,
    summary: '',
    keyValues: [],
    people: [],
    organizations: [],
    places: [],
    dates: [],
    amounts: [],
    facts: [],
    actionItems: [],
    relationships: [],
    warnings: [],
    mode: 'ai',
  }

  const chunks = chunkText(text)
  const failures: string[] = []

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i]
    const chunkUser = `=== DOCUMENT START ===\n${chunk}\n=== DOCUMENT END ===`
    onProgress?.(3 + Math.round((i / chunks.length) * 87))
    try {
      const part = await extractWithPrompts(
        baseUrl,
        model,
        [SYSTEM_CHUNK, SYSTEM_CHUNK_SIMPLE],
        chunkUser,
        fileName,
        text.length,
        signal,
        mode,
      )
      merged = mergeExtract(merged, part)
    } catch (e) {
      failures.push(`Section ${i + 1} of ${chunks.length}: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  if (failures.length === chunks.length) {
    throw new Error(`Local AI did not return JSON for any section (${failures[0]})`)
  }
  if (looksEmpty(merged)) {
    throw new Error('Model returned no usable fields for any section')
  }
  if (failures.length > 0) {
    merged.warnings.push(
      `AI extraction completed for ${chunks.length - failures.length} of ${chunks.length} sections; ${failures.join(' ')}`,
    )
  }
  if (text.length > 4000) {
    merged.warnings.push('Long document: AI extraction was chunked to fit the local context; verify cross-section details.')
  }
  onProgress?.(95)

  const points = [
    ...merged.keyValues.map((kv) => `${kv.key}: ${kv.value}`),
    ...merged.people.map((p) => `person: ${p}`),
    ...merged.organizations.map((o) => `organization: ${o}`),
    ...merged.places.map((p) => `place: ${p}`),
    ...merged.dates.map((d) => `date: ${d}`),
    ...merged.amounts.map((a) => `amount: ${a}`),
    ...merged.actionItems.map((a) => `action: ${a}`),
    ...merged.relationships.map((r) => `relation: ${r.subject} -> ${r.predicate} -> ${r.object}`),
  ].join('\n')

  const summaryInput = points.length > 6000
    ? `${points.slice(0, 4000)}\n\n[...]\n\n${points.slice(-2000)}`
    : points

  if (points.length > 0) {
    try {
      merged.summary = (
        await ollamaChat(baseUrl, model, SYSTEM_SUMMARY, `Document: ${fileName}\n\n${summaryInput}`, { signal, mode })
      )
        .trim()
        .slice(0, 2000)
    } catch {
      // Summary is optional; the extracted fields still stand.
    }
  }

  onProgress?.(100)
  return merged
}
