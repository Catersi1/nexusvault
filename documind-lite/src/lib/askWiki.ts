import type { WikiProfile, WorkspaceDoc, WorkspaceSettings } from '../types'
import { parserStatusName } from './providers'
import { askLocal } from './workspace'

/**
 * Ask the wiki: a question goes in, and the answer comes back grounded in numbered evidence taken
 * from the vault. Retrieval is deterministic (no model), so the same question always searches the
 * same facts; the model is only allowed to phrase an answer from that evidence and must cite it.
 */

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'of', 'and', 'or', 'to', 'in', 'on', 'at', 'for', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'who', 'what', 'when', 'where', 'which', 'how', 'why', 'did', 'does', 'do',
  'with', 'by', 'from', 'that', 'this', 'these', 'those', 'it', 'its', 'as', 'about', 'into', 'over',
  'after', 'before', 'than', 'then', 'they', 'them', 'their', 'he', 'she', 'his', 'her', 'him', 'we',
  'you', 'your', 'i', 'me', 'my', 'there', 'here', 'all', 'any', 'each', 'not', 'no', 'was', 'has',
  'have', 'had', 'will', 'would', 'can', 'could', 'should', 'tell', 'show', 'give', 'list', 'many',
])

export interface Evidence {
  /** 1-based label used in citations: the model is told to write [2], never a file name. */
  ref: number
  kind: 'sentence' | 'page'
  docId: string
  file: string
  /** The page this evidence speaks to, when a page mentions the same words. */
  page: string
  text: string
  /** How the document opens, so an answer can name the invoice/report it quotes. */
  lead?: string
  score: number
}

