import http from 'node:http'
import { ASK_SYSTEM, askWiki, buildAskPrompt, citedRefs, docSentences, localAnswer, queryTerms, selectEvidence } from '../src/lib/askWiki.ts'
import type { WikiProfile, WorkspaceDoc } from '../src/types.ts'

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

const doc = (id: string, name: string, text: string): WorkspaceDoc =>
  ({ id, file: { name }, text } as unknown as WorkspaceDoc)
const page = (name: string, bio: string, keySignals: string[] = []): WikiProfile =>
  ({ id: name.toLowerCase(), name, category: 'People', bio, keySignals, relationships: [], supportingDocIds: [], lastUpdated: '', valuation: 0 } as unknown as WikiProfile)

const invoice = doc(
  'd1',
  'writeup.txt',
  'INVOICE INV-2026-7777. Vendor: Northwind Traders. Billed to: Dana Reed, 123 Industrial Blvd, Oklahoma City, OK 73102. Ship to: Tulsa, Oklahoma. Contact: Marcus Webb, Purchasing Manager. Subtotal $700.00. Tax $50.00. Total Due $800.00',
)
const memo = doc(
  'd2',
  'memo.txt',
  'MEMO. From: Elena Vasquez, Compliance Officer. Regarding the warehouse shortage at the Tulsa, Oklahoma depot. The shortage was reported by Dana Reed and logged against invoice INV-2026-7777.',
)
const unrelated = doc('d3', 'recipe.txt', 'Crack two eggs into a bowl, whisk with butter, and serve on toasted bread with black pepper.')
const docs = [invoice, memo, unrelated]
const profiles = [
  page('Dana Reed', 'Dana Reed is the billed entity on invoice INV-2026-7777 from Northwind Traders.'),
  page('Marcus Webb', 'Marcus Webb serves as the Purchasing Manager for Northwind Traders.'),
]

// 1. Question words: stop words and noise dropped, duplicates collapsed.
check('query terms drop stop words', queryTerms('Who is the Purchasing Manager for the vendor?'), ['purchasing', 'manager', 'vendor'])
check('query terms keep figures and codes', queryTerms('What was the total due on INV-2026-7777?'), ['total', 'due', 'inv-2026-7777'])
check('query terms on noise', queryTerms('a of to 1 ?'), [])

// 2. Sentences are split and bounded, and a labelled fact stays whole.
checkTrue('splits a document into sentences', docSentences('One. Two! Three?').length === 3)
checkTrue('keeps a labelled fact in one piece', docSentences('Contact: Marcus Webb, Purchasing Manager. Next.').includes('Contact: Marcus Webb, Purchasing Manager.'))
checkTrue('never splits on a colon', docSentences('Total: $800.00').every((sentence) => !/^Total:$/.test(sentence)))

// 3. Retrieval ranks the sentence that answers a question.
const who = selectEvidence('who is the purchasing manager', docs, profiles)
checkTrue('finds the purchasing manager sentence', who.length > 0 && /purchasing manager/i.test(who[0].text))
check('names the page the evidence speaks to', who[0].page, 'Marcus Webb')
check('cites from 1', who[0].ref, 1)

const contact = selectEvidence('who is the contact for the shipment?', docs, profiles)
checkTrue('answers a labelled question from one whole sentence', /Marcus Webb, Purchasing Manager/.test(contact[0].text))

const total = selectEvidence('what is the total due', docs, profiles)
checkTrue('finds the money sentence', total.length > 0 && /800/.test(total[0].text))

// 4. Unrelated documents never surface.
const eggs = selectEvidence('how do I whisk eggs', docs, profiles)
checkTrue('unrelated text can still match its own words', eggs.every((item) => !item.text.includes('Purchasing Manager')))

const nothing = selectEvidence('zzzqqq nonexistent', docs, profiles)
check('no match → no evidence', nothing, [])

