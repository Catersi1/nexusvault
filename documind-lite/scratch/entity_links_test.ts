import { deriveLinks, inferStance } from '../src/lib/entityLinks'
import { entityKey } from '../src/lib/entityClean'
import type { Extraction, WorkspaceDoc } from '../src/types'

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

console.log('inferStance')
eq('opposes -> Opposition', inferStance('opposes'), 'Opposition')
eq('employs -> Pro', inferStance('employs'), 'Pro')
eq('friend of -> Friend', inferStance('friend of'), 'Friend')
eq('located at -> Neutral', inferStance('located at'), 'Neutral')

const registry = new Map<string, string>()
for (const name of ['Miza Dont Trip', 'Shawnee, OK 74864', 'ACME SUPPLY CO.', 'Warehouse A', 'Washington Supply Co.']) {
  registry.set(entityKey(name), name)
}

const doc = {
  extraction: {
    relationships: [
      { subject: 'Miza Dont Trip', predicate: 'located at', object: 'Shawnee, OK' },
      { subject: 'Acme Supply', predicate: 'supplies', object: 'Widget 1' },
      { subject: 'this document', predicate: 'has total', object: '$5,205.60' },
      { subject: 'Washington Supply Co.', predicate: 'opposes', object: 'ACME SUPPLY CO.' },
    ],
  },
} as unknown as WorkspaceDoc

const links = deriveLinks([doc], registry)
console.log('links:', [...links.entries()].map(([k, v]) => `${k} -> ${v.map((r) => `${r.target}[${r.type}]`).join(', ')}`))

eq('person links to the resolved place', links.get('miza dont trip'), [
  { target: 'Shawnee, OK 74864', type: 'Neutral', kind: 'located-in', notes: 'located at' },
])
eq('place records the inverse', links.get('shawnee, ok 74864')?.[0], {
  target: 'Miza Dont Trip',
  type: 'Neutral',
  kind: 'location-of',
  notes: 'located at',
})
eq('non-entity object is skipped', links.has('acme supply'), false)
eq('document subject is skipped', links.has('this document'), false)
eq('opposition link is a defined kind', links.get('washington supply co.')?.[0], {
  target: 'ACME SUPPLY CO.',
  type: 'Opposition',
  kind: 'opposes',
  notes: 'opposes',
})
eq('the opposed page records the inverse', links.get('acme supply co.')?.[0]?.kind, 'opposed-by')

console.log(failures === 0 ? '\nPASS: entity links' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
