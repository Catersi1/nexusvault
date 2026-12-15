import { analysisWrite, canStartRun, claimRun, isStale, type RunLedger } from '../src/lib/analysisRun.ts'

/**
 * A stale run overwriting a newer result is how a document ended up with a failed-run error beside a
 * successful model, and a card that contradicted itself. These checks pin the rule that stops it.
 */
let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}
function checkTrue(name: string, value: unknown, detail = '') {
  const ok = Boolean(value)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? `\n   ${detail}` : ''}`)
  if (!ok) failures += 1
}

// 1. Tokens only ever move forward, per document.
const ledger: RunLedger = {}
const first = claimRun(ledger, 'doc-1')
const second = claimRun(ledger, 'doc-1')
const other = claimRun(ledger, 'doc-2')
check('the first run claims token 1', first, 1)
check('the next run claims token 2', second, 2)
check('a different document has its own count', other, 1)
checkTrue('the newest token for a document is the current one', !isStale(ledger, 'doc-1', second))

// 2. The exact bug: an older run finishing late must not be written.
checkTrue('the earlier run is now stale', isStale(ledger, 'doc-1', first))
checkTrue('the second document is untouched by the first document runs', !isStale(ledger, 'doc-2', other))
checkTrue('a token never seen is stale', isStale(ledger, 'doc-3', 1))

// 3. Simulating the real sequence: the automatic pass fails, the manual re-run succeeds, then the
//    automatic pass's failure write arrives late.
const sim: RunLedger = {}
const auto = claimRun(sim, 'd')
const manual = claimRun(sim, 'd')
let stored: Record<string, unknown> = { extraction: { mode: 'heuristic' } }
const apply = (token: number, patch: Record<string, unknown>) => {
  if (isStale(sim, 'd', token)) return false
  stored = { ...stored, ...patch }
  return true
}
// The manual run finishes first and wins.
checkTrue('the newer run writes', apply(manual, analysisWrite({ ok: true, extraction: { mode: 'ai' }, model: 'qwen3.8-9b' })))
// The older automatic run finishes late; its failure must be dropped.
checkTrue('the stale failure is dropped', !apply(auto, analysisWrite({ ok: false, aiError: 'the AI key was rejected' })))
check('the stored record keeps the success', stored.model, 'qwen3.8-9b')
check('no error survives beside a model that worked', stored.aiError, undefined)

// 4. A write that is current does land, and still cannot carry both a model and an error.
const solo: RunLedger = {}
const token = claimRun(solo, 'solo')
const failed = analysisWrite({ ok: false, aiError: 'the AI server could not be reached' })
checkTrue('a current failure is written', !isStale(solo, 'solo', token))
check('a failure has a reason', failed.aiError, 'the AI server could not be reached')
check('a failure names no model', failed.model, undefined)
check('a success names no error', analysisWrite({ ok: true, model: 'deepseek-chat' }).aiError, undefined)
checkTrue('a failure with no reason still gets one', Boolean(analysisWrite({ ok: false }).aiError))
check('a transient failure stays queued for retry', analysisWrite({ ok: false, pending: true }).pendingAi, true)
check('a success is not left queued', analysisWrite({ ok: true, model: 'm' }).pendingAi, undefined)

// 5. A document mid-analysis is not started again.
check('a reading document cannot start', canStartRun('reading'), true)
checkTrue('an analysing document is left alone', !canStartRun('analyzing'))
checkTrue('a finished document can be re-run by hand', canStartRun('done'))
checkTrue('a failed document can be retried', canStartRun('error'))

console.log(failures === 0 ? '\nPASS: a stale run can no longer overwrite a newer result' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
