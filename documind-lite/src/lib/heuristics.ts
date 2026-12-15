import type { Extraction, KeyValue, Relationship } from '../types'
import { refineEntityList, entityKey } from './entityClean'
import { consistencyChecks } from './checks'
import { INVOICE_TEXT_RE } from './libraryFields'
import { dedupe } from './util'

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const URL_RE = /\bhttps?:\/\/[^\s<>"']+/g
const MONEY_RE = /\$\s?\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\b\d{1,3}(?:,\d{3})+\.\d{2}\b/g
const DATE_RE =
  /\b(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b/g
const PHONE_RE = /(?:\+?1[-. ]?)?(?:\(\d{3}\)|\d{3})[-. ]\d{3}[-. ]\d{4}\b/g

const LINE_ITEM_RE =
  /^\s*\d+[.)]?\s+(.+?)\s+(\d+)\s*[xX]\s*\$([\d,]+\.\d{2})\s*\.*\s*\$(\d[\d,]*\.\d{2})\s*$/

const OCR_LEADER_RE = /(?:\.{3,}\s*)+[-+]{1,3}(?=\s|$)/

function cleanItemName(name: string): string {
  return name.replace(OCR_LEADER_RE, ' ').replace(/[.\s]+$/, '').replace(/\s+/g, ' ').trim()
}

const cap = <T,>(items: T[], n = 40): T[] => items.slice(0, n)

function pullPatterns(text: string, re: RegExp): string[] {
  return dedupe([...text.matchAll(re)].map((m) => m[0].trim()))
}

/** Same contact detail written two ways — "(405) 555-0142" and "405 555 0142" — is one detail. */
function contactKey(value: string): string {
  const digits = value.replace(/\D/g, '')
  if (digits.length >= 7) return `digits:${digits}`
  return `text:${value.trim().toLowerCase()}`
}

/**
 * Contact details found by pattern rather than by a key on the line: an invoice's reply-to address,
 * a website, a phone number. They land in the same key/value list the rest of the app already shows.
 */
function contactKeyValues(text: string, existing: KeyValue[]): KeyValue[] {
  const taken = new Set(existing.map((kv) => contactKey(kv.value ?? '')))
  const rows: KeyValue[] = []
  const add = (key: string, values: string[], limit = 4) => {
    for (const value of values.slice(0, limit)) {
      const clean = value.trim()
      const identity = contactKey(clean)
      if (!clean || taken.has(identity)) continue
      taken.add(identity)
      rows.push({ key, value: clean })
    }
  }
  add('Email', pullPatterns(text, EMAIL_RE))
  add('Website', pullPatterns(text, URL_RE))
  add('Phone', pullPatterns(text, PHONE_RE))
  return rows
}

function keyValuesFromLines(text: string): KeyValue[] {
  const out: KeyValue[] = []
  const seen = new Set<string>()
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.length > 300) continue
    // "Total Due: $800.00" and the far more common "Total Due $800.00" — invoices put money and
    // dates after the label without a colon, and missing that lost the total from the card and
    // from the CSV export.
    const match =
      line.match(/^[-*•]?\s*([A-Z][A-Za-z0-9 /&_'’-]{1,40}):\s*(.+?)\s*$/) ??
      line.match(
        /^[-*•]?\s*([A-Z][A-Za-z0-9 /&_'’-]{1,40})\s+(\$\s?\d[\d,]*(?:\.\d{2})?|\d{4}-\d{2}-\d{2})\s*$/,
      )
    if (!match) continue
    const key = match[1].replace(/\s+/g, ' ').trim()
    const value = match[2].trim()
    if (value.length > 500) continue
    const k = key.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ key, value })
    if (out.length >= 60) break
  }
  return out
}

function actionItemsFromLines(text: string): string[] {
  const out: string[] = []
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (LINE_ITEM_RE.test(line)) continue
    const bulleted = /^([-*•]|\d+[.)])\s+(.+)$/.test(line)
    const labeled = /^(action|todo|follow[ -]?up|next step)\s*[:,-]\s*(.+)$/i.test(line)
    if (!bulleted && !labeled) continue
    const value = (bulleted ? line.replace(/^([-*•]|\d+[.)])\s+/, '') : line.replace(/^action\s*[:,-]\s*/i, '')) .trim()
    if (value.length > 400) continue
    out.push(value)
    if (out.length >= 40) break
  }
  return dedupe(out)
}

