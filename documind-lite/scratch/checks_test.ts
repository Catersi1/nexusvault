import { heuristicExtract } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/heuristics'
import { consistencyChecks } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/checks'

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

const CLEAN = `Invoice INV-2026-0417
Subtotal: $701.96
Tax: $56.16
Total Due: $758.12
Items:
1. Office chairs ............... 4 x $129.99 .... $519.96
2. Desk lamps .................. 6 x $24.50 ..... $147.00
3. Shipping .................... 1 x $35.00 ...... $35.00`

const BROKEN_TOTALS = `Invoice INV-2026-9999
Subtotal: $700.00
Tax: $50.00
Total Due: $800.00
Items:
1. Widget ...................... 2 x $13.00 .... $26.00
2. Gadget ...................... 3 x $16.00 .... $48.00`

const BROKEN_LINE = `Invoice INV-2026-8888
Subtotal: $25.00
Total Due: $25.00
Items:
1. Doohickey ................... 3 x $10.00 .... $25.00`

console.log('clean invoice')
const clean = consistencyChecks(heuristicExtract('clean.txt', CLEAN))
console.log('  ->', clean)
eq('no arithmetic warnings', clean, [])

console.log('broken totals')
const broken = consistencyChecks(heuristicExtract('broken.txt', BROKEN_TOTALS))
console.log('  ->', broken)
eq('two warnings', broken.length, 2)
eq('line-sum mismatch flagged', /line items add up to \$74\.00.*Subtotal says \$700\.00/.test(broken[0]), true)
eq('subtotal+tax mismatch flagged', /Subtotal \$700\.00 \+ Tax \$50\.00 = \$750\.00, but Total says \$800\.00/.test(broken[1]), true)

console.log('broken line-item math')
const line = consistencyChecks(heuristicExtract('line.txt', BROKEN_LINE))
console.log('  ->', line)
eq('line math flagged', line.some((w) => /Doohickey.*3 × \$10\.00 = \$25\.00/.test(w)), true)

console.log(failures === 0 ? '\nPASS: consistency checks' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
