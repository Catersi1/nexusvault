import { bioContext, mentionSnippet, mentionedWith, pagesNeedingBio, pagesWithAiBio } from '../src/lib/wiki.ts'
import type { WikiProfile, WorkspaceDoc } from '../src/types.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

const base = {
  category: 'Person',
  bio: '',
  keySignals: [] as string[],
  relationships: [] as { target: string; type: 'Neutral' }[],
  supportingDocIds: [] as string[],
  lastUpdated: '2026-12-13T00:00:00.000Z',
  valuation: 0,
}

const written: WikiProfile = { ...base, id: 'a', name: 'Dana Reed', bio: 'Buyer on the invoice.', bioSource: 'ai' }
const edited: WikiProfile = { ...base, id: 'b', name: 'Marcus Webb', bio: 'Purchasing manager.', bioSource: 'human' }
const blank: WikiProfile = { ...base, id: 'c', name: 'Northwind Traders', category: 'Organization' }
const blankAgain: WikiProfile = { ...base, id: 'd', name: 'Tulsa, Oklahoma', category: 'Place' }

check('finds the pages with no summary', pagesNeedingBio([written, edited, blank, blankAgain]).map((p) => p.name), [
  'Northwind Traders',
  'Tulsa, Oklahoma',
])
check('counts model-written summaries', pagesWithAiBio([written, edited, blank]).map((p) => p.name), ['Dana Reed'])
check('no pages need writing when all have a body', pagesNeedingBio([written, edited]).length, 0)

const doc = {
  id: 'd1',
  file: { name: 'invoice.txt' } as File,
  text: 'INVOICE INV-2026-7777. Vendor: Northwind Traders ships one gadget to Tulsa, Oklahoma. Billed to: Dana Reed at 123 Industrial Blvd.',
  status: 'done' as const,
  extraction: { mode: 'ai' as const, people: [], organizations: [], places: [], dates: [], keyValues: [] },
  signals: [],
  facts: [],
  timeline: [],
  notes: [],
} as unknown as WorkspaceDoc

const context = bioContext({ ...blank, keySignals: ['invoice INV-2026-7777'], relationships: [{ target: 'Dana Reed', type: 'Neutral' }] }, [doc])
check('context names the entity and category', context.includes('Entity: Northwind Traders (Organization)'), true)
check('context carries the signals', context.includes('invoice INV-2026-7777'), true)
check('context carries the relationships', context.includes('Dana Reed — Neutral'), true)
check('context carries the document text', context.includes('Northwind Traders ships one gadget'), true)

const snippet = mentionSnippet(doc.text, 'Tulsa')
check('snippet is centred on the name', snippet.includes('Tulsa'), true)
check('snippet stays short', snippet.length <= 260, true)

const mentions = mentionedWith(blank, [doc], ['Northwind Traders', 'Dana Reed', 'Tulsa, Oklahoma', 'Nobody Else'])
// Northwind and Tulsa share a sentence; Dana sits in the next one, so it is correctly not linked.
check('co-mentioned entities in the same sentence are found', mentions.map((m) => m.name), ['Tulsa, Oklahoma'])
check('a name in another sentence is not linked', mentions.some((m) => m.name === 'Dana Reed'), false)
check('mentions carry their document', mentions[0].file, 'invoice.txt')
check('mentions carry the sentence', mentions.some((m) => m.evidence.includes('Vendor: Northwind Traders')), true)
check('unmentioned entities stay out', mentions.some((m) => m.name === 'Nobody Else'), false)
check('a name with no document text yields nothing', mentionedWith(blank, [], ['Dana Reed']).length, 0)

console.log(failures === 0 ? '\nPASS: wiki page helpers' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
