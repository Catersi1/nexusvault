import { heuristicExtract } from '../src/lib/heuristics.ts'
import { mergeExtract } from '../src/lib/ollama.ts'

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

const invoice = `INVOICE INV-2026-7777
Vendor: Northwind Traders
Billed to: Dana Reed, 123 Industrial Blvd, Oklahoma City, OK 73102
Ship to: Tulsa, Oklahoma
Contact: Marcus Webb, Purchasing Manager
Subtotal $700.00
Tax $50.00
Total Due $800.00`

const base = heuristicExtract('invoice.txt', invoice, false)

// 1. A local scan alone now fills the facts view.
checkTrue('a local scan derives facts', base.facts.length > 0)
checkTrue('labelled values become facts', base.facts.some((fact) => /^Total Due: \$800\.00$/.test(fact)))
checkTrue('the invoice number becomes a fact', base.facts.some((fact) => /^Invoice: INV-2026-7777$/.test(fact)))
checkTrue('the vendor becomes a fact', base.facts.some((fact) => /^Vendor: Northwind Traders$/.test(fact)))
checkTrue('facts read as key: value or subject predicate object', base.facts.every((fact) => fact.includes(': ') || fact.split(' ').length >= 3))
checkTrue('every fact is a short non-empty string', base.facts.every((fact) => typeof fact === 'string' && fact.trim().length > 3 && fact.length <= 300))
check('facts are unique', base.facts.length, new Set(base.facts).size)
checkTrue('facts are capped', base.facts.length <= 40)

// 2. Facts never invent what the document does not say.
const bare = heuristicExtract('empty.txt', 'Hello there.', false)
check('a document with nothing to state yields no facts', bare.facts, [])

// 3. The model's facts are unioned in, not replaced, and duplicates are dropped.
const fromModel = {
  ...base,
  mode: 'ai' as const,
  facts: [
    { toString: () => '' } && 'Total Due: $800.00',
    'Marcus Webb is the Purchasing Manager for Northwind Traders',
    'Invoice INV-2026-7777 is billed to Dana Reed',
  ].filter((fact): fact is string => typeof fact === 'string'),
}
const merged = mergeExtract(base, fromModel)
checkTrue('the model summary becomes the source', merged.mode === 'ai')
checkTrue('the model facts are kept', merged.facts.includes('Invoice INV-2026-7777 is billed to Dana Reed'))
checkTrue('a fact the local scan already had is not duplicated', merged.facts.filter((fact) => fact === 'Total Due: $800.00').length === 1)
checkTrue('facts are still unique after merging', merged.facts.length === new Set(merged.facts).size)
checkTrue('the local facts survive the merge', merged.facts.some((fact) => /^Vendor: Northwind Traders$/.test(fact)))

// 4. A model that returns nothing usable does not empty the facts view.
const silentModel = { ...base, mode: 'ai' as const, facts: [] }
checkTrue('an empty model reply leaves the local facts', mergeExtract(base, silentModel).facts.length >= base.facts.length)

console.log(failures === 0 ? '\nPASS: facts extraction (local scan + merge)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
