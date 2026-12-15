import {
  buildTitlePrompt,
  currentTitle,
  entitiesForTitles,
  evidenceFor,
  levelLabel,
  mergeFindings,
  parseTitleResponse,
  scanTitles,
  suggestTitlesFromArticle,
  titleWithDates,
  titlesByName,
  yearIn,
  type TitleFinding,
} from '../src/lib/titles.ts'
import { titleForPerson } from '../src/lib/people.ts'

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

const doc = (fileName: string, text: string, people: string[], organizations: string[] = []) =>
  ({
    file: { name: fileName },
    text,
    extraction: {
      people,
      organizations,
      places: [],
      dates: [],
      amounts: [],
      actionItems: [],
      relationships: [],
      facts: [],
      keyValues: [],
      chars: text.length,
      ocr: false,
    },
  }) as never

const docs = [
  doc(
    'agreement.txt',
    'Northwind Traders, a supplier in Tulsa, signed the deal. Marcus Webb, Purchasing Manager, signed for the company on 2024-03-11. Dana Reed was appointed Press Secretary in 2024.',
    ['Marcus Webb', 'Dana Reed'],
    ['Northwind Traders'],
  ),
  doc('record.txt', 'In 2021, Marcus Webb became Vice President of the Oklahoma Bar Association.', ['Marcus Webb'], [
    'Oklahoma Bar Association',
  ]),
]

// 1. The local scan, with no model at all.
const scanned = scanTitles(docs, ['Marcus Webb', 'Dana Reed', 'Northwind Traders'])
// Three real titles in the corpus; "Northwind Traders, a supplier" is a description, not a role.
check('the scan finds every title in the corpus', scanned.length, 3)
checkTrue('the appositive title is read', scanned.some((f) => f.name === 'Marcus Webb' && f.title === 'Purchasing Manager'))
checkTrue('the "became" title is read too', scanned.some((f) => f.name === 'Marcus Webb' && f.title === 'Vice President'))
checkTrue('a title after then named-an-appointment is read', scanned.some((f) => f.title === 'Press Secretary'))
check('the year becomes the start date', scanned.find((f) => f.title === 'Vice President')?.from, '2021')
check('an ISO date in the sentence is read as written', yearIn('signed on 2024-03-11.'), '2024-03-11')
check('a plain year is read', yearIn('appointed in 2019.'), '2019')
check('no date means no from', yearIn('no year here.'), undefined)

// 2. Evidence is never optional, and it actually contains the title.
checkTrue('every finding carries the sentence it came from', scanned.every((f) => f.quote.length > 10))
checkTrue('the quote contains the title', scanned.every((f) => f.quote.toLowerCase().includes(f.title.toLowerCase())))
checkTrue('a finding knows its document', scanned.every((f) => Boolean(f.docName)))
checkTrue('the scan is labelled as the scan', scanned.every((f) => f.source === 'scan'))

// 3. It does not invent entities, and it ignores non-role appositives.
checkTrue('a description is not a title', !scanned.some((f) => /supplier|Tulsa/i.test(f.title)))
const restricted = scanTitles(docs, ['Dana Reed'])
check('only the requested entity is reported', restricted.every((f) => f.name === 'Dana Reed'), true)

// 4. Which entities to spend model time on.
const ranked = entitiesForTitles(docs, 2)
check('the most-mentioned entity comes first', ranked[0].name, 'Marcus Webb')
check('the list is capped', ranked.length, 2)
check('an unmentioned entity is not listed', ranked.some((entry) => entry.name === 'Nobody Here'), false)

// 5. The evidence handed to the model is only what mentions the entity.
const evidence = evidenceFor(docs, 'Marcus Webb')
checkTrue('sentences mentioning the entity are collected', evidence.length >= 2)
checkTrue('each evidence line names its document', evidence.every((item) => Boolean(item.docName)))
checkTrue('evidence not mentioning the entity is excluded', evidence.every((item) => /marcus webb/i.test(item.sentence)))
check('an unknown entity has no evidence', evidenceFor(docs, 'Zzz Nobody'), [])