function heuristicRelationships(
  text: string,
  keyValues: KeyValue[],
  actions: string[],
): Relationship[] {
  const out: Relationship[] = []
  const seen = new Set<string>()
  const add = (subject: string, predicate: string, object: string) => {
    const s = subject.trim()
    const p = predicate.trim()
    const o = object.trim()
    if (!s || !p || !o) return
    const key = `${s.toLowerCase()}|${p.toLowerCase()}|${o.toLowerCase()}`
    if (seen.has(key)) return
    seen.add(key)
    out.push({ subject: s.slice(0, 120), predicate: p.slice(0, 120), object: o.slice(0, 240) })
  }

  const doc = 'this document'
  for (const kv of keyValues) {
    if (/subtotal/i.test(kv.key)) add(doc, 'has subtotal', kv.value)
    else if (/total|balance|amount due/i.test(kv.key)) add(doc, 'has total', kv.value)
    else if (/invoice|po\s*number|pro forma|bill/.test(kv.key)) add(doc, 'is', kv.value)
    else if (/bill to|customer|client|vendor|ship to/i.test(kv.key)) add(doc, 'involves', kv.value)
  }
  for (const action of actions) add(doc, 'includes action', action)

  for (const line of text.split(/\r?\n/)) {
    const m = line.match(LINE_ITEM_RE)
    if (!m) continue
    const item = cleanItemName(m[1])
    add(item, 'quantity', m[2])
    add(item, 'unit price', `$${m[3]}`)
    add(item, 'line total', `$${m[4]}`)
  }

  return out.slice(0, 40)
}

const ORG_SUFFIX_RE =
  /\b(Inc|LLC|L\.L\.C|Corp|Corporation|Co|Company|Ltd|Limited|University|College|Institute|Academy|Hospital|Bank|Group|Holdings|Partners|Labs?|Foundation|Association|Society|Department|Agency|Ministry|City|County|State|Police|Fire|Dispatch)\b\.?/i

const PLACE_RE =
  /\b(?:in|at|from|inside|near|within|out of)\s+([A-Z][A-Za-z.]+(?:[ \t]+[A-Z][A-Za-z.]+){0,3})(?=[ \t]*[,.;:)]|$)/g
const CITY_COUNTRY_RE = /\b([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){0,2}),[ \t]*([A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){0,2})\b/g
const LOCALITY_RE = /\b([A-Z][A-Za-z.'-]+(?:[ \t]+[A-Z][A-Za-z.'-]+){0,2}),[ \t]*([A-Z]{2})\b([ \t]+\d{5}(?:-\d{4})?)?/g
const TITLE_PERSON_RE = /\b(?:Mr|Mrs|Ms|Dr|Sir|Dame)\.?[ \t]+([A-Z][a-z]+(?:[ \t]+[A-Z][A-Za-z]+){0,2})\b/g

/** Words that name what a person is, so "Marcus Webb, Purchasing Manager," is a person, not a company. */
const ROLE_WORD_RE =
  /\b(?:President|Vice President|Press Secretary|Secretary|Treasurer|Manager|Director|Officer|Agent|Attorney|Counsel|Chief|Sheriff|Captain|Professor|Editor|Publisher|Analyst|Coordinator|Supervisor|Engineer|Partner|Owner|Founder|Spokesperson|Senator|Governor|Mayor|Judge|Deputy|Commissioner|Inspector|Warden|Principal|Realtor|Broker)\b/

/** A prose name with its role in apposition: "Marcus Webb, Purchasing Manager, signed…". */
const PERSON_ROLE_RE =
  /\b([A-Z][a-z]{1,19}(?:[ \t]+[A-Z][a-z]{1,19}){1,2}),[ \t]+([A-Za-z][A-Za-z \t]{2,40}?)(?=,)/g

/** A prose name in an attribution: "said Marcus Webb", "according to Dana Reed". */
const PERSON_ATTRIBUTION_RE =
  /\b(?:said|says|told|stated|announced|reported|testified|wrote|according to)[ \t]+([A-Z][a-z]{1,19}(?:[ \t]+[A-Z][a-z]{1,19}){1,2})\b/g

/** A job title after a name means the line is about a person, not a place. */
const JOB_TITLE_RE =
  /\b(manager|officer|director|president|engineer|analyst|supervisor|coordinator|specialist|consultant|accountant|assistant|administrator|representative|purchas\w*|compliance|chief|owner|founder|partner)\b/i

const STREET_SUFFIX_RE =
  /\b(?:st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|hwy|highway|ste|suite|apt|ct|court|pl|place|way|ter|terrace|cir|circle|pkwy|parkway|sq|square|trl|trail|loop|pike)\b\.?$/i

