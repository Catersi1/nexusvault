import { heuristicExtract } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/heuristics'
import { analyzeWithOllama, mergeExtract } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/ollama'

const SAMPLE = `ACME SUPPLY CO.
123 Industrial Blvd, Oklahoma City, OK 73102
Invoice INV-2026-0417
Bill To:
Miza Dont Trip
1400 N NE 36th St, Shawnee, OK 74864
miza@example.com
Invoice Date: December 9, 2026
Due Date: January 8, 2027
PO Number: PO-88213
Items:
1. Office chairs ............... 4 x $129.99 .... $519.96
2. Desk lamps .................. 6 x $24.50 ..... $147.00
3. Shipping .................... 1 x $35.00 ...... $35.00
Subtotal: $701.96
Tax: $56.16
Total Due: $758.12
Notes:
- Please reference the PO number with payment.
- Send payment to ACH ending 4412.
Action items:
- Confirm delivery schedule with the warehouse.
- Review the quote before January 8.`

const base = heuristicExtract('sample.pdf', SAMPLE)
const started = Date.now()
const ai = await analyzeWithOllama('http://127.0.0.1:1234', 'qwen3.8-9b-distill-uncensored-heretic-i1', 'sample.pdf', SAMPLE, undefined, 'openai')
const merged = mergeExtract(base, ai)
console.log(`elapsed: ${((Date.now() - started) / 1000).toFixed(1)}s  ai.mode=${ai.mode}`)
const show = (label: string, e: typeof base) =>
  console.log(`${label}\n  people: ${JSON.stringify(e.people)}\n  orgs:   ${JSON.stringify(e.organizations)}\n  places: ${JSON.stringify(e.places)}`)
show('HEURISTIC', base)
show('AI', ai)
show('MERGED', merged)
console.log('warnings:', ai.warnings)
