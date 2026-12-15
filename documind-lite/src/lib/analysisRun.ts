/**
 * Two analyses of the same document can be in flight at once — the automatic pass after an upload and
 * a manual re-run — and whichever finishes last used to win, even if it was the older, failed one.
 * A run claims a token per document; a write that no longer owns the newest token is dropped. That is
 * how a failure from one attempt stopped being able to overwrite a success from a later one.
 */
export type RunLedger = Record<string, number>

/** Claim the newest run for a document and return its token. Mutates the ledger the caller owns. */
export function claimRun(ledger: RunLedger, docId: string): number {
  const token = (ledger[docId] ?? 0) + 1
  ledger[docId] = token
  return token
}

/** True when a run has been superseded — its result must not be written. */
export function isStale(ledger: RunLedger, docId: string, token: number): boolean {
  return (ledger[docId] ?? 0) !== token
}

/** A document already being analysed must not be started again. */
export function canStartRun(status: string): boolean {
  return status !== 'analyzing'
}

/**
 * One write for one outcome. The extraction, the model that produced it, the error if there was one
 * and the status are decided together, so a card can never show "failed" beside a model that worked.
 */
export function analysisWrite(input: {
  ok: boolean
  extraction?: unknown
  model?: string
  aiError?: string
  pending?: boolean
}): { status: 'done'; extraction?: unknown; model?: string; aiError?: string; pendingAi?: boolean } {
  return {
    status: 'done',
    ...(input.extraction ? { extraction: input.extraction } : {}),
    ...(input.ok && input.model ? { model: input.model } : {}),
    // A failure carries its reason and no model; a success carries its model and no reason.
    aiError: input.ok ? undefined : (input.aiError ?? 'the AI step failed'),
    pendingAi: input.pending || undefined,
  }
}
