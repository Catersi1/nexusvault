import http from 'node:http'
import { looksTagalog, translateText } from '../src/lib/translate.ts'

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

// 1. Telling Tagalog from English, without a model.
const tagalog = `Ang invoice na ito ay para sa Northwind Traders. Ako ay nagpadala ng sulat sa kumpanya tungkol sa bayad na hindi pa nababayaran. Kailangan naming magpadala ng dokumento sa lalong madaling panahon. Maraming salamat po sa inyong tulong.`
const english = `This invoice is for Northwind Traders. I sent a letter to the company about the payment that has not been paid yet. We need to send the document as soon as possible. Thank you very much for your help with this matter.`

check('a Tagalog document is recognised', looksTagalog(tagalog), true)
check('an English document is not', looksTagalog(english), false)
check('short text is never guessed at', looksTagalog('Salamat po'), false)
check('empty text is never guessed at', looksTagalog(''), false)
check('English text with one Tagalog word is not enough', looksTagalog(`${english} salamat`), false)

// 2. Translation goes through the local model, in chunks, and reports progress.
let calls: { system: string; user: string }[] = []
const server = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    const body = JSON.parse(raw)
    calls.push({ system: body.messages?.[0]?.content ?? '', user: body.messages?.[1]?.content ?? '' })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: `EN(${body.messages?.[1]?.content?.length ?? 0})` } }] }))
  })
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`
const settings = { baseUrl, model: 'm', useAI: true, mode: 'openai' as const }

const shortText = 'Maikling teksto lamang.'
const short = await translateText(shortText, settings)
check('a short text returns the model output', short, `EN(${shortText.length})`)

// 3. Long text is split, so no single request carries the whole document.
calls = []
const long = `${'Ang invoice na ito ay mahalaga. '.repeat(200)}`
const progress: number[] = []
const translated = await translateText(long, settings, (done) => progress.push(done))
checkTrue('a long text is split into more than one call', calls.length > 1)
checkTrue('every chunk is translated', translated.split('\n\n').length === calls.length)
checkTrue('no chunk is longer than the limit', calls.every((call) => call.user.length <= 2600))
check('progress ends at the total', progress.at(-1), calls.length)
check('progress starts at zero', progress[0], 0)
checkTrue('the translation prompt says what to keep', /keep|preserve|names|numbers|dates/i.test(calls[0].system))

// 4. Switching AI off is refused with a usable message rather than silence.
let refused = ''
try {
  await translateText('test', { ...settings, useAI: false })
} catch (error) {
  refused = error instanceof Error ? error.message : String(error)
}
checkTrue('no model selected is explained', /enable local ai|model/i.test(refused))

// 5. Empty input never calls the model.
calls = []
check('empty text translates to nothing', await translateText('   ', settings), '')
check('no request was made for empty text', calls.length, 0)

server.close()
console.log(failures === 0 ? '\nPASS: translation (detection, chunking, refusals)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
