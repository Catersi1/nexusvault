import {
  connectionPath,
  cooccurrence,
  entityProfiles,
  namedLinks,
  selectProfiles,
  scoreOf,
  sharedDocuments,
  sharedSentences,
  significanceTiers,
  tierLabel,
  whoLine,
  whyLines,
} from '../src/lib/connections.ts'
import type { TitleFinding } from '../src/lib/titles.ts'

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

const doc = (name: string, text: string, extraction: Record<string, unknown> = {}) =>
  ({
    file: { name },
    text,
    extraction: {
      people: [],
      organizations: [],
      places: [],
      dates: [],
      amounts: [],
      actionItems: [],
      relationships: [],
      facts: [],
      keyValues: [],
      chars: text.length,
      ocr: false,
      ...extraction,
    },
    facts: [],
    signals: [],
  }) as never

// A small case: one hub person in three documents, a company in three, a leaf in one.
const docs = [
  doc('a.txt', 'Marcus Webb of Northwind Traders met Dana Reed in Tulsa, Oklahoma on 2024-03-11.', {
    people: ['Marcus Webb', 'Dana Reed'],
    organizations: ['Northwind Traders'],
    places: ['Tulsa, Oklahoma'],
    relationships: [{ subject: 'Marcus Webb', predicate: 'works for', object: 'Northwind Traders' }],
  }),
  doc('b.txt', 'Marcus Webb signed for Northwind Traders. Tulsa, Oklahoma office.', {
    people: ['Marcus Webb'],
    organizations: ['Northwind Traders'],
    places: ['Tulsa, Oklahoma'],
    relationships: [{ subject: 'Northwind Traders', predicate: 'employs', object: 'Marcus Webb' }],
  }),
  doc('c.txt', 'Marcus Webb wrote to the Oklahoma Bar Association about Northwind Traders.', {
    people: ['Marcus Webb'],
    organizations: ['Northwind Traders', 'Oklahoma Bar Association'],
  }),
]

const finding = (name: string, title: string): TitleFinding =>
  ({
    id: `${name}|${title}`,
    name,
    key: name.toLowerCase(),
    title,
    docName: 'a.txt',
    quote: `${name}, ${title}`,
    source: 'scan',
    level: 1,
    at: '2026-12-14T00:00:00.000Z',
  }) as TitleFinding

const profiles = entityProfiles(docs, {
  findings: [finding('Marcus Webb', 'Purchasing Manager')],
  caseActors: ['Dana Reed'],
  caseFacts: ['Marcus Webb signed for Northwind Traders'],
})
const byName = new Map(profiles.map((profile) => [profile.name, profile]))

// 1. Who is who: names, kinds and how many documents name them.
checkTrue(`every entity is profiled (${profiles.length})`, profiles.length === 5)
check('a person is a person', byName.get('Marcus Webb')?.kind, 'person')
check('a company is an organization', byName.get('Northwind Traders')?.kind, 'organization')
check('a place is a place', byName.get('Tulsa, Oklahoma')?.kind, 'place')
check('documents are counted', byName.get('Marcus Webb')?.docs, 3)
check('a leaf entity is counted once', byName.get('Oklahoma Bar Association')?.docs, 1)

// 2. Connections and relationships.
checkTrue('connections list the other entities in the same documents', (byName.get('Marcus Webb')?.connections.length ?? 0) >= 3)
checkTrue('a connection is not listed twice', (() => {
  const list = byName.get('Marcus Webb')?.connections ?? []
  return new Set(list).size === list.length
})())
check('an entity is never its own connection', byName.get('Marcus Webb')?.connections.includes('Marcus Webb'), false)
check('relationships are counted from both sides', byName.get('Northwind Traders')?.relationships, { out: 1, in: 1 })
check('a person only a subject has no incoming', byName.get('Dana Reed')?.relationships.in, 0)

// 3. Titles and the case flag.
check('a title is carried on the profile', byName.get('Marcus Webb')?.titles, ['Purchasing Manager'])
check('a kept actor is on the case', byName.get('Dana Reed')?.onCase, true)
check('an entity named inside a kept fact is on the case', byName.get('Northwind Traders')?.onCase, true)
check('an unrelated entity is not on the case', byName.get('Tulsa, Oklahoma')?.onCase, false)

// 4. The score adds up and is capped — and can be explained.
const scored = scoreOf({ docs: 3, connections: 4, relationships: { out: 1, in: 1 }, onCase: false, titles: 1 })
check('the parts sum to the score', scored.breakdown.documents + scored.breakdown.connections + scored.breakdown.relationships + scored.breakdown.case, scored.score)
check('documents are capped', scoreOf({ docs: 99, connections: 0, relationships: { out: 0, in: 0 }, onCase: false, titles: 0 }).breakdown.documents, 40)
check('connections are capped', scoreOf({ docs: 0, connections: 99, relationships: { out: 0, in: 0 }, onCase: false, titles: 0 }).breakdown.connections, 30)
check('relationships are capped', scoreOf({ docs: 0, connections: 0, relationships: { out: 99, in: 99 }, onCase: false, titles: 0 }).breakdown.relationships, 15)
check('being on the case is the full case weight', scoreOf({ docs: 0, connections: 0, relationships: { out: 0, in: 0 }, onCase: true, titles: 0 }).breakdown.case, 15)
checkTrue('the score never exceeds 100', entityProfiles(docs).every((profile) => profile.score <= 100))
checkTrue('the profiles come back in score order', profiles.every((profile, i) => i === 0 || profiles[i - 1].score >= profile.score))
checkTrue('why-lines explain every part', whyLines(profiles[0]).length === 4 && whyLines(profiles[0])[0].includes('/40'))
checkTrue('the hub person outranks the leaf', (byName.get('Marcus Webb')?.score ?? 0) > (byName.get('Oklahoma Bar Association')?.score ?? 0))

