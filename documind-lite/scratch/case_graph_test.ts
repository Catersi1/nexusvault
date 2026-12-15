import {
  caseStats,
  documentActors,
  documentFacts,
  evidenceFor,
} from '../src/lib/caseGraph.ts'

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

const docs = [
  doc('agreement.txt', 'Northwind Traders paid the Oklahoma Bar Association on 2024-03-11.', {
    facts: ['Northwind Traders paid the Oklahoma Bar Association', 'The agreement was signed in Tulsa'],
    keyValues: [{ key: 'Invoice Date', value: '2024-03-11' }],
    amounts: ['$1,200.00'],
    relationships: [{ subject: 'Northwind Traders', predicate: 'paid', object: 'Oklahoma Bar Association' }],
    people: ['Marcus Webb', 'Dana Reed'],
    organizations: ['Northwind Traders', 'Oklahoma Bar Association'],
    places: ['Tulsa, Oklahoma'],
  }),
  doc('followup.txt', 'Marcus Webb followed up about the Tulsa shipment.', {
    people: ['Marcus Webb'],
    places: ['Tulsa, Oklahoma'],
    facts: ['Northwind Traders paid the Oklahoma Bar Association'],
  }),
]

// 1. Facts come out of the parsed documents, not just out of a person's typing.
const facts = documentFacts(docs)
// Five unique items: two stated facts, a labelled value, an amount and a relationship. The same
// stated fact in the second document is the same fact, so it is stored once.
check('facts are found in the parsed documents', facts.length, 5)
check('every kind of parsed data is represented', [...new Set(facts.map((f) => f.kind))].sort(), [
  'amount',
  'key value',
  'relationship',
  'stated',
])
checkTrue('a stated fact is included', facts.some((fact) => /signed in Tulsa/.test(fact.text)))
checkTrue('a labelled value becomes a fact', facts.some((fact) => fact.text === 'Invoice Date: 2024-03-11'))
checkTrue('an amount becomes a fact', facts.some((fact) => fact.text === 'Amount: $1,200.00'))
checkTrue('a relationship becomes a fact', facts.some((fact) => /paid/.test(fact.text) && /Oklahoma Bar/.test(fact.text)))
checkTrue('every fact knows its document', facts.every((fact) => fact.docName === 'agreement.txt' || fact.docName === 'followup.txt'))
check('the same fact from two documents is stored once', facts.filter((fact) => /paid the Oklahoma Bar/.test(fact.text)).length, 1)
checkTrue('empty or tiny fragments are dropped', facts.every((fact) => fact.text.length >= 4))

// 2. Actors come from the extraction: people, organizations and places.
const actors = documentActors(docs)
checkTrue(`actors are found (${actors.length})`, actors.length === 5)
check('the most-mentioned actor comes first', actors[0].name, 'Marcus Webb')
check('an actor knows how many documents name it', actors.find((actor) => actor.name === 'Marcus Webb')?.docs, 2)
check('an organization is an actor', actors.find((actor) => actor.name === 'Northwind Traders')?.kind, 'organization')
check('a person is an actor', actors.find((actor) => actor.name === 'Dana Reed')?.kind, 'person')
check('a place is an actor', actors.find((actor) => /Tulsa/.test(actor.name))?.kind, 'place')
check('an actor mentioned once is counted once', actors.find((actor) => actor.name === 'Dana Reed')?.docs, 1)

// 3. Evidence search covers everything, not just the prose.
const hits = evidenceFor(docs, 'Oklahoma Bar Association')
checkTrue('the document text is searched', hits.some((hit) => hit.kind === 'text'))
checkTrue('a text hit carries an excerpt', hits.some((hit) => hit.kind === 'text' && (hit.excerpt ?? '').includes('Northwind')))
checkTrue('a relationship is searched', hits.some((hit) => hit.kind === 'relationship'))
checkTrue('an entity is searched', hits.some((hit) => hit.kind === 'entity'))
checkTrue('a stated fact is searched', hits.some((hit) => hit.kind === 'fact'))
check('an empty keyword finds nothing', evidenceFor(docs, '  '), [])
check('a keyword nobody mentions finds nothing', evidenceFor(docs, 'zzz-none'), [])
checkTrue('a key value is searched', evidenceFor(docs, 'Invoice Date').some((hit) => hit.kind === 'key value'))
checkTrue('an amount is searched', evidenceFor(docs, '1,200').some((hit) => hit.kind === 'amount'))
checkTrue('the number of hits is capped', evidenceFor(docs, 'a', 5).length <= 5)

// 4. The panel's numbers: kept by hand versus found in the documents.
const project = { caseLogic: { facts: ['A fact a person typed', 'Invoice Date: 2024-03-11'], actors: ['Marcus Webb', 'Someone Else'] } } as never
const stats = caseStats(project, docs)
check('documents are counted', stats.documents, 2)
check('kept facts are counted', stats.factsKept, 2)
check('found facts are counted', stats.factsFound, facts.length)
check('found actors are counted', stats.actorsFound, 5)
check('a found fact already kept is not offered again', stats.factsToKeep.some((fact) => fact.text === 'Invoice Date: 2024-03-11'), false)
check('an unkept found fact is offered', stats.factsToKeep.some((fact) => /signed in Tulsa/.test(fact.text)), true)
check('a found actor already kept is not offered again', stats.actorsToKeep.some((actor) => actor.name === 'Marcus Webb'), false)
check('an unkept found actor is offered', stats.actorsToKeep.some((actor) => actor.name === 'Dana Reed'), true)

// 5. A vault with nothing parsed yields nothing rather than noise.
check('an empty vault has no facts', documentFacts([]), [])
check('an empty vault has no actors', documentActors([]), [])
check('a document with no extraction still reports its kept facts', documentFacts([doc('x.txt', 'text')]).length, 0)

console.log(failures === 0 ? '\nPASS: case logic population (facts, actors, evidence from documents)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
