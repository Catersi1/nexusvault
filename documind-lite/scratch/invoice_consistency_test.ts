import { heuristicExtract } from '../src/lib/heuristics.ts'
import { buildLibraryCsv } from '../src/lib/libraryCsv.ts'
import { invoiceFromText, invoiceNumber } from '../src/lib/libraryFields.ts'

/**
 * The extracted invoice number, the number the Library card shows and the number in the CSV export
 * must be the same string. One pattern in libraryFields drives all three; this test is what makes
 * that real. Note the real signature: heuristicExtract(fileName, text, ocr).
 */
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

const doc = (text: string) => {
  const extraction = heuristicExtract('invoice.txt', text, false)
  return {
    id: 'd1',
    file: { name: 'invoice.txt', size: text.length },
    createdAt: 1700000000000,
    text,
    ocr: false,
    status: 'done' as const,
    extraction,
  } as never
}

/** Read one column out of the CSV by header name, walking quoted cells so commas inside values are safe. */
const csvCell = (csv: string, column: string): string => {
  const lines = csv.split(/\r?\n/)
  const header = lines[0].split(',').map((cell) => cell.replace(/^\uFEFF/, '').replace(/^"|"$/g, ''))
  const index = header.indexOf(column)
  if (index < 0) throw new Error(`No ${column} column in: ${header.join('|')}`)
  const row = lines[1] ?? ''
  const cells: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < row.length; i += 1) {
    const char = row[i]
    if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) {
      cells.push(current)
      current = ''
    } else current += char
  }
  cells.push(current)
  return (cells[index] ?? '').replace(/^"|"$/g, '')
}

// 1. A labelled invoice: the extractor stores it, the card shows it, the export carries it.
const labelledText = [
  'NORTHWIND TRADERS, INC.',
  '1400 Industrial Blvd, Tulsa, Oklahoma 74101',
  'Invoice Number: INV-2024-001',
  'Invoice Date: 2024-03-11',
  'PO Number: PO-88123',
  '',
  'Subtotal: 2100.00',
  'Tax: 189.00',
  'Total Due: $2,289.00',
  '',
  'Payment is due within 30 days of the invoice date. Please reference the invoice number.',
].join('\n')
const labelled = doc(labelledText)
const labelledKv = (labelled as { extraction: { keyValues: { key: string; value: string }[] } }).extraction.keyValues
check('the extractor stores the labelled invoice number', labelledKv.find((kv) => /^invoice/i.test(kv.key))?.value, 'INV-2024-001')
check('the card derives the same number', invoiceNumber(labelled), 'INV-2024-001')
check('the export carries the same number', csvCell(buildLibraryCsv([labelled]), 'Invoice'), 'INV-2024-001')
check('the export and the card agree exactly', csvCell(buildLibraryCsv([labelled]), 'Invoice') === invoiceNumber(labelled), true)

// 2. A header line with no colon — the case the labelled pairs miss, where the text pattern must work.
const headerText = `NORTHWIND TRADERS\nInvoice INV-2024-001\nTotal Due $800.00\n${'Reference the invoice number on all remittances. '.repeat(3)}`
const header = doc(headerText)
const headerKv = (header as { extraction: { keyValues: { key: string; value: string }[] } }).extraction.keyValues
checkTrue('the extractor adds an Invoice row for a header line with no colon', headerKv.some((kv) => /^invoice$/i.test(kv.key) && kv.value === 'INV-2024-001'))
check('the card agrees for the header line', invoiceNumber(header), 'INV-2024-001')
check('the export agrees for the header line', csvCell(buildLibraryCsv([header]), 'Invoice'), 'INV-2024-001')

// 3. A document with no invoice number stays empty everywhere.
const none = doc(`A memo about the roof inspection in Tulsa.\n${'No billing reference appears anywhere in this note. '.repeat(3)}`)
check('no invoice number on the card', invoiceNumber(none), undefined)
check('no invoice number from the text scan', invoiceFromText(none), undefined)
check('an empty Invoice cell in the export', csvCell(buildLibraryCsv([none]), 'Invoice'), '')
check('no Invoice key-value is invented', (none as { extraction: { keyValues: { key: string }[] } }).extraction.keyValues.some((kv) => /^invoice$/i.test(kv.key)), false)

// 4. The pattern needs a digit, so a word on its own is not a number.
check('a word with no digit is not an invoice number', invoiceFromText({ text: 'Invoice pending review in Tulsa. '.repeat(5) }), undefined)

// 5. Two invoices in one document do not both land in the same cell.
const two = doc(`Invoice Number: INV-2024-001\nTotal Due $10.00\n${'x '.repeat(60)}\nInvoice Number: INV-2024-002\nTotal Due $20.00\n`)
check('the first invoice number is the one kept', invoiceNumber(two), 'INV-2024-001')

console.log(failures === 0 ? '\nPASS: the invoice number is one value across extractor, card and export' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
