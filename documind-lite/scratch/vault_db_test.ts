import 'fake-indexeddb/auto'
import {
  clearProject,
  clearStoredDocs,
  docFromFile,
  getStoredDoc,
  loadProject,
  loadStoredDocs,
  saveProject,
  saveStoredDoc,
  storedFromDoc,
} from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/vault'
import { normalizeProject } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/workspace'
import { emptyProject } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/types.ts'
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
  summary: 'Invoice summary from the local model.',
  keyValues: [{ key: 'Total Due', value: '$800.00' }],
  people: ['Dana Reed'],
  organizations: ['Northwind Traders'],
  places: ['Tulsa, Oklahoma'],
  dates: ['December 9, 2026'],
  amounts: [{ label: 'Total', value: '$800.00' }],
  actionItems: [],
  relationships: [],
  warnings: [],
}

const doc = {
  id: 'doc-1',
  file: new File(['body'], 'invoice.txt', { type: 'text/plain' }),
  text: 'invoice body $800.00',
  ocr: false,
  status: 'done' as const,
  extraction: aiExtraction,
  createdAt: 1_700_000_000_000,
}

await saveStoredDoc(storedFromDoc(doc))

// The real IndexedDB write must round-trip the AI extraction, not just the file metadata.
const loaded = await loadStoredDocs()
eq('one document in the vault', loaded.length, 1)
eq('stored mode is ai', loaded[0].extraction?.mode, 'ai')
eq('stored AI summary survives', loaded[0].extraction?.summary, aiExtraction.summary)
eq('stored AI dates survive', loaded[0].extraction?.dates, ['December 9, 2026'])
eq('docFromFile rebuilds the AI extraction', docFromFile(loaded[0] as never).extraction, aiExtraction)

const single = await getStoredDoc('doc-1')
eq('getStoredDoc returns the record by id', single?.name, 'invoice.txt')
eq('getStoredDoc reports the stored AI mode', single?.extraction?.mode, 'ai')
eq('getStoredDoc returns null for an unknown id', await getStoredDoc('nope'), null)

// The vault must always be able to report whether an AI parse is really stored.
const downgraded = storedFromDoc({
  ...doc,
  extraction: { ...aiExtraction, mode: 'local' as never },
})
await saveStoredDoc({ ...downgraded, extraction: single?.extraction as never })
eq('a guarded write keeps the AI extraction', (await getStoredDoc('doc-1'))?.extraction?.mode, 'ai')

// Project-level data (wiki profiles, human verification) must survive too.
const project = normalizeProject({
  ...emptyProject(),
  wikis: [
    {
      id: 'w1',
      name: 'Northwind Traders',
      category: 'Organization',
      summary: 'Vendor on the invoice.',
      supportingDocIds: ['doc-1'],
      lastUpdated: new Date().toISOString(),
    },
  ],
  timelineVerified: { 'kv|invoice date|december 9, 2026|invoice.txt': { at: '2026-12-13T10:00:00.000Z', by: 'miza' } },
  docsVerified: { 'doc-1': { at: '2026-12-13T11:00:00.000Z' } },
})

await saveProject(project)
const loadedProject = await loadProject()
eq('project loads back', loadedProject !== null, true)
eq('wiki profiles survive', loadedProject?.wikis.map((w) => w.name), ['Northwind Traders'])
eq('human verification survives', loadedProject?.timelineVerified?.['kv|invoice date|december 9, 2026|invoice.txt']?.by, 'miza')
eq('document-level verification survives', loadedProject?.docsVerified?.['doc-1']?.at, '2026-12-13T11:00:00.000Z')

await clearStoredDocs()
await clearProject()
eq('clearing empties the vault', (await loadStoredDocs()).length, 0)
eq('clearing removes the project', await loadProject(), null)

console.log(failures === 0 ? '\nPASS: IndexedDB vault persistence' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
