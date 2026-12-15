import { buildTimeline, excerptAround } from '../src/components/TimelineView.tsx'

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

const doc = `SERVICE AGREEMENT
Between Northwind Traders (Tulsa, Oklahoma) and the Oklahoma Bar Association.

Signed: December 9, 2026
Invoice Date: 2026-11-15
Payment for $1,200.00 is due on 2027-01-05 at the Shawnee office.`

// 1. The excerpt points at the line the date came from.
const found = excerptAround(doc, 'December 9, 2026')
checkTrue('the value is found', Boolean(found))
check('the match is the value as written', found?.match, 'December 9, 2026')
checkTrue('the text before it is included', Boolean(found?.before && found.before.length > 0))
checkTrue('ellipses mark the clipped start', found?.before.startsWith('…'))
checkTrue('the after-window is clipped when the document continues', (found?.after ?? '').endsWith('…'))
checkTrue('the excerpt stays short', ((found?.before.length ?? 0) + (found?.match.length ?? 0) + (found?.after.length ?? 0)) < 400)

const iso = excerptAround(doc, '2027-01-05')
check('an ISO date is found', iso?.match, '2027-01-05')
checkTrue('the surrounding sentence is shown', /Shawnee office/.test(iso?.after ?? ''))

// 2. Cases that must not lie.
check('a value not in the text gives nothing', excerptAround(doc, '2099-02-02'), null)
check('an empty source gives nothing', excerptAround('', 'December 9, 2026'), null)
check('whitespace-only source gives nothing', excerptAround('   \n  ', 'x'), null)
checkTrue('a document with no newlines still reads as one line', !excerptAround(doc, 'December 9, 2026')?.before.includes('\n'))
const noNeedle = excerptAround(doc, '')
check('no value means the top of the document', noNeedle?.before, '')
checkTrue('no value still shows some source', (noNeedle?.after.length ?? 0) > 20)
checkTrue('the match keeps the source capitalisation', excerptAround('due DECEMBER 9, 2026 now', 'december 9, 2026')?.match === 'DECEMBER 9, 2026')

// 3. Every event carries the line it came from when the text is available.
const events = buildTimeline([
  {
    fileName: 'agreement.txt',
    text: doc,
    extraction: {
      keyValues: [
        { key: 'Signed', value: 'December 9, 2026' },
        { key: 'Invoice Date', value: '2026-11-15' },
        { key: 'Due', value: '2027-01-05' },
      ],
      dates: ['2027-01-05'],
      people: [],
      organizations: [],
      places: [],
      amounts: [],
      actionItems: [],
      relationships: [],
      facts: [],
    } as never,
  },
])
checkTrue(`events were built (${events.length})`, events.length >= 3)
check('every event has a source line to show', events.every((event) => Boolean(event.excerpt)), true)
check('every event marks the value inside that line', events.every((event) => Boolean(event.excerpt?.match)), true)
check('no event is flagged as missing', events.some((event) => event.excerptMissing), false)
check(
  'the invoice date event quotes the invoice line',
  events.find((event) => event.detail === '2026-11-15')?.excerpt?.match,
  '2026-11-15',
)
checkTrue(
  'the signed event quotes the signed line, not the whole document',
  (events.find((event) => event.detail === 'December 9, 2026')?.excerpt?.before.length ?? 0) < 120,
)

// 4. A value that only exists in the extracted fields is admitted, not faked.
const invented = buildTimeline([
  {
    fileName: 'fields.txt',
    text: 'Nothing here mentions a date at all.',
    extraction: { keyValues: [{ key: 'Signed', value: 'December 9, 2026' }], dates: [] } as never,
  },
])
check('the event still exists', invented.length, 1)
check('the excerpt is absent', invented[0].excerpt, undefined)
check('and it says the line could not be found', invented[0].excerptMissing, true)

// 5. With no text kept at all, the UI is told to fall back rather than claim a match.
const noText = buildTimeline([
  { fileName: 'notxt.txt', extraction: { keyValues: [{ key: 'Signed', value: 'December 9, 2026' }], dates: [] } as never },
])
check('no text means no excerpt', noText[0].excerpt, undefined)
check('and it is not flagged as a mismatch', noText[0].excerptMissing, false)

console.log(failures === 0 ? '\nPASS: timeline source preview (excerpt where the date came from)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
