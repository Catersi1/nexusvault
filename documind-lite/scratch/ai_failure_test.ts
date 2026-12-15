import { aiFailureLine, describeAiFailure } from '../src/lib/aiFailure.ts'

/**
 * When an AI parse fails, the document keeps its local-scan result. The user has to be told that in
 * words they can act on — "local scan only" is not the same as "done". These checks pin the wording
 * and, importantly, whether trying again is worth their time.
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

// 1. A rejected key is the user's to fix, and retrying without a change will not help.
const rejected = describeAiFailure('DeepSeek responded with 401 - check the DeepSeek API key in Settings.')
check('a rejected key is named as such', rejected.short, 'the AI key was rejected')
check('a rejected key is not marked retryable', rejected.transient, false)
checkTrue('the advice points at the key', /key/i.test(rejected.advice))

// 2. An unreachable server is retryable, and says the file is safe.
const unreachable = describeAiFailure('TypeError: Failed to fetch')
check('an unreachable server is named', unreachable.short, 'the AI server could not be reached')
check('an unreachable server is worth retrying', unreachable.transient, true)
checkTrue('the advice does not imply the document was lost', /still read locally|Start the server/i.test(unreachable.advice))

// 3. The everyday cases each get their own wording.
check('a timeout is described as slow', describeAiFailure('AbortError: signal timed out').short, 'the model took too long')
check('a rate limit is described as rate limiting', describeAiFailure('responded with 429').short, 'the AI service is rate-limiting')
check('out of credit is described plainly', describeAiFailure('402 insufficient balance').short, 'the AI service is out of credit')
check('a missing model is described plainly', describeAiFailure('404 model not found').short, 'no model at that address')
checkTrue('a server error mentions the document, not the network', /document/.test(describeAiFailure('responded with 500').short))

// 4. An unrecognised error keeps the server's own words rather than inventing a story.
const odd = describeAiFailure('Wobbly widget: the flux capacitor declined')
check('an unknown error is passed through', odd.short, 'Wobbly widget: the flux capacitor declined')
checkTrue('an unknown error is still given advice', odd.advice.length > 10)
checkTrue('an unknown error is truncated if enormous', describeAiFailure('x'.repeat(400)).short.length <= 120)

// 5. Nothing at all is still an answer, never "undefined".
const empty = describeAiFailure('')
check('no reason still produces a sentence', empty.short, 'the AI step failed')
checkTrue('no reason still produces advice', empty.advice.length > 5)

// 6. Every case produces a complete, non-empty pair — no half-sentences reach the card.
const cases = ['401', '429', '402', '404', 'timeout', 'fetch failed', 'out of memory', 'invalid json', 'nonsense', '']
checkTrue('every failure has a short phrase and advice', cases.every((raw) => {
  const { short, advice } = describeAiFailure(raw)
  return short.trim().length > 3 && advice.trim().length > 5
}))
checkTrue('no failure phrase ends without punctuation-worthy text', cases.every((raw) => !describeAiFailure(raw).short.endsWith('.')))

// 7. The line shown on the card and in the warnings list says what happened and what to do.
const line = aiFailureLine('DeepSeek responded with 401')
checkTrue('the line names the document as unfinished', /did not finish this document/.test(line))
checkTrue('the line carries the reason and the advice', /rejected/.test(line) && /Settings|local model/.test(line))
checkTrue('the line is short enough for a card', line.length < 220)

console.log(failures === 0 ? '\nPASS: a failed AI step is stated in words the user can act on' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
