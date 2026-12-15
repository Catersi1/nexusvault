import type { WorkspaceDoc } from '../types'

/**
 * Measured workload, not guesses. The app knows how many characters each document holds and how it was
 * chunked for the model, so it can report the token volume a month of documents really adds up to —
 * which is the number that decides whether to pay an API, run serverless, or rent a GPU.
 */
/** Characters per model chunk, matching the extractor's own chunking. */
export const CHUNK_CHARS = 6000
/** Rough tokens per character for the models the app talks to. */
export const CHARS_PER_TOKEN = 4
/** The system prompt and JSON frame sent with every chunk. */
export const PROMPT_OVERHEAD_TOKENS = 500
/** Output the extractor is allowed to produce per call. */
export const OUTPUT_CAP_TOKENS = 6000

export interface DocUsage {
  name: string
  chars: number
  chunks: number
  inputTokens: number
  /** Output tokens actually produced, estimated from the size of the extraction. */
  outputTokens: number
  /** Output tokens the cap would allow, for a worst case. */
  outputCapTokens: number
}

export function estimateTokens(chars: number): number {
  return Math.max(0, Math.round((chars ?? 0) / CHARS_PER_TOKEN))
}

export function chunksFor(chars: number): number {
  const c = Math.max(0, chars ?? 0)
  if (c === 0) return 0
  return Math.max(1, Math.ceil(c / CHUNK_CHARS))
}

/** What one document costs the model: chunks in, extraction out. */
export function docUsage(doc: WorkspaceDoc): DocUsage {
  const chars = (doc.text ?? '').length || (doc.extraction?.chars ?? 0)
  const chunks = chunksFor(chars)
  const ex = doc.extraction
  // The answer is JSON; its length is a fair proxy for the output tokens it took.
  const outChars = ex
    ? JSON.stringify(ex).length
    : 0
  return {
    name: doc.file?.name ?? 'document',
    chars,
    chunks,
    inputTokens: chunks * (estimateTokens(Math.min(chars, CHUNK_CHARS)) + PROMPT_OVERHEAD_TOKENS),
    outputTokens: estimateTokens(outChars),
    outputCapTokens: chunks * OUTPUT_CAP_TOKENS,
  }
}

export interface Workload {
  docs: number
  parsed: number
  chars: number
  chunks: number
  inputTokens: number
  outputTokens: number
  /** The biggest single document, which is what makes a burst long. */
  heaviest: DocUsage | null
  /** Typical vs heavy split, so a month can be extrapolated honestly. */
  typical: number
  heavy: number
}

export function projectUsage(docs: WorkspaceDoc[]): Workload {
  const rows = docs.map(docUsage)
  const parsed = rows.filter((row) => row.chars > 0)
  let heaviest: DocUsage | null = null
  for (const row of parsed) if (!heaviest || row.inputTokens > heaviest.inputTokens) heaviest = row
  return {
    docs: docs.length,
    parsed: parsed.length,
    chars: parsed.reduce((n, row) => n + row.chars, 0),
    chunks: parsed.reduce((n, row) => n + row.chunks, 0),
    inputTokens: parsed.reduce((n, row) => n + row.inputTokens, 0),
    outputTokens: parsed.reduce((n, row) => n + row.outputTokens, 0),
    heaviest,
    typical: parsed.filter((row) => row.chunks <= 4).length,
    heavy: parsed.filter((row) => row.chunks > 4).length,
  }
}

export interface PricePoint {
  name: string
  /** USD per million tokens. */
  input: number
  output: number
  note: string
}

/**
 * Rates the app can show next to the measured volume. These are the published figures as of
 * December 2026; they move, so the label says "as listed" rather than pretending to be a quote.
 */
export const PRICE_POINTS: PricePoint[] = [
  { name: 'DeepSeek V4 Flash, off-peak', input: 0.15, output: 0.6, note: 'peak is double; cached re-runs are $0.003/M in' },
  { name: 'DeepSeek V4 Pro, off-peak', input: 0.66, output: 1.98, note: 'stronger on dense documents' },
  { name: 'Serverless GPU (24 GB, L4)', input: 0, output: 0, note: '$0.44/hr of real inference, scale-to-zero' },
  { name: 'Rented GPU, always on', input: 0, output: 0, note: '$0.34-0.89/hr — you pay for idle too' },
]

export interface CostEstimate {
  name: string
  note: string
  /** USD for this measured set of documents. */
  cost: number
  /** USD per document, so a month can be extrapolated. */
  perDoc: number
}

export function costEstimates(usage: Workload, gpuHoursPerDoc = 0.008, monthHours = 730): CostEstimate[] {
  const inM = usage.inputTokens / 1e6
  const outM = usage.outputTokens / 1e6
  const divisor = Math.max(1, usage.parsed)
  return PRICE_POINTS.map((price) => {
    let cost: number
    if (price.name.startsWith('Serverless')) {
      // Scale-to-zero: you pay only for the hours actually inferring.
      cost = usage.parsed * gpuHoursPerDoc * 0.44
    } else if (price.name.startsWith('Rented GPU')) {
      // Reserved: the card is billed all month whether or not it worked. This is the trap at low volume.
      cost = monthHours * 0.34
    } else {
      cost = inM * price.input + outM * price.output
    }
    return { name: price.name, note: price.note, cost, perDoc: cost / divisor }
  })
}

/** "1.2M" / "840k" — compact enough for a stat card. */
export function fmtTokens(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`
  return String(Math.round(n))
}

/** A month projected from what has actually been parsed, per document volume. */
export function projectMonth(usage: Workload, docsPerMonth: number): { inputTokens: number; outputTokens: number } {
  const divisor = Math.max(1, usage.parsed)
  const scale = docsPerMonth / divisor
  return {
    inputTokens: Math.round(usage.inputTokens * scale),
    outputTokens: Math.round(usage.outputTokens * scale),
  }
}
