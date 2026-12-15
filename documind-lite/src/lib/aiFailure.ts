/**
 * AI failures arrive as raw text: "responded with 401", "fetch failed", "AbortError: signal timed out".
 * This turns them into something a person can act on, and decides whether trying again later is likely
 * to help. Keeping it pure means the wording is testable and the same everywhere it is shown.
 */
export interface AiFailure {
  /** One short phrase for a status pill or a single line. */
  short: string
  /** What to do about it, if anything. */
  advice: string
  /** True when retrying later is likely to succeed without the user changing anything. */
  transient: boolean
}

export function describeAiFailure(raw: string): AiFailure {
  const text = (raw ?? '').trim()
  const lower = text.toLowerCase()

  if (/401|unauthorized|invalid api key|authentication|api key/i.test(lower)) {
    return {
      short: 'the AI key was rejected',
      advice: 'Check the API key in Settings, or switch back to a local model.',
      transient: false,
    }
  }
  if (/429|rate limit|too many requests|quota/i.test(lower)) {
    return { short: 'the AI service is rate-limiting', advice: 'Wait a moment and run it again.', transient: true }
  }
  if (/402|insufficient|quota exceeded|billing|credit/i.test(lower)) {
    return { short: 'the AI service is out of credit', advice: 'Top up the account or switch to a local model.', transient: false }
  }
  if (/404|not found|no such model|model not found/i.test(lower)) {
    return { short: 'no model at that address', advice: 'Pick a model in the Extract sidebar, or check the endpoint in Settings.', transient: false }
  }
  if (/abort|timed out|timeout|deadline/i.test(lower)) {
    return { short: 'the model took too long', advice: 'Try again, or use a smaller document or a faster model.', transient: true }
  }
  if (/failed to fetch|networkerror|network error|load failed|econnrefused|econnreset|proxy|not answering/i.test(lower)) {
    return { short: 'the AI server could not be reached', advice: 'Start the server, or check the address in Settings. Files are still read locally.', transient: true }
  }
  if (/out of memory|insufficient system resources|too large|context|model loading|not loaded|500|502|503|504/i.test(lower)) {
    return { short: 'the model could not answer this document', advice: 'Try a smaller output budget, a smaller document, or a different model.', transient: true }
  }
  if (/invalid json|unexpected token|parse|no json/i.test(lower)) {
    return { short: 'the model answered with something unusable', advice: 'Run it again — the app already retries once with a repair pass.', transient: true }
  }
  if (!text) {
    return { short: 'the AI step failed', advice: 'Run it again from the document card.', transient: true }
  }
  // Nothing recognised: keep the server's own words rather than inventing a reason.
  return { short: text.slice(0, 120), advice: 'Run it again from the document card.', transient: true }
}

/** The line shown on a document card and in the warnings list when the AI step failed. */
export function aiFailureLine(raw: string): string {
  const { short, advice } = describeAiFailure(raw)
  return `Local AI did not finish this document: ${short}. ${advice}`
}
