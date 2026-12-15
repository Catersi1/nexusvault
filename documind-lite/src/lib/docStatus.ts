export interface DocStatusShape {
  status: 'reading' | 'analyzing' | 'done' | 'error'
  pendingAi?: boolean
  aiProgress?: number
  aiError?: string
  ocr?: boolean
  extraction?: { mode: 'heuristic' | 'ai'; ocr?: boolean; model?: string } | null
}

/**
 * The one-line status a document card shows. Kept out of the component so every state — including a
 * re-run that failed while a good AI extraction is still shown — is testable without a browser.
 */
export function docStatusLabel(doc: DocStatusShape, parser?: string): string {
  const mode = doc.extraction?.mode
  const running = parser?.trim() || 'local AI'
  const finished = doc.extraction?.model?.trim() || 'local AI'
  const base =
    doc.status === 'reading'
      ? 'reading text…'
      : doc.status === 'analyzing'
        ? `running ${running}… ${Math.round(doc.aiProgress ?? 0)}%`
        : doc.status === 'error'
          ? 'could not read file'
          : doc.pendingAi
            ? parser?.trim()
              ? `queued for ${running}…`
              : 'AI queued…'
            : doc.aiError
              ? // A failed run must not look like a successful one.
                mode === 'ai'
                ? 'AI kept · last run failed'
                : 'local scan only · AI failed'
              : mode === 'ai'
                ? `done with ${finished}`
                : 'done · local scan only'
  const ocr = doc.extraction?.ocr || doc.ocr
  return ocr ? `${base} · OCR` : base
}
