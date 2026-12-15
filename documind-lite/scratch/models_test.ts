import { docsAwaitingAi, isNonChatModel, pickDefaultModel } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/models'

let failures = 0
const eq = (label: string, actual: unknown, expected: unknown) => {
  const a = JSON.stringify(actual)
  const b = JSON.stringify(expected)
  if (a === b) console.log(`  ok   ${label}`)
  else {
    failures += 1
    console.log(`  FAIL ${label}\n       got      ${a}\n       expected ${b}`)
  }
}

const GIB = 1024 ** 3

console.log('non-chat detection')
eq('embeddings are not chat models', isNonChatModel('nomic-embed-text-v1.5'), true)
eq('vision models are not chat models', isNonChatModel('qwen2.5-vl-7b-instruct'), true)
eq('audio models are not chat models', isNonChatModel('whisper-large-v3'), true)
eq('a normal chat model is a chat model', isNonChatModel('qwen3.8-9b-distill-uncensored-heretic-i1'), false)

console.log('\ndefault model pick')
eq(
  'skips embeddings',
  pickDefaultModel([
    { name: 'nomic-embed-text', size: 0.3 * GIB },
    { name: 'qwen3-8b-instruct', size: 5 * GIB },
  ]),
  'qwen3-8b-instruct',
)
eq(
  'prefers a comfortable 6–9B over a giant',
  pickDefaultModel([
    { name: 'tiny-0.5b', size: 0.4 * GIB },
    { name: 'qwen3-8b-instruct', size: 5 * GIB },
    { name: 'huge-70b', size: 40 * GIB },
  ]),
  'qwen3-8b-instruct',
)
eq(
  'falls back to the largest that fits the budget',
  pickDefaultModel(
    [
      { name: 'small-3b', size: 2 * GIB },
      { name: 'mid-13b', size: 7 * GIB },
      { name: 'over-budget-34b', size: 20 * GIB },
    ],
    8 * GIB,
  ),
  'mid-13b',
)
eq(
  'when nothing fits, still returns a chat model',
  pickDefaultModel([{ name: 'only-70b', size: 40 * GIB }], 8 * GIB),
  'only-70b',
)
eq(
  'models without a reported size are still eligible',
  pickDefaultModel([{ name: 'unknown-size-9b', size: 0 }]),
  'unknown-size-9b',
)
eq('only non-chat models yields no default', pickDefaultModel([{ name: 'nomic-embed-text', size: GIB }]), '')
eq('an empty list yields no default', pickDefaultModel([]), '')
eq(
  'a vision model is never auto-selected over a chat model',
  pickDefaultModel([
    { name: 'llava-vision-7b', size: 4 * GIB },
    { name: 'mistral-7b-instruct', size: 4 * GIB },
  ]),
  'mistral-7b-instruct',
)

console.log('\nbacklog selection')
const docs = [
  { id: 'a', status: 'done', text: 'text', extraction: { mode: 'local' } },
  { id: 'b', status: 'done', text: 'text', extraction: { mode: 'ai' } },
  { id: 'c', status: 'done', text: 'text', extraction: { mode: 'local' }, pendingAi: true },
  { id: 'd', status: 'done', text: '', extraction: { mode: 'local' } },
  { id: 'e', status: 'error', text: 'text', extraction: { mode: 'local' } },
  { id: 'f', status: 'done', text: 'text' },
  { id: 'g', status: 'reading', text: 'text', extraction: { mode: 'local' } },
  { id: 'h', status: 'analyzing', text: 'text', extraction: { mode: 'local' } },
]
eq(
  'only read-but-unparsed documents are queued',
  docsAwaitingAi(docs).map((d) => d.id),
  ['a'],
)

console.log(failures === 0 ? '\nPASS: auto-parse model pick + backlog' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