// 6. The prompt states the rules that keep this honest.
const prompt = buildTitlePrompt('Marcus Webb', evidence)
checkTrue('the prompt names the entity', prompt.includes('Marcus Webb'))
checkTrue('the prompt numbers the evidence', prompt.includes('[1]'))
checkTrue('the prompt forbids guessing', /Never guess/.test(prompt))
checkTrue('the prompt requires a quote', /"quote"/.test(prompt))
checkTrue('the prompt asks for past titles', /past/i.test(prompt))
checkTrue('the prompt demands JSON only', /JSON only/.test(prompt))

// 7. A model reply is only believed where the evidence supports it.
const good = parseTitleResponse(
  { titles: [
    { title: 'Purchasing Manager', quote: 'Marcus Webb, Purchasing Manager, signed for the company on 2024-03-11.', docName: 'agreement.txt' },
    { title: 'Chief Financial Officer', quote: 'Marcus Webb was appointed Chief Financial Officer.', docName: 'invented.txt' },
    { title: 'a friendly man', quote: 'Marcus Webb, Purchasing Manager, signed for the company on 2024-03-11.', docName: 'agreement.txt' },
  ] },
  { entity: 'Marcus Webb', evidence },
)
check('the supported title is kept', good.findings.map((f) => f.title), ['Purchasing Manager'])
check('the unsupported title is dropped', good.findings.some((f) => /Financial/i.test(f.title)), false)
check('a non-role is dropped even with a real quote', good.findings.some((f) => /friendly/i.test(f.title)), false)
check('the drops are counted, not hidden', good.dropped, 2)
check('the kept finding is labelled as the model’s', good.findings[0].source, 'ai')
check('a date range from the model is kept', parseTitleResponse(
  { titles: [{ title: 'Vice President', quote: 'Marcus Webb became Vice President of the Oklahoma Bar Association.', from: '2021', to: '2024', docName: 'record.txt' }] },
  { entity: 'Marcus Webb', evidence },
).findings[0].to, '2024')
check('a reply with no titles yields nothing', parseTitleResponse({ titles: [] }, { entity: 'x', evidence }).findings, [])
check('a malformed reply yields nothing', parseTitleResponse({ nope: true }, { entity: 'x', evidence }).findings, [])
check('a non-array titles field is ignored', parseTitleResponse({ titles: 'nope' }, { entity: 'x', evidence }).findings, [])

// 8. Merging and deciding what holds now.
const finding = (title: string, from?: string, to?: string): TitleFinding => ({
  id: `${title}|${from ?? ''}`,
  name: 'Marcus Webb',
  key: 'marcus webb',
  title,
  from,
  to,
  docName: 'agreement.txt',
  quote: `Marcus Webb, ${title}`,
  source: 'scan',
  at: '2026-12-14T00:00:00.000Z',
})
const merged = mergeFindings([], [finding('Purchasing Manager', '2024'), finding('Purchasing Manager', '2024'), finding('Vice President', '2021')])
check('the same finding twice is stored once', merged.length, 2)
check('an open title beats a closed one', currentTitle([finding('Vice President', '2021', '2024'), finding('Purchasing Manager', '2024')])?.title, 'Purchasing Manager')
check('the latest start wins among open titles', currentTitle([finding('Manager', '2022'), finding('Director', '2025')])?.title, 'Director')
check('an undated title still resolves', currentTitle([finding('Owner')])?.title, 'Owner')
check('no findings means no current title', currentTitle([]), undefined)
check('grouping keeps every title for the entity', titlesByName(merged).get('marcus webb')?.length, 2)

// 9. How a title reads with its dates.
check('an open-ended title reads with an open dash', titleWithDates(finding('Purchasing Manager', '2024')), 'Purchasing Manager (2024–)')
check('a closed title reads with both dates', titleWithDates(finding('Vice President', '2021', '2024')), 'Vice President (2021–2024)')
check('an undated title reads plainly', titleWithDates(finding('Owner')), 'Owner')

