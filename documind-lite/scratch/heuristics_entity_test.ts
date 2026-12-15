import { heuristicExtract } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/heuristics'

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

const AMBIGUOUS = `Invoice INV-2026-1209
Billed to: Georgia Mason
Ship to: Atlanta, Georgia
Attention: Washington Plain
Vendor: Washington Supply Co.
Site: Phoenix, Arizona
Contact: Phoenix Parker
Second contact: Paris Nelson
Site: Paris, Texas
Notes: Jordan Lee will follow up on the revised schedule by Friday.`

let failures = 0
const check = (label: string, cond: boolean, detail = '') => {
  if (cond) console.log(`  ok   ${label}`)
  else {
    failures += 1
    console.log(`  FAIL ${label}${detail ? ' — ' + detail : ''}`)
  }
}

console.log('sample.pdf heuristics')
const s = heuristicExtract('sample.pdf', SAMPLE)
console.log('  people:', s.people)
console.log('  organizations:', s.organizations)
console.log('  places:', s.places)
check('person captured from "Bill To:" next line', s.people.includes('Miza Dont Trip'))
check('vendor captured as organization', s.organizations.some((o) => /acme supply/i.test(o)))
check('city/state captured', s.places.some((p) => p.startsWith('Oklahoma City, OK')) && s.places.some((p) => p.startsWith('Shawnee, OK')))
check('no "St, Shawnee" street fragment', !s.places.some((p) => /^st,\s/i.test(p)))
check('no "Blvd, Oklahoma" street fragment', !s.places.some((p) => /^blvd,\s/i.test(p)))
check('no street-suffix-first places', !s.places.some((p) => /^(?:st|ave|blvd|rd|dr|ln|hwy)\b/i.test(p)))

console.log('ambiguous fixture heuristics')
const a = heuristicExtract('ambiguous.txt', AMBIGUOUS)
console.log('  people:', a.people)
console.log('  organizations:', a.organizations)
console.log('  places:', a.places)
check('labeled people classified', a.people.length === 4, JSON.stringify(a.people))
check('no org duplicate (with/without period)', new Set(a.organizations.map((o) => o.replace(/\.$/, '').toLowerCase())).size === a.organizations.length, JSON.stringify(a.organizations))
check('1 organization', a.organizations.length === 1, JSON.stringify(a.organizations))
check('3 places', a.places.length === 3, JSON.stringify(a.places))

console.log('cross-line guard')
const cross = heuristicExtract('cross.txt', 'Miza Dont Trip\nShawnee, OK\nWarehouse A')
console.log('  people:', cross.people, 'places:', cross.places)
check('no cross-line locality glue', !cross.places.some((p) => /dont trip shawnee/i.test(p)), JSON.stringify(cross.places))
check('locality still captured', cross.places.includes('Shawnee, OK'), JSON.stringify(cross.places))

console.log(failures === 0 ? '\nPASS: heuristic entity cleanup' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
