import { docFromFile, storedFromDoc } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/vault'
import type { Extraction } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/types'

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

const aiExtraction: Extraction = {
  fileName: 'invoice.txt',
  chars: 512,
  ocr: false,
  mode: 'ai',
  summary: 'Invoice from Acme Supply to Miza.',
  keyValues: [
    { key: 'Invoice Number', value: 'INV-2026-0417' },
    { key: 'Invoice Date', value: 'December 9, 2026' },
    { key: 'Total Due', value: '$800.00' },
  ],
  people: ['Miza Dont Trip', 'Dana Reed'],
  organizations: ['ACME SUPPLY CO.'],
  places: ['Shawnee, OK 74864'],
  dates: ['December 9, 2026', 'January 8, 2027'],
  amounts: [{ label: 'Total', value: '$800.00' }],
  actionItems: ['Pay by January 8, 2027'],
  relationships: [{ from: 'Miza Dont Trip', relation: 'works with', to: 'ACME SUPPLY CO.' }],
  warnings: ['Long document: chunked.'],
}

const doc = {
  id: 'doc-1',
  file: new File(['invoice body'], 'invoice.txt', { type: 'text/plain' }),
  text: 'INVOICE ... Total Due $800.00',
  ocr: false,
  status: 'done' as const,
  extraction: aiExtraction,
  notes: ['checked against the PDF'],
  createdAt: 1_700_000_000_000,
}

const stored = storedFromDoc(doc)
console.log('stored extraction mode:', stored.extraction?.mode)

eq('extraction survives the save mapping', stored.extraction, aiExtraction)
eq('notes survive', stored.notes, ['checked against the PDF'])

// IndexedDB writes fail silently if a value is not structured-cloneable.
let cloneable = true
try {
  structuredClone(stored.extraction)
  structuredClone(stored)
} catch (e) {
  cloneable = false
  console.log('  clone error:', e instanceof Error ? e.message : e)
}
eq('stored record is structured-cloneable (IndexedDB-safe)', cloneable, true)

const restored = docFromFile(stored as never)
eq('AI extraction survives the reload mapping', restored.extraction, aiExtraction)
eq('reload keeps the file usable', [restored.file.name, restored.file.size > 0], ['invoice.txt', true])
eq('reload keeps text', restored.text, doc.text)
eq('reload keeps mode=ai', restored.extraction?.mode, 'ai')
eq('reload keeps the AI dates', restored.extraction?.dates, ['December 9, 2026', 'January 8, 2027'])
eq('reload keeps the AI relationships', restored.extraction?.relationships, aiExtraction.relationships)

console.log(failures === 0 ? '\nPASS: vault round-trip keeps AI data' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