// 5. The pyramid: apex first, everyone placed exactly once.
const tiers = significanceTiers(profiles)
checkTrue('the pyramid has bands', tiers.length >= 3)
check('the apex holds one entity', tiers[0].length, 1)
check('the apex is the highest scorer', tiers[0][0].name, profiles[0].name)
check('the second band holds two', tiers[1].length, 2)
checkTrue('every entity appears exactly once', tiers.flat().length === profiles.length)
checkTrue('the bands are in descending order', tiers.flat().every((profile, i) => i === 0 || tiers.flat()[i - 1].score >= profile.score))
checkTrue('band names say what they mean', /Apex/.test(tierLabel(0, tiers.length)) && /Base/.test(tierLabel(tiers.length - 1, tiers.length)))
check('an empty case has no pyramid', significanceTiers([]), [])

// 6. The matrix: symmetric, diagonal = own documents, capped at the limit.
const matrix = cooccurrence(docs, profiles, 12)
check('the matrix names the entities in rank order', matrix.names[0], profiles[0].name)
check('the matrix is square', matrix.cells.length, matrix.names.length)
checkTrue('the matrix is symmetric', matrix.cells.every((row, i) => row.every((value, j) => value === matrix.cells[j][i])))
check('the diagonal counts that entity’s own documents', matrix.cells[0][0], byName.get('Marcus Webb')?.docs)
const iMarcus = matrix.names.indexOf('Marcus Webb')
const iNorthwind = matrix.names.indexOf('Northwind Traders')
check('a shared cell counts the shared documents', matrix.cells[iMarcus][iNorthwind], 3)
check('the maximum cell is reported', matrix.max, 3)
check('the matrix can be limited', cooccurrence(docs, profiles, 3).names.length, 3)

// 7. The plain answers behind a cell.
check('shared documents are listed', sharedDocuments(docs, 'Marcus Webb', 'Northwind Traders'), ['a.txt', 'b.txt', 'c.txt'])
check('entities that never meet share nothing', sharedDocuments(docs, 'Dana Reed', 'Oklahoma Bar Association'), [])
check('only sentences naming both are found', sharedSentences(docs, 'Marcus Webb', 'Tulsa').length, 1)
checkTrue('the shared sentence is the one naming both', /Marcus Webb of Northwind Traders met Dana Reed in Tulsa/.test(sharedSentences(docs, 'Marcus Webb', 'Tulsa')[0].sentence))
check('a sentence naming only one of them is not returned', sharedSentences(docs, 'Dana Reed', 'Northwind Traders').length, 1)
checkTrue('a shared sentence names its document', sharedSentences(docs, 'Marcus Webb', 'Tulsa').every((hit) => Boolean(hit.docName)))
check('an unknown entity shares nothing', sharedSentences(docs, 'Nobody Here', 'Marcus Webb'), [])

// 8. The one-line description.
checkTrue('the who-line says what and how much', /person/.test(whoLine(byName.get('Marcus Webb')!)))
checkTrue('the who-line includes the title', /Purchasing Manager/.test(whoLine(byName.get('Marcus Webb')!)))

// 9. Options narrow the picture without dropping the underlying list.
check('people only', selectProfiles(profiles, { kind: 'person' }).map((profile) => profile.name).sort(), ['Dana Reed', 'Marcus Webb'])
check('places only', selectProfiles(profiles, { kind: 'place' }).map((profile) => profile.name), ['Tulsa, Oklahoma'])
check('on the case keeps the kept actor', selectProfiles(profiles, { scope: 'case' }).some((profile) => profile.name === 'Dana Reed'), true)
check('a name search finds the title too', selectProfiles(profiles, { query: 'purchasing' }).map((profile) => profile.name), ['Marcus Webb'])
check('name order starts with Dana', selectProfiles(profiles, { sort: 'name' })[0].name, 'Dana Reed')

const links = namedLinks(docs, [
  { name: 'Dana Reed', relationships: [{ target: 'Marcus Webb', type: 'Friend', kind: 'friend' }] },
])
checkTrue('a document verb is kept', links.some((link) => link.from === 'Marcus Webb' && link.verb === 'works for' && link.to === 'Northwind Traders' && link.where === 'a.txt'))
checkTrue('a wiki verb is kept', links.some((link) => link.from === 'Dana Reed' && link.to === 'Marcus Webb' && link.where === 'wiki'))
check('the same verb in the same place is not listed twice', links.filter((link) => link.verb === 'works for' && link.where === 'a.txt').length, 1)

check(
  'a named verb is used before a shared document',
  connectionPath(profiles, links, 'Marcus Webb', 'Northwind Traders')?.map((hop) => hop.verb),
  ['works for'],
)
check(
  'an indirect chain goes through the person they both meet',
  connectionPath(profiles, links, 'Dana Reed', 'Oklahoma Bar Association')?.map((hop) => hop.to),
  ['Marcus Webb', 'Oklahoma Bar Association'],
)
check('two names with no chain stay apart', connectionPath(profiles, [], 'Dana Reed', 'Nobody'), null)
check('a name is not a chain to itself', connectionPath(profiles, links, 'Marcus Webb', 'Marcus Webb'), null)

// 10. Nothing parsed means nothing invented.
check('an empty vault makes no profiles', entityProfiles([]), [])
check('an empty vault makes no matrix', cooccurrence([], [], 12).names, [])

console.log(failures === 0 ? '\nPASS: connections (who is who, significance pyramid, matrix)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