const LABEL_GROUPS: Array<{ type: 'person' | 'organization' | 'place'; re: RegExp }> = [
  {
    type: 'person',
    re: /^(?:billed\s+to|bill\s+to|attention|attn\.?|contact|second\s+contact|client|customer|recipient|sold\s+to|attendee|guest|employee|representative|agent|operator|technician)\s*:/i,
  },
  {
    type: 'organization',
    re: /^(?:vendor|supplier|seller|company|organization|business|merchant|manufacturer|distributor|publisher|employer|contractor)\s*:/i,
  },
  {
    type: 'place',
    re: /^(?:ship\s+to|sell\s+to|site|location|address|warehouse|facility|office|branch|destination)\s*:/i,
  },
]

const NAME_STOP = new Set(
  'the this that these those there here then than them they them its it’s its she he his her we you your i a an and or but for with from as by on in to of at is are was were be been being do does did done have has had having will would can could should may might must not no yes so if then when where which who whom whose what why how all any both each few more most other some such only own same too very just also into over under about after before during between through above below up down out off again further once'.split(
    /\s+/,
  ),
)

const TITLE_WORDS = new Set(
  'the this that these those there here when where while which who whom whose what why how after before during between under over into onto upon within without across around behind beyond plus versus versus'.split(
    /\s+/,
  ),
)

export interface EntityGuess {
  people: string[]
  organizations: string[]
  places: string[]
}

const cleanName = (s: string): string => s.replace(/\s+/g, ' ').replace(/^[,\s]+|[,\s]+$/g, '').trim()

const ORG_NAME_RE =
  /\b([A-Z][A-Za-z.&'-]+(?:[ \t]+[A-Z][A-Za-z.&'-]+){0,4})[ \t]+(Inc|LLC|L\.L\.C|Corp|Corporation|Co|Company|Ltd|Limited|University|College|Institute|Academy|Hospital|Bank|Group|Holdings|Partners|Labs?|Foundation|Association|Society|Department|Agency|Ministry)\b\.?/g

const DOC_STOP = new Set(
  'Invoice Invoices Invoice Date Due Date PO Number Purchase Order Number Total Subtotal Tax Amount Amounts Balance Vendor Customer Client Ship Bill Billing Office Supplies Shipping Payment Payments Date Time Address Phone Email Fax'.split(
    /\s+/,
  ),
)

export function extractEntities(text: string): EntityGuess {
  const people = new Set<string>()
  const organizations = new Set<string>()
  const places = new Set<string>()
  const add = (set: Set<string>, value: string) => {
    const name = cleanName(value)
    if (name.length < 3 || name.length > 120) return
    const lower = name.toLowerCase()
    if (NAME_STOP.has(lower) || TITLE_WORDS.has(lower)) return
    if (DOC_STOP.has(lower)) return
    set.add(name)
  }

  for (const m of text.matchAll(TITLE_PERSON_RE)) add(people, m[1])

  // Names from running text, but only when the sentence says what the person is or what they did.
  // Without that cue ("Northwind Traders") a company and a person look identical, and guessing
  // would fill the wiki with invented people — so the role or the attribution is the evidence.
  for (const m of text.matchAll(PERSON_ROLE_RE)) {
    if (ROLE_WORD_RE.test(m[2])) add(people, m[1])
  }
  for (const m of text.matchAll(PERSON_ATTRIBUTION_RE)) add(people, m[1])

  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].replace(/^\s*[-*•]\s*/, '').trim()
    const group = LABEL_GROUPS.find((g) => g.re.test(line))
    if (!group) continue
    let value = line.replace(group.re, '').trim()
    if (!value) {
      for (let j = i + 1; j < Math.min(i + 4, lines.length); j += 1) {
        const next = lines[j].replace(/^\s*[-*•]\s*/, '').trim()
        if (!next) continue
        if (LABEL_GROUPS.some((g) => g.re.test(next))) break
        if (/@|https?:\/\//.test(next)) break
        value = next
        break
      }
    }
    if (!value) continue
    if (/@|https?:\/\//.test(value)) continue
    if (group.type === 'person') value = value.replace(/\s+\d.*$/, '').replace(/,\s*\d.*$/, '')
    value = cleanName(value)
    if (group.type === 'person') value = value.replace(/[.,;:]+$/, '').trim()
    if (!value || value.length < 2 || value.length > 120) continue
    if (group.type === 'organization' || ORG_SUFFIX_RE.test(value)) add(organizations, value)
    else if (group.type === 'place') add(places, value)
    else add(people, value)
  }

  // Orgs written in caps or without the labeled form, e.g. "ACME SUPPLY CO." on its own line.
  for (const line of lines) {
    const candidate = cleanName(line)
    if (candidate.length < 3 || candidate.length > 80) continue
    if (/[@\d:;]/.test(candidate)) continue
    if (!ORG_SUFFIX_RE.test(candidate)) continue
    add(organizations, candidate)
  }

  for (const m of text.matchAll(ORG_NAME_RE)) {
    if (!DOC_STOP.has(m[1].split(/\s+/)[0].toLowerCase())) add(organizations, m[0])
  }

  const personKeys = new Set([...people].map((person) => entityKey(person)))
  /**
   * A place candidate that is really a person with a job title ("Marcus Webb, Purchasing Manager")
   * or that starts with someone already named is not a place.
   */
  const isPlace = (value: string): boolean => {
    const clean = value.trim()
    if (!clean) return false
    if (JOB_TITLE_RE.test(clean)) return false
    const head = entityKey(clean.split(',')[0] ?? '')
    return !(head && personKeys.has(head))
  }

  for (const m of text.matchAll(PLACE_RE)) {
    const value = m[1]
    if (ORG_SUFFIX_RE.test(value)) organizations.add(value)
    else if (isPlace(value)) places.add(value)
  }

  for (const m of text.matchAll(LOCALITY_RE)) {
    if (DOC_STOP.has(m[1].split(/\s+/)[0].toLowerCase())) continue
    if (STREET_SUFFIX_RE.test(m[1].trim())) continue
    const locality = `${m[1]}, ${m[2]}${m[3] ?? ''}`
    if (isPlace(locality)) places.add(locality)
  }

  for (const m of text.matchAll(CITY_COUNTRY_RE)) {
    if (DOC_STOP.has(m[1].split(/\s+/)[0].toLowerCase())) continue
    // Skip street-line fragments such as "St, Shawnee" / "Blvd, Oklahoma".
    if (STREET_SUFFIX_RE.test(m[1].trim())) continue
    const locality = m[2] ? `${m[1]}, ${m[2]}` : m[1]
    if (isPlace(locality)) places.add(locality)
  }

  return {
    people: refineEntityList([...people], 'person').slice(0, 40),
    organizations: refineEntityList([...organizations], 'org').slice(0, 40),
    places: refineEntityList([...places], 'place').slice(0, 40),
  }
}

