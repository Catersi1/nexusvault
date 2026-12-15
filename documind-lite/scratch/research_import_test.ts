import { heuristicExtract } from '../src/lib/heuristics.ts'
import { researchDocumentText, researchFileName } from '../src/lib/researchImport.ts'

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

const article = {
  title: 'Northwind Traders',
  url: 'https://en.wikipedia.org/?curid=12345',
  snippet:
    'Northwind Traders is a supplier based in Tulsa, Oklahoma. Marcus Webb, Purchasing Manager, signed the agreement on 2024-03-11 with the Oklahoma Bar Association.',
  body:
    'Northwind Traders is a supplier based in Tulsa, Oklahoma. Marcus Webb, Purchasing Manager, signed the agreement on 2024-03-11 with the Oklahoma Bar Association. Dana Reed reviewed it.',
  source: 'Wikipedia',
  fetchedAt: '2026-12-14T12:00:00.000Z',
}

// 1. The document text carries the title, the source, the link and the fetch date as labelled lines,
//    so the normal extractor picks them up the same way it does in an upload.
const text = researchDocumentText(article)
checkTrue('the title is a labelled line', text.startsWith('Research: Northwind Traders'))
checkTrue('the source is a labelled line', text.includes('Source: Wikipedia'))
checkTrue('the link is a labelled line', text.includes('Link: https://en.wikipedia.org/?curid=12345'))
checkTrue('the fetch date is a labelled line', text.includes('Retrieved: 2026-12-14'))
checkTrue('the body is included', text.includes('Oklahoma Bar Association'))

// 2. The snippet is used when the reader never fetched the full article.
const snippetOnly = researchDocumentText({ title: 'Tulsa', url: 'https://en.wikipedia.org/?curid=1', snippet: 'Tulsa is a city.' })
checkTrue('a snippet-only item still has text', snippetOnly.includes('Tulsa is a city.'))
checkTrue('a snippet-only item needs no body', !snippetOnly.includes('undefined'))

// 3. Parsing that text yields the things the user asked for: people, places, organizations and links.
const extraction = heuristicExtract(researchFileName(article), text, false)
checkTrue('people are found', extraction.people.length > 0)
checkTrue('places are found', extraction.places.some((place) => /Tulsa|Oklahoma/i.test(place)))
checkTrue('organizations are found', extraction.organizations.some((org) => /Northwind|Association|Bar/i.test(org)))
checkTrue('the source link is captured as a value', extraction.keyValues.some((kv) => kv.value.includes('en.wikipedia.org')))
checkTrue('the retrieval date is found', extraction.dates.some((date) => date.includes('2026-12-14')))
checkTrue('facts are derived from the document', extraction.facts.length > 0)

// 4. The file name is usable and short.
check('the file name is the title with .txt', researchFileName(article), 'Northwind Traders.txt')
checkTrue('a long title is trimmed', researchFileName({ title: 'x'.repeat(300), url: '', snippet: '' }).length <= 84)
checkTrue('slashes and colons are removed', !/[/:]/.test(researchFileName({ title: 'A/B: C', url: '', snippet: '' })))
check('an empty title still gets a name', researchFileName({ title: '', url: '', snippet: '' }), 'research.txt')

console.log(failures === 0 ? '\nPASS: research import (entities, links, dates)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
