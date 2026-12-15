import {
  difficultyLabel,
  difficultyOf,
  estimateChunks,
  estimateParseCost,
  orderByText,
  orderForParsing,
  orderNote,
} from '../src/lib/parseOrder.ts'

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

const small = { file: { name: 'receipt.txt' }, text: 'Total Due $12.00\nVendor: Corner Store' }
const medium = { file: { name: 'letter.txt' }, text: 'word '.repeat(3000) }
const huge = { file: { name: 'report.pdf' }, pageCount: 60, text: 'word '.repeat(40000) }
const scan = { file: { name: 'scan.pdf', size: 8_000_000 }, pageCount: 40, text: '' }

// 1. Cost ranks the documents the way a person would.
checkTrue('a receipt is cheaper than a letter', estimateParseCost(small) < estimateParseCost(medium))
checkTrue('a letter is cheaper than a report', estimateParseCost(medium) < estimateParseCost(huge))
checkTrue('a report is heavier than a scanned page', estimateParseCost({ text: 'word '.repeat(3000) }) < estimateParseCost(scan))
// A 200k-character report is genuinely more model work than 40 pages of OCR, so it ranks last.
check('the heaviest item runs last', orderForParsing([scan, huge, medium, small]).map((d) => d.file.name), [
  'receipt.txt',
  'letter.txt',
  'scan.pdf',
  'report.pdf',
])
checkTrue('a scan outranks plain text of the same size', estimateParseCost(scan) > estimateParseCost(medium))

// 2. Difficulty labels follow the cost.
check('a receipt is quick', difficultyOf(small), 'easy')
check('a long report is heavy', difficultyOf(huge), 'hard')
check('a scan is heavy', difficultyOf(scan), 'hard')
check('labels read plainly', [difficultyLabel('easy'), difficultyLabel('hard')], ['quick', 'heavy'])

// 3. The queue order is cheapest-first, and stable for equal work.
check('the queue runs cheapest first', orderForParsing([scan, huge, medium, small]).map((d) => d.file.name), [
  'receipt.txt',
  'letter.txt',
  'scan.pdf',
  'report.pdf',
])
const tieA = { file: { name: 'a.txt' }, text: 'same' }
const tieB = { file: { name: 'b.txt' }, text: 'same' }
check('equal work keeps its order', orderForParsing([tieA, tieB]).map((d) => d.file.name), ['a.txt', 'b.txt'])

// 4. Chunk estimate drives cost for long text.
check('a short text is one chunk', estimateChunks('short'), 1)
checkTrue('a long text is several chunks', estimateChunks('word '.repeat(9000)) > 5)

// 5. The note tells the user what the order is.
checkTrue('the note describes the order', /easiest first/.test(orderNote([scan, small])))
checkTrue('the note spans quick to heavy', /quick → heavy/.test(orderNote([scan, small])))
check('a single item needs no note', orderNote([small]), 'easiest first')

// 6. Importing research responses uses the same rule.
const items = [
  { title: 'Full article', snippet: 'word '.repeat(4000) },
  { title: 'API entry', snippet: 'Stock and forex data' },
]
check('the shortest research item is imported first', orderByText(items, (i) => i.snippet).map((i) => i.title), [
  'API entry',
  'Full article',
])

console.log(failures === 0 ? '\nPASS: parse order (easiest first)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
