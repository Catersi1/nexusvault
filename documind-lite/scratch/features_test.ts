import { FEATURE_AREAS, allFeatures, featureCount, offlineFeatureCount, tabsCovered } from '../src/lib/features.ts'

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

// 1. No tab ships without a described feature — the guard that keeps this list honest.
const EVERY_TAB = [
  'extract',
  'library',
  'timeline',
  'analytics',
  'wiki',
  'canvas',
  'case',
  'connections',
  'research',
  'interrogate',
  'locations',
  'marketplace',
  'settings',
]
const covered = tabsCovered()
for (const tab of EVERY_TAB) {
  checkTrue(`the ${tab} tab has features listed`, covered.includes(tab))
}
checkTrue('no feature claims a tab that does not exist', covered.every((tab) => EVERY_TAB.includes(tab)))

// 2. Every entry is actually described, and nothing is named twice.
const features = allFeatures()
check(`every feature is counted (${featureCount()})`, features.length, featureCount())
checkTrue('every area has a summary', FEATURE_AREAS.every((group) => group.summary.length > 10))
checkTrue('every feature has a name and a description', features.every((f) => f.name.trim().length > 0 && f.what.trim().length > 15))
checkTrue('every feature says whether it needs the network', features.every((f) => ['no', 'opt-in', 'yes'].includes(f.needsNetwork)))
checkTrue('no feature is named twice', (() => {
  const names = features.map((f) => f.name.toLowerCase())
  return new Set(names).size === names.length
})())
checkTrue(`the inventory is substantial (${featureCount()} features)`, featureCount() > 60)

// 3. The privacy story: most of the app must work with the connection off.
checkTrue(`most features need no network (${offlineFeatureCount()} of ${featureCount()})`, offlineFeatureCount() > featureCount() / 2)
checkTrue('the network is only ever used deliberately', features.every((f) => f.needsNetwork !== 'yes'))
checkTrue('the Research tab is described as opt-in, never automatic', FEATURE_AREAS.find((g) => g.tab === 'research')!.features.every((f) => f.needsNetwork === 'opt-in' || f.needsNetwork === 'no'))
checkTrue('the offline gazetteer is listed as needing no network', features.some((f) => /gazetteer/i.test(f.name) && f.needsNetwork === 'no'))

// 4. The newest work must be in the list, or it is undocumented.
for (const [needle, why] of [
  ['Significance pyramid', 'the connections pyramid'],
  ['Connection options', 'filters on the connections tab'],
  ['Named links', 'verbs from documents and wiki pages'],
  ['Chain between two names', 'a path through shared documents'],
  ['Your own pyramid', 'a ranking the user creates'],
  ['Drag the pyramid', 'dragging names between rungs'],
  ['Connections matrix', 'the connections matrix'],
  ['Offline gazetteer', 'offline place lookup'],
  ['Always-visible world map', 'the locations fix'],
  ['Pan and zoom', 'the canvas navigation'],
  ['Obvious connections', 'the canvas edge highlighting'],
  ['Parse queue by difficulty', 'difficulty-ordered parsing'],
  ['Suggested titles', 'level 0 title suggestions'],
  ['Multi-source search', 'research search'],
  ['Files and addresses', 'files and mail or ftp addresses from a search'],
  ['FTP reading', 'the ftp route'],
  ['Feature inventory', 'this list itself'],
  ['AI provider', 'the shared provider list'],
] as const) {
  checkTrue(`${why} is listed`, features.some((f) => f.name === needle))
}

console.log(failures === 0 ? `\nPASS: feature inventory (${featureCount()} features across ${FEATURE_AREAS.length} areas)` : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