export function heuristicExtract(
  fileName: string,
  text: string,
  ocr = false,
  ocrConfidence?: number,
): Extraction {
  const clean = text
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const warnings: string[] = []
  if (ocr) warnings.push('Scanned content was read with local OCR (Tesseract).')
  if (ocr && typeof ocrConfidence === 'number' && ocrConfidence < 70) {
    warnings.push(`OCR confidence is low (${Math.round(ocrConfidence)}%). Check the raw text before relying on a value.`)
  }
  if (clean.length < 80) {
    warnings.push('Very little text was extracted. If this is a scanned PDF, it likely needs OCR (not included here).')
  }

  const paragraphs = clean
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 60)
  const fallback = clean.replace(/\s+/g, ' ').trim()
  const summary = (paragraphs[0] ?? fallback).slice(0, 1200)
  const lineValues = keyValuesFromLines(clean)
  // An invoice number usually sits on the header line without a colon, so the labelled pairs miss it.
  // The pattern comes from libraryFields, so this stored value and the Library display cannot drift.
  const invoiceMatch = INVOICE_TEXT_RE.exec(clean)?.[1]
  const invoiceRow =
    invoiceMatch && !lineValues.some((kv) => /^invoice/i.test(kv.key))
      ? [{ key: 'Invoice', value: invoiceMatch }]
      : []
  // Contact details are not always labelled, so they are found by shape — never duplicating a value
  // the document already stated.
  const keyValues = [...lineValues, ...invoiceRow, ...contactKeyValues(clean, [...lineValues, ...invoiceRow])]
  const actions = cap(actionItemsFromLines(clean), 40)
  const entities = extractEntities(clean)

  const extraction: Extraction = {
    fileName,
    chars: clean.length,
    ocr,
    ocrConfidence,
    summary: paragraphs.length
      ? summary
      : 'No long paragraphs found — see the extracted values and raw text below.',
    keyValues,
    people: entities.people,
    organizations: entities.organizations,
    places: entities.places,
    dates: cap(pullPatterns(clean, DATE_RE), 40),
    amounts: cap(pullPatterns(clean, MONEY_RE), 40),
    facts: [],
    actionItems: actions,
    relationships: heuristicRelationships(clean, keyValues, actions),
    warnings,
    mode: 'heuristic',
  }
  // Facts the document states, derived without a model: labelled values and explicit relationships.
  // This is what makes the Facts view fill from a local scan, before any AI runs.
  extraction.facts = cap(
    dedupe([
      ...extraction.keyValues.map((kv) => `${kv.key}: ${kv.value}`),
      ...extraction.relationships.map((rel) => `${rel.subject} ${rel.predicate} ${rel.object}`),
    ]),
    40,
  )
  extraction.warnings.push(...consistencyChecks(extraction))
  return extraction
}
