import 'fake-indexeddb/auto'
import { researchReport } from '../src/lib/workspace.ts'
import { docFromFile, storedFromDoc, vaultDocToStored, type StoredDoc, type VaultDoc } from '../src/lib/vault.ts'
import { emptyProject } from '../src/types.ts'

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

// 1. Importing a vault record keeps everything the export carried.
const stored: StoredDoc = {
  ...storedFromDoc({
    id: 'd1',
    file: new File(['INVOICE INV-1'], 'invoice.txt', { type: 'text/plain' }),
    text: 'INVOICE INV-1',
    status: 'done',
    createdAt: 1700000000000,
    aiError: 'Local AI did not respond (Failed to fetch)',
    extraction: {
      fileName: 'invoice.txt',
      chars: 14,
      ocr: false,
      summary: 'An invoice.',
      keyValues: [{ key: 'Invoice', value: 'INV-1' }],
      people: ['Dana Reed'],
      organizations: [],
      places: [],
      dates: [],
      amounts: ['$1.00'],
      actionItems: [],
      relationships: [],
      warnings: [],
      mode: 'ai',
    },
  } as never),
}
const exported = JSON.parse(JSON.stringify({ ...stored, blob: undefined })) as VaultDoc
const rebuilt = docFromFile(vaultDocToStored(exported))
check('the import keeps the AI extraction', rebuilt.extraction?.mode, 'ai')
check('the import keeps the failure note', (rebuilt as { aiError?: string }).aiError, 'Local AI did not respond (Failed to fetch)')
check('the import keeps the created date', rebuilt.createdAt, 1700000000000)
check('the import keeps the file name', rebuilt.file.name, 'invoice.txt')
checkTrue('the import rebuilds a readable file', rebuilt.file.size > 0)
check('the import keeps the text', rebuilt.text, 'INVOICE INV-1')

// 2. A lean record from an older export still imports.
const lean = { id: 'd2', name: 'old.txt', text: 'old text', type: 'text/plain', status: 'done' } as unknown as VaultDoc
const leanStored = vaultDocToStored(lean)
checkTrue('a missing size falls back to the text length', (leanStored.size ?? 0) > 0)
checkTrue('a missing lastModified gets a value', Number.isFinite(leanStored.lastModified))
checkTrue('a missing createdAt gets a value', Number.isFinite(leanStored.createdAt))
checkTrue('the blob exists for a lean record', leanStored.blob instanceof Blob)
check('an unknown status imports as done', vaultDocToStored({ ...lean, status: undefined } as never).status, 'done')

// 3. The readable intelligence report still builds, and says when something is empty.
const project = emptyProject()
project.caseLogic.hypothesis = 'Northwind overcharged the depot.'
project.caseLogic.facts = ['Invoice INV-2026-7777 totals $800.00']
project.caseLogic.actors = ['Marcus Webb']
project.researchSignals = [{ id: 'r1', title: 'Northwind filing', url: 'https://example.test/filing' } as never]
project.wikis = [
  {
    id: 'w1',
    name: 'Dana Reed',
    category: 'Person',
    bio: 'Billed party.',
    keySignals: [],
    relationships: [],
    supportingDocIds: [],
    lastUpdated: '',
    valuation: 0,
  },
]
const report = researchReport(project)
checkTrue('the report names itself', /INTELLIGENCE REPORT/.test(report))
checkTrue('the report carries the hypothesis', report.includes('Northwind overcharged the depot.'))
checkTrue('the report lists the facts', report.includes('Invoice INV-2026-7777 totals $800.00'))
checkTrue('the report lists the actors', report.includes('Marcus Webb'))
checkTrue('the report lists the entities', /Dana Reed \[Person\]/.test(report))
checkTrue('the report lists the research signals', report.includes('Northwind filing'))
checkTrue('the report is plain text with newlines', report.includes('\n'))

const bare = researchReport(emptyProject())
checkTrue('an empty project still produces a report', /INTELLIGENCE REPORT/.test(bare))
checkTrue('empty sections say (none) rather than nothing', bare.includes('(none)'))

console.log(failures === 0 ? '\nPASS: vault import mapping + intelligence report' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