// 10. Levels: what a suggestion is allowed to do, and what beats what.
checkTrue('a title read from the documents is level 1', scanned.every((f) => f.level === 1))
check('a level reads plainly', levelLabel(0), 'suggested · not verified by AI or a person')
check('a verified reading reads plainly', levelLabel(1), 'read from your documents · not human-checked')
check('a confirmed title reads plainly', levelLabel(2), 'confirmed by a person')

const wikiExtract = `Ada Lovelace was an English mathematician. In 1833 Ada Lovelace became the Programmer of the Analytical Engine. Ada Lovelace, Countess of Lovelace, worked with Charles Babbage. Ada Lovelace received an honorary Doctor of Laws degree. Ada Lovelace was a candidate in the 1840 election.`
const suggested = suggestTitlesFromArticle({
  entity: 'Ada Lovelace',
  article: { title: 'Ada Lovelace', url: 'https://en.wikipedia.org/wiki/Ada_Lovelace', text: wikiExtract },
})
checkTrue('a suggestion is level 0', suggested.every((f) => f.level === 0))
checkTrue('a suggestion names its origin', suggested.every((f) => f.origin?.kind === 'wikipedia'))
check('the origin keeps the article and address', suggested[0].origin?.url, 'https://en.wikipedia.org/wiki/Ada_Lovelace')
check('the origin keeps the article title', suggested[0].origin?.title, 'Ada Lovelace')
checkTrue('a suggestion keeps the sentence it came from', suggested.every((f) => f.quote.length > 10))
check('the attached role is suggested', suggested.map((f) => f.title), ['Programmer'])
// The junk that a looser match produced: a degree, a qualifier, a contest.
check('a degree is not a title', suggested.some((f) => /Doctor/i.test(f.title)), false)
check('an election is not a title', suggested.some((f) => /candidate|election|major/i.test(f.title)), false)
checkTrue('a sentence about something else suggests nothing', !suggested.some((f) => /never built/i.test(f.quote)))
check('an empty article suggests nothing', suggestTitlesFromArticle({ entity: 'Ada Lovelace', article: { title: 'x', url: '', text: '' } }), [])
check('a role attached to somebody else is not suggested for this entity', suggestTitlesFromArticle({
  entity: 'Ada Lovelace',
  article: { title: 'Analytical Engine', url: 'https://en.wikipedia.org/wiki/Analytical_Engine', text: 'Charles Babbage, Engineer, designed the Analytical Engine. Ada Lovelace wrote the notes.' },
}).length, 0)

// A suggestion must never overwrite what a document or a person established.
const sameId = 'marcus webb|purchasing manager||agreement.txt'
const fromDoc = { ...finding('Purchasing Manager', '2024') }
const fromWiki = {
  ...finding('Purchasing Manager', '2024'),
  id: sameId,
  level: 0 as const,
  source: 'wikipedia' as const,
  origin: { kind: 'wikipedia' as const, title: 'Wikipedia', url: 'https://en.wikipedia.org' },
}
const docFinding = { ...fromDoc, id: sameId, level: 1 as const }
check('a suggestion does not replace a document reading', mergeFindings([docFinding], [fromWiki])[0].level, 1)
const confirmed = { ...fromDoc, id: sameId, level: 2 as const }
check('a person’s confirmation beats a document reading', mergeFindings([docFinding], [confirmed])[0].level, 2)
check('a suggestion alone is kept', mergeFindings([], [fromWiki])[0].level, 0)
check('a confirmed title is what holds now', currentTitle([fromWiki, docFinding, confirmed])?.level, 2)
check('a document reading beats a suggestion', currentTitle([fromWiki, docFinding])?.level, 1)
check('the suggestion is still listed underneath', mergeFindings([fromWiki], [fromWiki]).length, 1)

// A project with only findings still labels the person (nothing a human set).
const projectish = {
  wikis: [],
  peopleTitles: {},
  titleFindings: [docFinding],
} as never
check('a title found in the documents labels the person', titleForPerson(projectish, 'Marcus Webb'), 'Purchasing Manager (2024–)')

console.log(failures === 0 ? '\nPASS: automatic titles (scan + model, evidence-bound)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
