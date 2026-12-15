import { docStatusLabel } from '../src/lib/docStatus.ts'
import { docFromFile, storedFromDoc } from '../src/lib/vault.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

const shape = (over: Record<string, unknown> = {}) => ({
  status: 'done' as const,
  extraction: { mode: 'heuristic' as const, ocr: false },
  ...over,
})

// 1. The ordinary states.
check('a document still being read', docStatusLabel(shape({ status: 'reading', extraction: undefined })), 'reading text…')
check('a document the model is working on', docStatusLabel(shape({ status: 'analyzing', aiProgress: 42 })), 'running local AI… 42%')
check(
  'a running parse names the model that was passed in',
  docStatusLabel(shape({ status: 'analyzing', aiProgress: 42 }), 'Grok · grok-4.7'),
  'running Grok · grok-4.7… 42%',
)
check(
  'a finished parse names the model that produced it',
  docStatusLabel(shape({ extraction: { mode: 'ai', model: 'grok-4.7' } })),
  'done with grok-4.7',
)
check('a document that could not be read', docStatusLabel(shape({ status: 'error' })), 'could not read file')
check('a document waiting for the model', docStatusLabel(shape({ pendingAi: true })), 'AI queued…')
check('a document parsed with AI', docStatusLabel(shape({ extraction: { mode: 'ai' } })), 'done with local AI')
check('a document parsed locally only', docStatusLabel(shape()), 'done · local scan only')

// 2. A failed run must never read as success — this is the reported bug.
check(
  'a failed re-run with a good AI extraction kept says so',
  docStatusLabel(shape({ extraction: { mode: 'ai' }, aiError: 'Failed to fetch' })),
  'AI kept · last run failed',
)
check(
  'a failed run with no AI extraction says so',
  docStatusLabel(shape({ aiError: 'Failed to fetch' })),
  'local scan only · AI failed',
)
check('a queued document is not shown as failed', docStatusLabel(shape({ pendingAi: true, aiError: 'x' })), 'AI queued…')
check('reading beats a stale failure note', docStatusLabel(shape({ status: 'reading', aiError: 'x' })), 'reading text…')

// 3. OCR is still labelled.
check('OCR is appended to the status', docStatusLabel(shape({ extraction: { mode: 'ai', ocr: true } })), 'done with local AI · OCR')

// 4. The failure reason survives a reload, so the status stays honest.
const doc = {
  id: 'd1',
  file: new File(['x'], 'a.txt', { type: 'text/plain' }),
  createdAt: 1,
  status: 'done' as const,
  text: 'x',
  aiError: 'Local AI did not respond (Failed to fetch)',
}
const roundTrip = docFromFile(storedFromDoc(doc as never))
check('the failure reason is stored', (roundTrip as { aiError?: string }).aiError, 'Local AI did not respond (Failed to fetch)')
check('and reads back as a failed status', docStatusLabel(roundTrip as never), 'local scan only · AI failed')

const clean = { ...doc, aiError: undefined, extraction: { mode: 'ai' as const } }
check('a good run clears the failure', docStatusLabel(docFromFile(storedFromDoc(clean as never)) as never), 'done with local AI')

console.log(failures === 0 ? '\nPASS: document status labels' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