// 5. Ordering is stable and the limit is honoured.
const ordered = selectEvidence('tulsa oklahoma invoice', docs, profiles, 3)
checkTrue('honours the limit', ordered.length <= 3)
check('refs are sequential', ordered.map((item) => item.ref), ordered.map((_, index) => index + 1))
const again = selectEvidence('tulsa oklahoma invoice', docs, profiles, 3)
check('same question → same evidence', again.map((i) => i.text), ordered.map((i) => i.text))

// 6. Duplicate sentences are not offered twice.
const dup = [doc('d4', 'a.txt', 'Total Due $800.00. Total Due $800.00.'), doc('d5', 'b.txt', 'Total Due $800.00.')]
const deduped = selectEvidence('total due', dup, [])
check('identical sentences collapse', deduped.length, 1)

// 7. The prompt numbers the evidence and the system prompt forbids invention.
const prompt = buildAskPrompt('what is the total due?', total)
checkTrue('prompt states the question', prompt.includes('Question: what is the total due?'))
checkTrue('prompt numbers each piece of evidence', /\[1\] .+ — /.test(prompt))
checkTrue('prompt names the source file', prompt.includes('writeup.txt'))
checkTrue('prompt carries how the document opens', /document opens: INVOICE INV-2026-7777/.test(prompt))
checkTrue('system prompt restricts the model to the evidence', /only the numbered evidence/i.test(ASK_SYSTEM))
checkTrue('system prompt demands citations', /\[2\]/.test(ASK_SYSTEM))

// 8. Citations are read back and out-of-range ones dropped.
check('reads citations', citedRefs('Tax was $50.00 [1] and the total $800.00 [2].', 2), [1, 2])
check('drops citations that point nowhere', citedRefs('yes [1] and [9]', 2), [1])
check('no citations is fine', citedRefs('I could not find that.', 3), [])

// 9. The fallback always says something useful.
checkTrue('local answer names the source', localAnswer(total).includes('writeup.txt'))
check('empty vault answers plainly', localAnswer([]), 'Nothing in this vault matches the question yet.')

// 10. End to end against a stand-in server.
let lastBody: any = null
const server = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    lastBody = JSON.parse(raw)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: 'The total due was $800.00 [1].' } }] }))
  })
})
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = (server.address() as { port: number }).port
const settings = { mode: 'openai', baseUrl: `http://127.0.0.1:${port}`, model: 'test', useAI: true } as any

const answer = await askWiki(settings, 'what is the total due?', docs, profiles)
check('model answer comes back', answer.answer, 'The total due was $800.00 [1].')
check('answer is marked as written by the model', answer.source, 'model')
check('answer carries the citation', answer.cited, [1])
checkTrue('the request carried the evidence', String(lastBody.messages.at(-1).content).includes('INVOICE INV-2026-7777'))
checkTrue('the request carried the grounding rule', /only the numbered evidence/i.test(String(lastBody.messages[0].content)))

// 11. A silent model degrades to the evidence, with the reason.
const silent = http.createServer((req, res) => {
  req.on('data', () => {})
  req.on('end', () => {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ choices: [{ message: { content: '' } }] }))
  })
})
await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve))
const silentPort = (silent.address() as { port: number }).port
const degraded = await askWiki({ ...settings, baseUrl: `http://127.0.0.1:${silentPort}` }, 'what is the total due?', docs, profiles)
check('silent model → local evidence', degraded.source, 'local')
check('reason explains the fallback', degraded.reason, 'the model returned nothing')
checkTrue('evidence still shown', degraded.evidence.length > 0 && degraded.answer.includes('800'))

// 12. AI switched off never calls a server.
const offline = await askWiki({ ...settings, useAI: false }, 'what is the total due?', docs, profiles)
check('AI off → local evidence', offline.source, 'local')
check('AI off reason', offline.reason, 'AI is off')

server.close()
silent.close()
console.log(failures === 0 ? '\nPASS: ask the wiki (retrieval, citations, fallbacks)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
