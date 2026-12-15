import { publishedHtml } from '../src/components/WikiView.tsx'
import type { WikiProfile } from '../src/types.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

const base = {
  category: 'Person',
  bio: '',
  keySignals: [],
  relationships: [],
  supportingDocIds: [],
  lastUpdated: '2026-12-13T00:00:00.000Z',
  valuation: 0,
}

const verified: WikiProfile = {
  ...base,
  id: 'p1',
  name: 'Dana Reed',
  bio: 'Buyer at Northwind',
  keySignals: ['invoice INV-2026-7777'],
  relationships: [{ target: 'Northwind Traders', type: 'Neutral', notes: 'vendor' }],
  verifiedAt: '2026-12-13T01:00:00.000Z',
  verifiedBy: 'Miza',
}

const unverified: WikiProfile = {
  ...base,
  id: 'p2',
  name: 'A <script>alert(1)</script> & "Co"',
  category: 'Organization',
}

const html = publishedHtml(
  [
    { label: 'People', profiles: [verified] },
    { label: 'Organizations', profiles: [unverified] },
  ],
  { total: 2, verified: 1, generated: '2026-12-13 09:00' },
)

check('is a full html document', html.startsWith('<!doctype html>'), true)
check('closes the document', html.trimEnd().endsWith('</html>'), true)
check('has no scripts', /<script/i.test(html), false)
check('shows the verified marker', html.includes('human-verified'), true)
check('shows the unverified marker', html.includes('unverified'), true)
check('escapes angle brackets', html.includes('&lt;script&gt;'), true)
check('does not emit raw tags', html.includes('<script>'), false)
check('escapes ampersands', html.includes('&amp;'), true)
check('includes the bio', html.includes('Buyer at Northwind'), true)
check('includes the relationship', html.includes('Northwind Traders &mdash; Neutral: vendor'), true)
check('groups by type', html.includes('<h2>People') && html.includes('<h2>Organizations'), true)
check('reports the totals', html.includes('2 profile(s) &middot; 1 human-verified'), true)

console.log(failures === 0 ? '\nPASS: published wiki html' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
