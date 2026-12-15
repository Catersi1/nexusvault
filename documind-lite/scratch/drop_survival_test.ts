import { docFromFile, storedFromDoc } from '../src/lib/vault.ts'

/**
 * Losing a dropped file to a reload was a real data-loss bug: the record was only written after the
 * slow read finished, and the stored status was coerced to "done". These checks pin both halves.
 */
let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}
function checkTrue(name: string, value: unknown) {
  const ok = Boolean(value)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
  if (!ok) failures += 1
}

const file = new File(['hello world'], 'invoice.txt', { type: 'text/plain' })

// 1. The status a document is dropped with is the status that reaches the vault, untouched.
for (const status of ['reading', 'analyzing', 'done', 'error'] as const) {
  const record = storedFromDoc({ id: 'd1', file, status, createdAt: 1 } as never)
  check(`a document dropped as "${status}" is stored as "${status}"`, record.status, status)
}

// 2. A record interrupted mid-read is recognisable, with the file still attached.
const interruptedReading = docFromFile(storedFromDoc({ id: 'd2', file, status: 'reading', createdAt: 1 } as never))
check('an interrupted read is shown as an error', interruptedReading.status, 'error')
checkTrue('the error says what happened and what to do', /closed before the file finished being read/.test(interruptedReading.error ?? '') && /Drop the file again/.test(interruptedReading.error ?? ''))
check('the file itself survived, so it can be read again', interruptedReading.file.name, 'invoice.txt')
check('the interruption message replaces any old error', docFromFile(storedFromDoc({ id: 'd3', file, status: 'analyzing', createdAt: 1, error: 'old' } as never)).error, 'This tab closed before the file finished being read. Drop the file again to read it.')

// 3. Ordinary records pass through unchanged — no false alarms.
const done = docFromFile(storedFromDoc({ id: 'd4', file, text: 'body text', status: 'done', createdAt: 1 } as never))
check('a finished document stays finished', done.status, 'done')
check('a finished document keeps its text', done.text, 'body text')
check('a finished document has no invented error', done.error, undefined)
const failed = docFromFile(storedFromDoc({ id: 'd5', file, status: 'error', createdAt: 1, error: 'Unsupported file' } as never))
check('a real read failure keeps its own message', failed.error, 'Unsupported file')

// 4. The round trip a reload performs: drop → store → reload.
const dropped = storedFromDoc({ id: 'd6', file, status: 'reading', createdAt: 1 } as never)
check('the round trip ends in an actionable state, not silence', docFromFile(dropped).status, 'error')
checkTrue('the round trip never claims the file has no name', Boolean(docFromFile(dropped).file.name))

console.log(failures === 0 ? '\nPASS: a dropped file survives an interrupted read' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
