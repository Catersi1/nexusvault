import { refineEntityList, isStreetFragment } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/entityClean'
import { heuristicExtract } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/heuristics'
import { mergeExtract } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/ollama'
import { entityIndex } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/lib/workspace'
import type { Extraction, WorkspaceDoc } from '/Users/mizaelcanalespena/Desktop/documind-lite/src/types'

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

console.log('refineEntityList places')
const places = refineEntityList(
  ['St, Shawnee', 'Shawnee', 'Shawnee, OK 74864', 'Oklahoma City, OK', 'Oklahoma City, OK 73102', 'Blvd, Oklahoma'],
  'place',
)
console.log('  ->', places)
eq('street fragments + subset variants collapse', places, ['Shawnee, OK 74864', 'Oklahoma City, OK 73102'])
eq('isStreetFragment("St, Shawnee")', isStreetFragment('St, Shawnee'), true)
eq('isStreetFragment("123 Industrial Blvd")', isStreetFragment('123 Industrial Blvd'), false)
eq('isStreetFragment("Industrial Blvd")', isStreetFragment('Industrial Blvd'), true)
eq('isStreetFragment("N NE 36th St")', isStreetFragment('N NE 36th St'), true)
eq('isStreetFragment("1400 N NE 36th St")', isStreetFragment('1400 N NE 36th St'), false)

console.log('refineEntityList places from a live AI run')
const livePlaces = refineEntityList(
  ['Oklahoma City, OK 73102', 'Shawnee, OK 74864', 'Industrial Blvd', 'N NE 36th St'],
  'place',
)
console.log('  ->', livePlaces)
eq('bare street names dropped', livePlaces, ['Oklahoma City, OK 73102', 'Shawnee, OK 74864'])

console.log('refineEntityList numbered street addresses vs localities')
const withAddresses = refineEntityList(
  ['Oklahoma City, OK 73102', 'Shawnee, OK 74864', '123 Industrial Blvd', '1400 N NE 36th St'],
  'place',
)
console.log('  ->', withAddresses)
eq('bare numbered addresses dropped when a locality exists', withAddresses, ['Oklahoma City, OK 73102', 'Shawnee, OK 74864'])
const onlyAddress = refineEntityList(['123 Main St'], 'place')
console.log('  ->', onlyAddress)
eq('sole street address kept when no locality exists', onlyAddress, ['123 Main St'])

console.log('refineEntityList orgs')
const orgs = refineEntityList(['ACME SUPPLY', 'ACME SUPPLY CO.', 'Washington Supply Co.', 'Washington Supply Co'], 'org')
console.log('  ->', orgs)
eq('org alias collapse keeps legal form', orgs, ['ACME SUPPLY CO.', 'Washington Supply Co.'])

const SAMPLE = `ACME SUPPLY CO.
123 Industrial Blvd, Oklahoma City, OK 73102
Invoice INV-2026-0417
Bill To:
Miza Dont Trip
1400 N NE 36th St, Shawnee, OK 74864
miza@example.com`

const base = heuristicExtract('sample.pdf', SAMPLE)
console.log('heuristic sample:', { people: base.people, orgs: base.organizations, places: base.places })
eq('heuristic people', base.people, ['Miza Dont Trip'])
eq('heuristic orgs', base.organizations, ['ACME SUPPLY CO.'])
eq('heuristic places', base.places, ['Oklahoma City, OK 73102', 'Shawnee, OK 74864'])

const dirtyAi: Extraction = {
  ...base,
  mode: 'ai',
  people: ['Miza Dont', 'Miza Dont Trip'],
  organizations: ['ACME SUPPLY', 'ACME SUPPLY CO.'],
  places: ['St, Shawnee', 'Shawnee, OK', 'Oklahoma City, OK', 'Industrial Blvd, Oklahoma City'],
}
const merged = mergeExtract(base, dirtyAi)
console.log('merged:', { people: merged.people, orgs: merged.organizations, places: merged.places })
eq('merged people collapses subset', merged.people, ['Miza Dont Trip'])
eq('merged orgs collapses subset', merged.organizations, ['ACME SUPPLY CO.'])
eq('merged places drops fragments/subset', merged.places, [
  'Industrial Blvd, Oklahoma City',
  'Oklahoma City, OK 73102',
  'Shawnee, OK 74864',
])

console.log('entityIndex vault collapse')
const doc = (fileName: string, extraction: Partial<Extraction>): WorkspaceDoc =>
  ({ file: { name: fileName }, extraction, signals: [], timeline: [] }) as unknown as WorkspaceDoc
const index = entityIndex([
  doc('a.pdf', { people: ['Miza Dont Trip'], organizations: ['ACME SUPPLY'], places: ['Shawnee, OK'] }),
  doc('b.pdf', { organizations: ['ACME SUPPLY CO.'], places: ['Shawnee, OK 74864', 'St, Shawnee'] }),
])
console.log('  ->', index.map((e) => `${e.type}:${e.name}(${e.docs.size})`))
eq('vault entity collapse', index.map((e) => `${e.type}:${e.name}`), [
  'org:ACME SUPPLY CO.',
  'place:Shawnee, OK 74864',
  'person:Miza Dont Trip',
])

console.log(failures === 0 ? '\nPASS: entity cleanup shared pass' : `\nFAILED: ${failures} check(s)`)
process.exit(failures === 0 ? 0 : 1)
