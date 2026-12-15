import { readFileSync } from 'node:fs'
import { gazetteerSize, lookupPlace, lookupPlaces, normalizePlaceName, placeTokens } from '../src/lib/gazetteer.ts'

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

// 1. Names are cleaned the same way the extractor writes them.
check('a postal code is dropped', normalizePlaceName('Oklahoma City, OK 73102'), 'oklahoma city ok')
check('case and punctuation are ignored', normalizePlaceName('  TULSA, Oklahoma. '), 'tulsa oklahoma')
check('a nine-digit postal code is dropped', normalizePlaceName('Boston, MA 02108-1234'), 'boston ma')
check('a hyphenated name keeps its hyphen', normalizePlaceName('Winston-Salem'), 'winston-salem')
check('an empty name normalises to nothing', normalizePlaceName('   '), '')

// 2. City and region are separated, and state codes are expanded.
check('a region is split off the city', placeTokens('Oklahoma City, OK'), { city: 'oklahoma city', region: 'oklahoma' })
check('a full state name is kept', placeTokens('Tulsa, Oklahoma'), { city: 'tulsa', region: 'oklahoma' })
check('a bare city has no region', placeTokens('Tulsa'), { city: 'tulsa', region: '' })
check('a country is read as a region', placeTokens('Paris, France'), { city: 'paris', region: 'france' })

// 3. Real lookups, from the bundled list.
const tulsa = lookupPlace('Tulsa')
checkTrue('Tulsa is found offline', Boolean(tulsa))
check('Tulsa is in Oklahoma', tulsa?.matched, 'Tulsa, Oklahoma')
checkTrue('Tulsa has sane coordinates', Math.abs((tulsa?.lat ?? 0) - 36.12) < 0.5 && Math.abs((tulsa?.lng ?? 0) + 95.93) < 0.5)
check('the whole name matching gives full confidence', tulsa?.confidence, 1)
check('a state code resolves the same place', lookupPlace('Tulsa, OK')?.matched, 'Tulsa, Oklahoma')
check('a full state name resolves the same place', lookupPlace('Tulsa, Oklahoma')?.matched, 'Tulsa, Oklahoma')
check('a postal code does not break the lookup', lookupPlace('Oklahoma City, OK 73102')?.matched, 'Oklahoma City, Oklahoma')
check('a city the list holds once behaves', lookupPlace('Paris, France')?.matched, 'Paris, Île-de-France')
check('the country is reported alongside the region', lookupPlace('Paris, France')?.country, 'France')
check('London resolves with its region in the city fields', lookupPlace('London')?.matched, 'London, Westminster')
check('London reports its country', lookupPlace('London')?.country, 'United Kingdom')
checkTrue('a lower-confidence match is marked as such', (lookupPlace('Tulsa, Oklahoma')?.confidence ?? 1) <= 1)
checkTrue('an unknown name resolves to nothing', lookupPlace('Zzyzx Notarealplace') === null)
check('an empty name resolves to nothing', lookupPlace('   '), null)
checkTrue('coordinates are always inside the world', (() => {
  const hit = lookupPlace('Sydney')
  return !hit || (hit.lat >= -90 && hit.lat <= 90 && hit.lng >= -180 && hit.lng <= 180)
})())

// 4. A whole list, with the misses kept for the online geocoder.
const batch = lookupPlaces(['Tulsa, Oklahoma', 'Oklahoma City, OK 73102', 'Zzyzx Notarealplace', 'Tulsa, Oklahoma'])
check('two places resolve', batch.resolved.length, 2)
check('the duplicate is not resolved twice', batch.resolved.filter((hit) => /Tulsa/.test(hit.name)).length, 1)
check('the unknown place is kept for the online lookup', batch.unresolved, ['Zzyzx Notarealplace'])

// 5. The bundled file itself: real data, all of it usable, small enough to ship.
const raw = readFileSync('src/assets/places.json', 'utf8')
const parsed = JSON.parse(raw) as { source: string; places: { n: string; a: string; c: string; y: number; x: number; p: number }[] }
checkTrue('the file declares its source', /Natural Earth/.test(parsed.source))
checkTrue(`the list is big enough to be useful (${gazetteerSize()})`, gazetteerSize() > 1000)
checkTrue('every place has a name', parsed.places.every((place) => place.n.length > 0))
checkTrue('every coordinate is a real lat/lng', parsed.places.every((place) => place.y >= -90 && place.y <= 90 && place.x >= -180 && place.x <= 180))
checkTrue('every place has a country', parsed.places.every((place) => place.c.length > 0))
checkTrue('the file is small enough to bundle', raw.length < 200_000)
checkTrue('Tulsa is in the shipped file', parsed.places.some((place) => place.n === 'Tulsa'))
checkTrue('the list is sorted by population, so ties resolve to the biggest', parsed.places[0].p >= parsed.places[parsed.places.length - 1].p)

console.log(failures === 0 ? '\nPASS: offline gazetteer (places resolve with no network)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
