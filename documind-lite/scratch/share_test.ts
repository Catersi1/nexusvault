import { decodeWikiSnapshot, encodeWikiSnapshot } from '../src/lib/share.ts'
import type { WikiProfile } from '../src/types.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

const profiles: WikiProfile[] = [
  {
    id: 'p1',
    name: 'Dana Reed',
    category: 'Person',
    bio: 'Buyer at Northwind Traders, reached at 123 Industrial Blvd.',
    keySignals: ['invoice INV-2026-7777', 'purchase order'],
    relationships: [{ target: 'Northwind Traders', type: 'Neutral', notes: 'vendor' }],
    supportingDocIds: ['d1'],
    lastUpdated: '2026-12-13T00:00:00.000Z',
    valuation: 0,
    verifiedAt: '2026-12-13T01:00:00.000Z',
    verifiedBy: 'Miza',
  },
  {
    id: 'p2',
    name: 'Tulsa, Oklahoma',
    category: 'Place',
    bio: '',
    keySignals: [],
    relationships: [],
    supportingDocIds: [],
    lastUpdated: '2026-12-13T00:00:00.000Z',
    valuation: 0,
  },
]

const payload = await encodeWikiSnapshot(profiles)
check('payload is url-safe', /^[cr][A-Za-z0-9_-]+$/.test(payload), true)
check('payload has no padding', payload.includes('='), false)
check('payload is not the raw json', payload.includes('Dana'), false)

const back = await decodeWikiSnapshot(payload)
check('round trip keeps both pages', back?.length, 2)
check('round trip keeps the name', back?.[0].name, 'Dana Reed')
check('round trip keeps the bio', back?.[0].bio, profiles[0].bio)
check('round trip keeps verification', back?.[0].verifiedAt, '2026-12-13T01:00:00.000Z')
check('round trip keeps signals', back?.[0].keySignals, ['invoice INV-2026-7777', 'purchase order'])
check('round trip keeps relationships', back?.[0].relationships, [{ target: 'Northwind Traders', type: 'Neutral', notes: 'vendor' }])
check('round trip keeps the comma name', back?.[1].name, 'Tulsa, Oklahoma')

check('accepts a #w= prefix', (await decodeWikiSnapshot(`#w=${payload}`))?.length, 2)
check('garbage decodes to null', await decodeWikiSnapshot('cNOTVALIDPAYLOAD!!'), null)
check('empty decodes to null', await decodeWikiSnapshot(''), null)
check('json junk decodes to null', await decodeWikiSnapshot('r' + Buffer.from('{"a":1}').toString('base64url')), null)

const big = Array.from({ length: 200 }, (_, i) => ({
  ...profiles[0],
  id: `p${i}`,
  name: `Person Number ${i}`,
  bio: 'A fairly long biography line that repeats, so the payload has something to compress. '.repeat(3),
}))
const bigPayload = await encodeWikiSnapshot(big)
const bigBack = await decodeWikiSnapshot(bigPayload)
check('200 pages round trip', bigBack?.length, 200)
check('payload stays link-sized', bigPayload.length < 60000, true)
console.log(`   (200 pages encode to ${bigPayload.length} chars)`)

console.log(failures === 0 ? '\nPASS: shareable wiki snapshot' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
