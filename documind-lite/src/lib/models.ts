export interface ModelInfo {
  name: string
  size: number
}

/** Models that cannot chat: embeddings, rerankers, vision-only, audio, image generators. */
export const isNonChatModel = (name: string): boolean =>
  /embedding|embed|rerank|clip|whisper|tts|speech|image|vision|minilm|bge|nomic|e5[-_]|gte[-_]|(^|[-_ ])vl([-_ \d]|$)/i.test(
    name,
  )

/**
 * Choose a model to use when the user has not picked one. Chat-capable models only, then the
 * largest that fits the machine's budget (quality first), with a preference for the 6–9B range
 * that runs comfortably — a model that does not fit fails at load time and yields nothing.
 */
export function pickDefaultModel(models: ModelInfo[], limitBytes = 8 * 1024 ** 3): string {
  const chat = models.filter((model) => model.name && !isNonChatModel(model.name))
  if (chat.length === 0) return ''
  const fits = chat.filter((model) => model.size > 0 && model.size <= limitBytes)
  const pool = fits.length > 0 ? fits : chat
  const comfortable = pool.find((model) => /(^|[^0-9])(6b|7b|8b|9b)([^0-9]|$)/i.test(model.name))
  if (comfortable) return comfortable.name
  const largest = [...pool].sort((a, b) => (b.size || 0) - (a.size || 0))[0]
  return (largest ?? pool[0] ?? chat[0]).name
}

/** Documents that are read but have never been parsed by the local model. */
export function docsAwaitingAi<
  T extends { text?: string; status: string; pendingAi?: boolean; extraction?: { mode?: string } },
>(docs: T[]): T[] {
  return docs.filter(
    (doc) =>
      doc.status === 'done' &&
      doc.pendingAi !== true &&
      Boolean(doc.text) &&
      doc.extraction !== undefined &&
      doc.extraction.mode !== 'ai',
  )
}