/** The meaningful words of a question: lowercased, stop words and one-letter noise dropped. */
export function queryTerms(query: string): string[] {
  const words = (query ?? '')
    .toLowerCase()
    .split(/[^a-z0-9$%.@-]+/)
    .map((word) => word.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
  return [...new Set(words)]
}

/** Sentences from a document's text, whitespace-trimmed and length-capped. */
export function docSentences(text: string, cap = 300): string[] {
  return (text ?? '')
    .replace(/\s+/g, ' ')
    // Split at sentence enders, semicolons and line breaks — never at a colon, because
    // "Contact: Marcus Webb, Purchasing Manager." is one fact and shredding it loses the answer.
    .split(/(?<=[.!?])\s+|(?<=;)\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 2 && sentence.length <= cap)
}

const has = (haystack: string, needle: string) => haystack.includes(needle)

/**
 * Rank the vault against a question. A sentence scores for each question term it contains, with a
 * bonus when it names one of the entities in the registry, so "who is the purchasing manager?"
 * surfaces the sentence that has both the title and the name.
 */
export function selectEvidence(
  query: string,
  docs: WorkspaceDoc[],
  profiles: WikiProfile[],
  limit = 8,
): Evidence[] {
  const terms = queryTerms(query)
  if (terms.length === 0) return []
  const question = (query ?? '').toLowerCase()
  const namedEntities = profiles.filter((profile) => has(question, profile.name.toLowerCase()))
  const out: Omit<Evidence, 'ref'>[] = []
  const seen = new Set<string>()

  for (const doc of docs) {
    const text = (doc.text ?? '').replace(/\s+/g, ' ')
    if (!text) continue
    const lead = docSentences(text, 140)[0] ?? text.slice(0, 140)
    for (const sentence of docSentences(text)) {
      const lower = sentence.toLowerCase()
      let matches = 0
      for (const term of terms) if (has(lower, term)) matches += 1
      if (matches === 0) continue
      // A sentence that answers the question names the thing asked about; score it above a
      // sentence that merely repeats a common word.
      const names = namedEntities.filter((profile) => has(lower, profile.name.toLowerCase()))
      const score = matches + names.length * 3 + (matches === terms.length ? 1 : 0)
      const key = lower.slice(0, 160)
      if (seen.has(key)) continue
      seen.add(key)
      out.push({
        kind: 'sentence',
        docId: doc.id,
        file: doc.file?.name ?? 'document',
        page: names[0]?.name ?? '',
        text: sentence,
        lead: lead === sentence ? undefined : lead,
        score,
      })
    }
  }

  // A page's own summary counts as evidence too, so a written-up wikis answers from its pages.
  for (const profile of profiles) {
    const body = [profile.bio, ...(profile.keySignals ?? [])].filter(Boolean).join(' ')
    if (!body.trim()) continue
    const lower = body.toLowerCase()
    const matches = terms.filter((term) => has(lower, term)).length
    if (matches === 0) continue
    const score = matches + 2 + (has(question, profile.name.toLowerCase()) ? 3 : 0)
    out.push({
      kind: 'page',
      docId: '',
      file: profile.name,
      page: profile.name,
      text: body.replace(/\s+/g, ' ').slice(0, 300),
      score,
    })
  }

  return out
    .sort((a, b) => b.score - a.score || a.text.localeCompare(b.text))
    .slice(0, Math.max(1, limit))
    .map((item, index) => ({ ...item, ref: index + 1 }))
}

export const ASK_SYSTEM = [
  'You answer questions about a private, offline document vault.',
  'Use only the numbered evidence supplied. Cite the numbers you used in square brackets, like [2].',
  'Quote figures exactly as they appear. If the evidence does not answer the question, say so in one sentence and stop.',
  'Never invent names, dates, amounts or relationships.',
].join(' ')

/** The evidence, numbered, exactly as the model will cite it. */
export function buildAskPrompt(query: string, evidence: Evidence[]): string {
  const lines = evidence.map((item) => {
    const where = item.page && item.page !== item.file ? ` (page: ${item.page})` : ''
    const lead = item.lead && !item.text.includes(item.lead) ? ` (document opens: ${item.lead})` : ''
    return `[${item.ref}] ${item.file}${where} — ${item.text}${lead}`
  })
  return [
    `Question: ${query.trim()}`,
    '',
    'Evidence:',
    lines.join('\n') || '(no matching evidence was found in the vault)',
  ].join('\n')
}

/** The citation numbers an answer actually used, ignoring any that point outside the evidence. */
export function citedRefs(answer: string, evidenceCount: number): number[] {
  const found = new Set<number>()
  for (const match of (answer ?? '').matchAll(/\[(\d{1,2})\]/g)) {
    const ref = Number(match[1])
    if (ref >= 1 && ref <= evidenceCount) found.add(ref)
  }
  return [...found].sort((a, b) => a - b)
}

/** Used when the model is off, slow, or empty: the reader still gets the evidence we found. */
export function localAnswer(evidence: Evidence[], who?: string): string {
  if (evidence.length === 0) return 'Nothing in this vault matches the question yet.'
  const top = evidence[0]
  const where = top.page && top.page === top.file ? `the page “${top.page}”` : `“${top.file}”`
  const lead = who?.trim() ? `${who.trim()} did not answer.` : 'No model answer is available.'
  return `${lead} The closest evidence is in ${where}: ${top.text}`
}

export interface WikiAnswer {
  answer: string
  evidence: Evidence[]
  cited: number[]
  /** 'model' when the local model wrote the answer, 'local' when we fell back to the evidence. */
  source: 'model' | 'local'
  reason?: string
}

/**
 * Answer a question from the vault. Retrieval always runs, so a model that is off, slow or empty
 * degrades to the evidence itself instead of an empty panel — with the reason attached.
 */
export async function askWiki(
  settings: WorkspaceSettings,
  query: string,
  docs: WorkspaceDoc[],
  profiles: WikiProfile[],
  opts: { limit?: number; maxTokens?: number; signal?: AbortSignal } = {},
): Promise<WikiAnswer> {
  const evidence = selectEvidence(query, docs, profiles, opts.limit ?? 8)
  if (evidence.length === 0) {
    return { answer: localAnswer(evidence), evidence, cited: [], source: 'local', reason: 'no matching evidence' }
  }
  if (!settings.useAI || !settings.model) {
    return { answer: localAnswer(evidence), evidence, cited: [], source: 'local', reason: 'AI is off' }
  }
  try {
    const text = (
      await askLocal(settings, ASK_SYSTEM, buildAskPrompt(query, evidence), {
        maxTokens: opts.maxTokens,
        signal: opts.signal,
      })
    ).trim()
    if (!text) {
      return {
        answer: localAnswer(evidence, parserStatusName(settings.mode, settings.model)),
        evidence,
        cited: [],
        source: 'local',
        reason: 'the model returned nothing',
      }
    }
    return { answer: text, evidence, cited: citedRefs(text, evidence.length), source: 'model' }
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'the model call failed'
    return {
      answer: localAnswer(evidence, parserStatusName(settings.mode, settings.model)),
      evidence,
      cited: [],
      source: 'local',
      reason,
    }
  }
}

/**
 * Answer a question from the vault. Retrieval always runs, so a model that is off, slow or empty
 * degrades to the evidence itself instead of an empty panel — with the reason attached.
 */
