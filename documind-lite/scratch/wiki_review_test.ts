import { groupProfiles, profileReviewItems } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/components/WikiView'
import type { WikiProfile, WorkspaceDoc } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/types'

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

const profile = (id: string, name: string, category: string): WikiProfile => ({
  id,
  name,
  category,
  bio: '',
  keySignals: [],
  relationships: [],
  supportingDocIds: [],
  lastUpdated: '2026-12-13T00:00:00.000Z',
  valuation: 0,
})

const profiles: WikiProfile[] = [
  profile('p1', 'Dana Reed', 'Person'),
  profile('p2', 'Northwind Traders', 'Organization'),
  profile('p3', 'Tulsa, Oklahoma', 'Place'),
  profile('p4', 'Acme Expo', 'Event'),
  profile('p5', 'Unknown Thing', 'Other'),
  profile('p6', 'Miza Dont Trip', 'Person'),
]

const groups = groupProfiles(profiles)
console.log('groups:', groups.map((g) => `${g.label}(${g.profiles.length})`).join(' | '))

eq('group order is people, places, organizations, other', groups.map((g) => g.label), [
  'People',
  'Places',
  'Organizations',
  'Other',
])
eq(
  'people group',
  groups[0].profiles.map((p) => p.name),
  ['Dana Reed', 'Miza Dont Trip'],
)
eq('places group', groups[1].profiles.map((p) => p.name), ['Tulsa, Oklahoma'])
eq('organizations group', groups[2].profiles.map((p) => p.name), ['Northwind Traders'])
eq('events fall into Other', groups[3].profiles.map((p) => p.name), ['Acme Expo', 'Unknown Thing'])
eq('every profile lands in exactly one group', groups.reduce((n, g) => n + g.profiles.length, 0), profiles.length)
eq('empty groups are omitted', groupProfiles([profile('x', 'Solo', 'Person')]).length, 1)

const doc = {
  id: 'doc-1',
  file: new File(['x'], 'invoice.txt', { type: 'text/plain' }),
  text: 'INVOICE INV-1 Billed to: Dana Reed Ship to: Tulsa, Oklahoma Total $800.00',
  ocr: false,
  status: 'done' as const,
  extraction: { mode: 'ai' } as never,
  createdAt: 1,
} as unknown as WorkspaceDoc

const rich: WikiProfile = {
  ...profile('r1', 'Dana Reed', 'Person'),
  bio: 'Buyer at Northwind Traders.',
  valuation: 2500,
  keySignals: ['Owes $800'],
  relationships: [{ target: 'Northwind Traders', type: 'Friend', notes: 'vendor contact' }],
  supportingDocIds: ['doc-1'],
}

const items = profileReviewItems(rich, [doc])
console.log('items:', items.map((i) => `${i.kind}:${i.label}`).join(' | '))

eq(
  'one row per proposed data point',
  items.map((i) => i.kind),
  ['Entity', 'Category', 'Valuation', 'Summary', 'Signal', 'Relationship', 'Evidence'],
)
eq('entity row carries the name', items[0].label, 'Dana Reed')
eq('evidence row points at the document', items[6].label, 'invoice.txt')
eq('evidence row quotes the document', items[6].detail?.includes('Billed to: Dana Reed'), true)
eq('relationship row reads as a triple', items[5].label, 'Dana Reed → Friend → Northwind Traders')
eq('every row has a unique key', new Set(items.map((i) => i.key)).size, items.length)

const minimal = profileReviewItems(profile('m1', 'Widget', 'Other'), [])
eq(
  'a bare profile still yields the always-present rows',
  minimal.map((i) => i.kind),
  ['Entity', 'Category'],
)

console.log(failures === 0 ? '\nPASS: wiki review grouping + item list' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
