import { readFileSync, existsSync } from 'node:fs'
import {
  buildSearchUrl,
  hitKey,
  hitsBySource,
  mergeHits,
  parseCrossrefSearch,
  parseOpenAlexSearch,
  parseWikipediaSearch,
  reconstructAbstract,
  type SearchHit,
} from '../src/lib/researchSearch.ts'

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

// 1. Every source builds a call the browser is allowed to make.
checkTrue('wikipedia url carries the query and origin', buildSearchUrl('wikipedia', 'ada lovelace').includes('srsearch=ada%20lovelace') && buildSearchUrl('wikipedia', 'x').includes('origin=*'))
checkTrue('openalex url carries the query', buildSearchUrl('openalex', 'a b').includes('search=a%20b'))
checkTrue('crossref url carries the query', buildSearchUrl('crossref', 'a b').includes('query=a%20b'))
checkTrue('openalex asks politely with a mailto', buildSearchUrl('openalex', 'x').includes('mailto='))
check('a query is url-encoded', buildSearchUrl('crossref', 'oklahoma & tax'), 'https://api.crossref.org/works?query=oklahoma%20%26%20tax&rows=10')

// 2. Wikipedia results.
const wiki = parseWikipediaSearch({
  query: {
    search: [
      { title: 'Tulsa', snippet: '<span class="searchmatch">Tulsa</span> is a city in Oklahoma', pageid: 12345 },
      { title: 'No id', snippet: 'no pageid here' },
    ],
  },
})
check('only rows with an address are kept', wiki.length, 1)
check('the article address is built from the page id', wiki[0].url, 'https://en.wikipedia.org/?curid=12345')
check('html is stripped from the snippet', wiki[0].snippet, 'Tulsa is a city in Oklahoma')
check('the source is labelled', wiki[0].source, 'wikipedia')

// 3. OpenAlex: the abstract arrives as a word→positions map.
check('an inverted index is rebuilt in order', reconstructAbstract({ world: [0], hello: [1], again: [2] }), 'world hello again')
check('missing abstracts become empty', reconstructAbstract(undefined), '')
check('a broken index does not throw', reconstructAbstract({ word: 'not-an-array' } as unknown), '')
checkTrue('a long abstract is capped', reconstructAbstract({ w: Array.from({ length: 400 }, (_, i) => i) }, 50).length <= 50)

const openalexFixture = 'scratch/fixtures/openalex.json'
if (existsSync(openalexFixture)) {
  const hits = parseOpenAlexSearch(JSON.parse(readFileSync(openalexFixture, 'utf8')))
  checkTrue(`the real OpenAlex response parses (${hits.length} hits)`, hits.length > 0)
  check('every hit is labelled openalex', hits.every((hit) => hit.source === 'openalex'), true)
  checkTrue('every hit has a title and an address', hits.every((hit) => hit.title && hit.url))
  checkTrue('the publication date is kept', hits.some((hit) => Boolean(hit.date)))
} else {
  console.log('SKIP  openalex fixture not present')
}

// 4. Crossref: authors, DOI and a date from date-parts.
const crossref = parseCrossrefSearch({
  message: {
    items: [
      {
        title: ['Oklahoma City Micronet'],
        author: [{ given: 'Chris', family: 'Fiebrich' }, { family: 'Illston' }],
        DOI: '10.15763/dbs.mesonet.okcmicro',
        URL: 'https://doi.org/10.15763/dbs.mesonet.okcmicro',
        'container-title': ['Oklahoma Mesonet'],
        issued: { 'date-parts': [[2008, 5, 1]] },
      },
      { title: ['No address'], DOI: undefined, URL: undefined },
    ],
  },
})
check('a row without an address is dropped', crossref.length, 1)
check('the title is read', crossref[0].title, 'Oklahoma City Micronet')
check('the date is assembled from date-parts', crossref[0].date, '2008-05-01')
checkTrue('authors are listed', crossref[0].meta?.includes('Chris Fiebrich'))
checkTrue('an author with only a family name still reads', crossref[0].meta?.includes('Illston'))
checkTrue('the journal is listed', crossref[0].meta?.includes('Oklahoma Mesonet'))
check('a DOI row gets a doi.org address', parseCrossrefSearch({ message: { items: [{ title: ['T'], DOI: '10.1/x' }] } })[0].url, 'https://doi.org/10.1/x')

// 5. Malformed answers must not throw.
check('null wikipedia', parseWikipediaSearch(null), [])
check('null openalex', parseOpenAlexSearch(null), [])
check('an empty object', parseCrossrefSearch({}), [])
check('a wrong-shaped array', parseWikipediaSearch({ query: { search: 'nope' } }), [])

// 6. Identity: the same work under two addresses is one row.
check('a query string is ignored for identity', hitKey({ title: 't', snippet: '', url: 'https://e.com/a?x=1', source: 's' }), hitKey({ title: 't', snippet: '', url: 'https://www.e.com/a/', source: 's' }))

const merged = mergeHits([
  { title: 'Oklahoma audit', snippet: 'short', url: 'https://e.com/x', source: 'wikipedia', date: '2021-01-01' },
  { title: 'Oklahoma audit', snippet: 'a much longer description of the same work', url: 'https://www.e.com/x/', source: 'crossref', date: '2021-01-01' },
  { title: 'Fresh paper', snippet: 'new', url: 'https://e.com/y', source: 'openalex', date: '2026-01-01' },
  { title: 'Undated note', snippet: 'old', url: 'https://e.com/z', source: 'wikipedia' },
])
check('the same work is merged into one row', merged.length, 3)
check('both sources are credited', merged.find((hit) => hit.url.includes('/x'))?.source, 'wikipedia, crossref')
check('the richer snippet is kept', merged.find((hit) => hit.url.includes('/x'))?.snippet, 'a much longer description of the same work')
check('the freshest result comes first', merged[0].title, 'Fresh paper')
check('an undated result goes last', merged[merged.length - 1].title, 'Undated note')
check('duplicate addresses do not double count', hitsBySource(merged).find((entry) => entry.source === 'wikipedia')?.count, 2)

console.log(failures === 0 ? '\nPASS: research search (all sources)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
