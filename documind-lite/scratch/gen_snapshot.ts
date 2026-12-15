import { encodeWikiSnapshot } from '../src/lib/share.ts'
import type { WikiProfile } from '../src/types.ts'

const base = {
  category: 'Person',
  bio: '',
  keySignals: [] as string[],
  relationships: [] as { target: string; type: string; notes?: string }[],
  supportingDocIds: [] as string[],
  lastUpdated: '2026-12-13T00:00:00.000Z',
  valuation: 0,
}

const profiles: WikiProfile[] = [
  {
    ...base,
    id: 's1',
    name: 'Dana Reed',
    bio: 'Buyer named on invoice INV-2026-7777, billed to 123 Industrial Blvd, Oklahoma City.',
    verifiedAt: '2026-12-13T01:00:00.000Z',
    verifiedBy: 'Miza',
    keySignals: ['invoice INV-2026-7777'],
    relationships: [{ target: 'Northwind Traders', type: 'Neutral', notes: 'vendor' }],
  },
  { ...base, id: 's2', name: 'Marcus Webb', title: 'Purchasing Manager', keySignals: ['contact on invoice'] },
  { ...base, id: 's3', name: 'Northwind Traders', category: 'Organization' },
  { ...base, id: 's4', name: 'Tulsa, Oklahoma', category: 'Place' },
]

const payload = await encodeWikiSnapshot(profiles)
console.log(payload)
console.log(`payload chars: ${payload.length}`)
