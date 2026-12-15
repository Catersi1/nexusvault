import { buildLibraryCsv } from '../src/lib/libraryCsv.ts'
import { topWords } from '../src/lib/textStats.ts'
import type { Extraction } from '../src/types.ts'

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

/** RFC 4180 reader, so the test asserts what a spreadsheet will actually see. */
function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else quoted = false
      } else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\r' && text[i + 1] === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      i += 1
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += char
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

const extraction = (over: Partial<Extraction> = {}): Extraction => ({
  fileName: 'invoice.txt',
  chars: 100,
  ocr: false,
  summary: 'An invoice.',
  keyValues: [{ key: 'Invoice', value: 'INV-1' }],
  people: ['Dana Reed'],
  organizations: ['Northwind Traders'],
  places: ['Tulsa, Oklahoma'],
  dates: ['2026-12-12'],
  amounts: ['$800.00'],
  actionItems: ['Pay the invoice'],
  relationships: [{ subject: 'Dana Reed', predicate: 'billed by', object: 'Northwind Traders' }],
  warnings: [],
  mode: 'heuristic',
  ...over,
})

const doc = (over: Record<string, unknown> = {}) => ({
  file: { name: 'invoice.txt', size: 1234 },
  createdAt: Date.parse('2026-12-14T10:00:00.000Z'),
  status: 'done' as const,
  text: 'INVOICE INV-1',
  extraction: extraction(),
  ...over,
})

const csv = buildLibraryCsv([doc() as never])
const table = parseCsv(csv)
const header = table[0]

// 1. Shape: BOM for spreadsheets, CRLF rows, a header and a data row.
checkTrue('starts with a UTF-8 BOM so Excel reads accents', csv.startsWith('\uFEFF'))
checkTrue('rows are CRLF separated', csv.includes('\r\n'))
check('a header plus one row', table.length, 2)
checkTrue('the header names the invoice column', header.includes('Invoice'))
check('the first column is the file name', table[1][0], 'invoice.txt')
check('every row has as many cells as the header', table.slice(1).every((row) => row.length === header.length), true)

// 2. Values a spreadsheet must not mangle: commas, quotes, newlines, accents.
const tricky = buildLibraryCsv([
  doc({
    extraction: extraction({
      summary: 'Has a comma, a "quote" and\na newline',
      keyValues: [{ key: 'Vendor', value: 'Smith, Jones & Co' }],
      organizations: ['Café Zoë Ltd'],
    }),
  }) as never,
])
const trickyRows = parseCsv(tricky)
const trickyRow = trickyRows[1]
const summaryCol = header.indexOf('Summary')
const keyCol = header.indexOf('Key values')
const orgCol = header.indexOf('Organizations')
check('a comma inside a value survives', trickyRow[keyCol], 'Vendor: Smith, Jones & Co')
check('quotes are doubled and unwrap intact', trickyRow[summaryCol], 'Has a comma, a "quote" and\na newline')
check('a newline inside a value does not become a new record', trickyRows.length, 2)
check('accents survive', trickyRow[orgCol], 'Café Zoë Ltd')

// 3. A value that looks like a formula is written as text, never evaluated.
const formula = buildLibraryCsv([doc({ extraction: extraction({ summary: '=1+1' }) }) as never])
const formulaRows = parseCsv(formula)
check('a formula-looking summary stays one cell', formulaRows[1][header.indexOf('Summary')], '=1+1')
checkTrue('the raw cell is quoted, so a spreadsheet treats it as text', /,"=1\+1"/.test(formula))

// 4. A document with no extraction still exports cleanly.
const bare = buildLibraryCsv([doc({ extraction: undefined }) as never])
const bareRows = parseCsv(bare)
checkTrue('a document with no extraction still exports a row', bareRows.length >= 2)
checkTrue('missing values are empty, not the word undefined', !/undefined/.test(bare))
check('column counts still line up', bareRows[1].length, header.length)

// 5. Identifiers are pulled out of key/values into their own columns.
const withIds = parseCsv(
  buildLibraryCsv([
    doc({
      extraction: extraction({
        keyValues: [
          { key: 'Total Due', value: '$800.00' },
          { key: 'PO Number', value: 'PO-9' },
          { key: 'Invoice No.', value: 'INV-2026-7777' },
        ],
      }),
    }) as never,
  ]),
)
const ids = withIds[1]
check('total due lands in its column', ids[header.indexOf('Total')], '$800.00')
check('purchase order lands in its column', ids[header.indexOf('PO')], 'PO-9')
check('invoice number lands in its column', ids[header.indexOf('Invoice')], 'INV-2026-7777')

// 6. Status words read like the app, and AI work is distinguished from a local scan.
const statuses = parseCsv(
  buildLibraryCsv([
    doc({ status: 'reading' }) as never,
    doc({ status: 'error' }) as never,
    doc({ extraction: extraction({ mode: 'ai' }) }) as never,
    doc() as never,
  ]),
)
const statusCol = header.indexOf('Status')
check('reading is named', statuses[1][statusCol], 'Reading…')
check('an error is named', statuses[2][statusCol], 'Could not read')
check('AI work is named', statuses[3][statusCol], 'Done with AI')
check('a local scan is named', statuses[4][statusCol], 'Local scan only')

// 7. Word frequency ignores stop words, short words and numbers.
const words = topWords('The invoice invoice total TOTAL total is 12345 and the vendor Northwind Northwind paid the invoice')
check('the most frequent real word comes first', words[0].word, 'invoice')
check('counts are counted', words[0].count, 3)
checkTrue('stop words are ignored', !words.some((entry) => ['the', 'and', 'is'].includes(entry.word)))
checkTrue('digits alone are ignored', !words.some((entry) => /^\d+$/.test(entry.word)))
checkTrue('the limit is honoured', topWords('alpha alpha beta beta gamma gamma delta delta', 2).length <= 2)
check('empty text yields nothing', topWords('').length, 0)

console.log(failures === 0 ? '\nPASS: library csv + word stats' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
