import { heuristicExtract } from '../src/lib/heuristics.ts'
import { extractionGroups, nonEmptyGroups } from '../src/lib/extractionGroups.ts'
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

const valuesFor = (text: string, key: string) =>
  heuristicExtract('contact.txt', text, false)
    .keyValues.filter((kv) => kv.key === key)
    .map((kv) => kv.value)

// 1. Contact details are found without a label, the way an invoice states them.
const invoice = `INVOICE INV-2026-7777
Vendor: Northwind Traders
Please send remittance to billing@northwind.example or call (405) 555-0142.
Our site is https://northwind.example/terms for the full terms of service.
Total Due $800.00`

check('an email is pulled out', valuesFor(invoice, 'Email'), ['billing@northwind.example'])
check('a phone number is pulled out', valuesFor(invoice, 'Phone'), ['(405) 555-0142'])
check('a website is pulled out', valuesFor(invoice, 'Website'), ['https://northwind.example/terms'])

// 2. A value the document already labels is not repeated as a derived row.
const labelled = `Contact: billing@northwind.example
Email: billing@northwind.example
Phone: (405) 555-0142
Total Due $800.00`
const labelledEmails = valuesFor(labelled, 'Email')
check('a labelled email is not added twice', labelledEmails.filter((v) => v === 'billing@northwind.example').length, 1)
checkTrue('the phone is not duplicated either', valuesFor(labelled, 'Phone').length <= 1)

// 3. Nothing invented when there is nothing to find.
const plain = 'Invoice INV-1. Vendor: Northwind Traders. Total Due $800.00'
check('no email rows on a document without emails', valuesFor(plain, 'Email'), [])
check('no website rows on a document without links', valuesFor(plain, 'Website'), [])
check('no phone rows on a document without phones', valuesFor(plain, 'Phone'), [])

// 4. The rest of the extraction still works alongside the new rows.
const result = heuristicExtract('invoice.txt', invoice, false)
checkTrue('the summary is still written', result.summary.length > 0)
checkTrue('amounts are still found', result.amounts.some((amount) => amount.includes('800')))
checkTrue('the invoice number survives in the key values', result.keyValues.some((kv) => kv.value.includes('INV-2026-7777')))
checkTrue('mode is still heuristic', result.mode === 'heuristic')
checkTrue('a run never returns undefined values', result.keyValues.every((kv) => typeof kv.value === 'string' && kv.value.length > 0))

// 5. Ordering is stable, and derived rows come after the labelled ones.
const keys = result.keyValues.map((kv) => kv.key)
checkTrue('labelled pairs come first', keys.indexOf('Vendor') < keys.indexOf('Email'))

// 6. The reader groups the extraction for display, and only shows groups with content.
const grouped = extractionGroups({ file: { name: 'invoice.txt' }, extraction: heuristicExtract('invoice.txt', invoice, false) } as never)
const labels = grouped.map(([label]) => label)
check('groups cover what a reader wants to scan', labels, [
  'People',
  'Organizations',
  'Places',
  'Dates',
  'Amounts',
  'Key values',
  'Action items',
])
const keyValueRows = grouped.find(([label]) => label === 'Key values')?.[1] ?? []
checkTrue('key values are shown as "key: value" lines', keyValueRows.some((row) => /^Invoice: /.test(row)))
checkTrue('the contact rows reach the reader too', keyValueRows.some((row) => row.startsWith('Email: ')))
const emptyDoc = { file: { name: 'empty.txt' } } as never
check('nothing extracted means no groups to show', nonEmptyGroups(emptyDoc), [])
checkTrue('a document with only a summary shows no groups', nonEmptyGroups({ file: { name: 'x.txt' }, extraction: { ...heuristicExtract('x.txt', 'Just a sentence about a vendor.', false), people: [], organizations: [], places: [], dates: [], amounts: [], keyValues: [], actionItems: [] } } as never).length === 0)

// 7. A person with a job title is a person, not a place; real places still come through.
const titled = heuristicExtract(
  'contact.txt',
  `Contact: Marcus Webb, Purchasing Manager
Visit our office in Tulsa, Oklahoma or write to Oklahoma City, OK 73102.
Send remittance to billing@northwind.example.`,
  false,
)
checkTrue(
  'a person with a title is not listed as a place',
  !titled.places.some((place) => /marcus webb/i.test(place)),
)
checkTrue('a real city and state is still a place', titled.places.some((place) => /tulsa/i.test(place)))
checkTrue('a city with a state code and zip is still a place', titled.places.some((place) => /oklahoma city/i.test(place)))

// 8. The model restating a fact under its own label does not duplicate it.
const base = heuristicExtract('invoice.txt', invoice, false)
const fromModel: typeof base = {
  ...base,
  keyValues: [
    { key: 'billing_email', value: 'billing@northwind.example' },
    { key: 'invoice_number', value: 'INV-2026-7777' },
    { key: 'terms_url', value: 'https://northwind.example/terms' },
    { key: 'payment_terms', value: 'Net 30' },
  ],
  mode: 'ai',
}
const merged = mergeExtract(base, fromModel)
const emails = merged.keyValues.filter((kv) => kv.value === 'billing@northwind.example')
check('an email restated under another label is not duplicated', emails.length, 1)
checkTrue('the local label is the one kept', emails[0].key === 'Email')
check('a phone restated under another label is not duplicated', merged.keyValues.filter((kv) => (kv.value ?? '').replace(/\D/g, '') === '4055550142').length, 1)
checkTrue('a genuinely new pair from the model is kept', merged.keyValues.some((kv) => kv.key === 'payment_terms'))
checkTrue('the merge still reports the model as the source of the summary', merged.mode === 'ai')

console.log(failures === 0 ? '\nPASS: contact extraction + reader groups' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
