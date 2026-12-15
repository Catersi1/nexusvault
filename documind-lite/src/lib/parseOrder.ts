export interface ParseCandidate {
  text?: string
  /** Pages, when the reader knows them (PDFs). */
  pageCount?: number
  file?: { size?: number; name?: string }
  extraction?: {
    people: string[]
    organizations: string[]
    places: string[]
    dates: string[]
    facts: string[]
  }
}

export type ParseDifficulty = 'easy' | 'medium' | 'hard'

/** Roughly how many characters of text one model call can take. */
const CHUNK_CHARS = 6000

/** How many model chunks a document will need. A scanned page with no text needs OCR on top. */
export function estimateChunks(text: string): number {
  const chars = text.replace(/\s+/g, ' ').trim().length
  return Math.max(1, Math.ceil(chars / CHUNK_CHARS))
}

/**
 * A difficulty score, in "rough work units". It is not a time estimate — it only has to rank one
 * document against another, and it must never claim a huge scan is cheap: the whole point is that
 * the cheap things are finished and readable first.
 */
export function estimateParseCost(doc: ParseCandidate): number {
  const text = doc.text ?? ''
  const chars = text.replace(/\s+/g, ' ').trim().length
  // No text at all means OCR (a scan): the heaviest thing the app does.
  if (chars === 0) {
    const pages = Math.max(1, doc.pageCount ?? 1)
    return 5000 + pages * 200 + Math.round((doc.file?.size ?? 0) / 2000)
  }
  const chunks = estimateChunks(text)
  const pages = doc.pageCount ?? 0
  return Math.round(chars / 4) + chunks * 200 + pages * 40
}

export function difficultyOf(doc: ParseCandidate): ParseDifficulty {
  const cost = estimateParseCost(doc)
  if (cost < 1500) return 'easy'
  if (cost < 7000) return 'medium'
  return 'hard'
}

export function difficultyLabel(difficulty: ParseDifficulty): string {
  if (difficulty === 'easy') return 'quick'
  if (difficulty === 'medium') return 'medium'
  return 'heavy'
}

/**
 * Order documents for parsing: the cheapest first, so small and easy items are finished and usable
 * while the heavy scans are still running. Ties keep their existing order (stable sort).
 */
export function orderForParsing<T extends ParseCandidate>(docs: T[]): T[] {
  return docs
    .map((doc, index) => ({ doc, index, cost: estimateParseCost(doc) }))
    .sort((a, b) => a.cost - b.cost || a.index - b.index)
    .map((entry) => entry.doc)
}

/** A sentence for the parse strip, describing the order the queue is being worked in. */
export function orderNote(docs: ParseCandidate[]): string {
  const ordered = orderForParsing(docs)
  if (ordered.length <= 1) return 'easiest first'
  const first = difficultyLabel(difficultyOf(ordered[0]))
  const last = difficultyLabel(difficultyOf(ordered[ordered.length - 1]))
  return `easiest first (${first} → ${last})`
}

/** Order any list cheapest-first by its own text (used when importing research responses). */
export function orderByText<T>(items: T[], text: (item: T) => string): T[] {
  return items
    .map((item, index) => ({ item, index, cost: estimateParseCost({ text: text(item) }) }))
    .sort((a, b) => a.cost - b.cost || a.index - b.index)
    .map((entry) => entry.item)
}
