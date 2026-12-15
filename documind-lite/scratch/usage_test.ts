import {
  CHUNK_CHARS,
  chunksFor,
  costEstimates,
  docUsage,
  estimateTokens,
  fmtTokens,
  projectMonth,
  projectUsage,
} from '../src/lib/usage.ts'
import type { WorkspaceDoc } from '../src/types.ts'

/** The numbers behind "how much will hosting cost" have to be right, so they are tested. */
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

const doc = (chars: number, out = 0): WorkspaceDoc => {
  const text = 'x'.repeat(chars)
  return {
    id: `d${chars}-${out}`,
    file: { name: `d${chars}.txt`, size: chars } as never,
    text,
    status: 'done',
    createdAt: 0,
    extraction: {
      fileName: `d${chars}.txt`,
      chars,
      ocr: false,
      ocrConfidence: undefined,
      summary: 'y'.repeat(out),
      keyValues: [],
      people: [],
      organizations: [],
      places: [],
      dates: [],
      amounts: [],
      facts: [],
      actionItems: [],
      relationships: [],
      warnings: [],
      mode: 'heuristic',
    },
  } as never
}

// 1. Token and chunk maths.
check('tokens are a quarter of characters', estimateTokens(4000), 1000)
check('zero characters are zero tokens', estimateTokens(0), 0)
check('negative input cannot go below zero', estimateTokens(-50), 0)
check('a document inside one chunk is one chunk', chunksFor(2500), 1)
check('exactly one chunk width is one chunk', chunksFor(CHUNK_CHARS), 1)
check('one character over is two chunks', chunksFor(CHUNK_CHARS + 1), 2)
check('a 250k-char filing is 42 chunks', chunksFor(250_000), 42)
check('an empty document is no chunks at all', chunksFor(0), 0)

// 2. Per-document usage: the prompt overhead is charged per call, not once.
const one = docUsage(doc(2000, 400))
check('a short document is one chunk', one.chunks, 1)
check('input counts the chunk plus the prompt', one.inputTokens, 500 + 500)
checkTrue('output is measured from the extraction, not the cap', one.outputTokens > 0 && one.outputTokens < one.outputCapTokens)
check('the cap is the ceiling, not the measurement', one.outputCapTokens, 6000)
const big = docUsage(doc(250_000, 1000))
check('a long document pays the prompt per chunk', big.inputTokens, 42 * (1500 + 500))
checkTrue('a long document has a larger cap than its measured output', big.outputCapTokens > big.outputTokens)

// 3. The workload roll-up.
const mixed = [doc(2000, 400), doc(3000, 500), doc(250_000, 1000)]
const usage = projectUsage(mixed)
check('documents are counted', usage.docs, 3)
check('parsed documents are counted', usage.parsed, 3)
check('chunks add up', usage.chunks, 1 + 1 + 42)
check('the typical and heavy split follows chunk count', [usage.typical, usage.heavy], [2, 1])
check('the heaviest document is the long one', usage.heaviest?.name, 'd250000.txt')
check('input tokens add up', usage.inputTokens, mixed.reduce((n, d) => n + docUsage(d).inputTokens, 0))
const empty = projectUsage([])
check('an empty vault has no workload', [empty.docs, empty.chunks, empty.inputTokens, empty.heaviest], [0, 0, 0, null])
check('an empty vault divides safely', projectUsage([doc(0)]).parsed, 0)

// 4. Money: the published rates applied to the measured volume.
const costs = costEstimates(usage)
const flash = costs.find((c) => /Flash/.test(c.name))!
const pro = costs.find((c) => /Pro/.test(c.name))!
checkTrue('a cost is produced for every option', costs.every((c) => Number.isFinite(c.cost) && c.cost >= 0))
checkTrue('Pro costs more than Flash on the same volume', pro.cost > flash.cost)
checkTrue('the per-document figure divides evenly', Math.abs(flash.perDoc * usage.parsed - flash.cost) < 0.0001)
const serverless = costs.find((c) => /Serverless/.test(c.name))!
const alwaysOn = costs.find((c) => /always on/.test(c.name))!
checkTrue('GPU options are priced by the hour, not the token', serverless.cost > 0 && alwaysOn.cost > 0)
checkTrue('always-on charges a whole month regardless of work', alwaysOn.cost > serverless.cost * 10)
check('a reserved card is the fixed monthly rate', alwaysOn.cost, 730 * 0.34)
check('serverless pays for the hours used only', Math.round(serverless.cost * 1000), Math.round(usage.parsed * 0.008 * 0.44 * 1000))
const emptyCosts = costEstimates(projectUsage([]))
check('an empty vault costs nothing on token-priced options', emptyCosts.filter((c) => /DeepSeek/.test(c.name)).every((c) => c.cost === 0), true)
checkTrue('a reserved card still charges for an empty month — that is the trap', emptyCosts.find((c) => /always on/.test(c.name))!.cost > 200)

// 5. Extrapolation from measured work to a month.
const month = projectMonth(usage, 200)
checkTrue('a month scales from what was actually parsed', month.inputTokens > usage.inputTokens)
check('the scale factor is the document ratio', month.inputTokens, Math.round(usage.inputTokens * (200 / usage.parsed)))
check('a month of nothing is nothing', projectMonth(projectUsage([]), 200).inputTokens, 0)

// 6. Formatting for a stat card.
check('millions read as M', fmtTokens(1_234_567), '1.23M')
check('thousands read as k', fmtTokens(840_000), '840k')
check('small numbers stay plain', fmtTokens(412), '412')

console.log(failures === 0 ? '\nPASS: measured token use and what it costs' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
