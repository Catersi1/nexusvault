import { readFileSync, existsSync } from 'node:fs'
import {
  browserReadyCount,
  catalogQuality,
  freshnessLabel,
  isBrowserReady,
  mergeCatalog,
  parseApisGuru,
  parsePublicApisMarkdown,
  sourceCounts,
} from '../src/lib/apiCatalog.ts'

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

// 1. The markdown list, exactly as the repository writes it.
const markdown = `## Index
### Animals
API | Description | Auth | HTTPS | CORS
|:---|:---|:---|:---|:---|
| [Cat Facts](https://catfact.ninja/) | Random cat facts | No | Yes | Yes |
| [Cats](https://docs.thecatapi.com/) | Pictures of cats from Tumblr | \`apiKey\` | Yes | No |
### Weather
| [Open-Meteo](https://open-meteo.com/) | Free weather forecast **API** | No | Yes | Yes |
| [Met Office](https://www.metoffice.gov.uk/) | UK weather | \`apiKey\` | No | Unknown |
`
const parsed = parsePublicApisMarkdown(markdown)
check('one entry per table row', parsed.length, 4)
check('the category comes from the heading', parsed[0].category, 'Animals')
check('a later heading switches the category', parsed[2].category, 'Weather')
check('the name is unwrapped from the link', parsed[0].name, 'Cat Facts')
check('the address is kept', parsed[0].url, 'https://catfact.ninja/')
check('the description is kept', parsed[1].description, 'Pictures of cats from Tumblr')
check('auth is read without backticks', parsed[1].auth, 'apiKey')
check('auth "No" is kept as written', parsed[0].auth, 'No')
check('https yes becomes true', parsed[0].https, true)
check('https no becomes false', parsed[3].https, false)
check('cors yes is read', parsed[0].cors, 'yes')
check('cors no is read', parsed[1].cors, 'no')
check('an unknown cors is not turned into a yes', parsed[3].cors, 'unknown')
checkTrue('bold text is stripped from descriptions', !/\*\*/.test(parsed[2].description))
check('the entry records its source', parsed[0].sources, ['public-apis'])

// 2. The OpenAPI directory.
const guru = {
  '1forge.com': { added: '2017-05-30T08:34:14.000Z', preferred: '0.0.1', versions: { '0.0.1': { info: { title: '1Forge', description: 'Forex data.' } } } },
  'local:connect': { preferred: 'v1', versions: { v1: { info: { title: '1Password Connect' } } } },
}
const guruEntries = parseApisGuru(guru)
check('each provider becomes an entry', guruEntries.length, 2)
check('the preferred version supplies the name', guruEntries[0].name, '1Forge')
check('the added date is kept', guruEntries[0].addedAt, '2017-05-30T08:34:14.000Z')
check('a real domain becomes a link', guruEntries[0].url, 'https://1forge.com')
check('a non-domain key gets no link', guruEntries[1].url, '')
check('a fallback title is used when the preferred version is missing', guruEntries[1].name, '1Password Connect')

// 3. Merging: the same API from two lists becomes one row that knows more.
const merged = mergeCatalog([
  ...parsePublicApisMarkdown('### Weather\n| [Open-Meteo](https://open-meteo.com/) | Weather forecast | No | Yes | Yes |\n'),
  ...parseApisGuru({ 'open-meteo.com': { preferred: 'v1', versions: { v1: { info: { title: 'Open-Meteo' } } } } }),
])
check('the same host merges into one entry', merged.length, 1)
check('both sources are recorded', merged[0].sources.sort(), ['apis.guru', 'public-apis'])
check('the real category wins over the generic one', merged[0].category, 'Weather')
check('the human description is kept', merged[0].description, 'Weather forecast')
check('the flags survive the merge', [merged[0].cors, merged[0].auth], ['yes', 'No'])
check('the added date survives the merge', merged[0].addedAt, undefined)

// 4. Quality and the browser-ready filter.
const ready = parsePublicApisMarkdown('### X\n| [Good](https://good.example) | d | No | Yes | Yes |\n| [Locked](https://locked.example) | d | `apiKey` | Yes | No |\n')
check('a CORS, key-free API is browser ready', isBrowserReady(ready[0]), true)
check('a keyed, no-CORS API is not', isBrowserReady(ready[1]), false)
checkTrue('a browser-ready API outranks a locked one', catalogQuality(ready[0]) > catalogQuality(ready[1]))
check('the browser-ready count is reported', browserReadyCount(ready), 1)
check('counts are grouped by source', sourceCounts(ready), [{ source: 'public-apis', count: 2 }])

// 5. Freshness wording.
const now = Date.parse('2026-12-14T00:00:00Z')
check('today reads as today', freshnessLabel('2026-12-14T09:00:00Z', now), 'updated today')
check('one day reads as yesterday', freshnessLabel('2026-12-13T00:00:00Z', now), 'updated yesterday')
check('a week reads in days', freshnessLabel('2026-12-07T00:00:00Z', now), 'updated 7 days ago')
check('a season reads in months', freshnessLabel('2026-09-14T00:00:00Z', now), 'updated about 3 months ago')
check('a missing date is admitted', freshnessLabel(undefined, now), 'freshness unknown')

// 6. The real list on disk, when it is there: the parser must handle live data, not just fixtures.
const live = '/tmp/pa.md'
if (existsSync(live)) {
  const entries = parsePublicApisMarkdown(readFileSync(live, 'utf8'))
  checkTrue(`the live public-apis file parses (${entries.length} entries)`, entries.length > 2000)
  checkTrue('live entries have categories', entries.every((entry) => entry.category))
  checkTrue('live entries have addresses', entries.every((entry) => /^https?:\/\//.test(entry.url)))
  const categories = new Set(entries.map((entry) => entry.category))
  checkTrue(`live categories are read (${categories.size})`, categories.size > 20)
  const readyLive = browserReadyCount(entries)
  checkTrue(`live browser-ready count is plausible (${readyLive})`, readyLive > 200)
  console.log(`   live: ${entries.length} entries, ${categories.size} categories, ${readyLive} browser-ready`)
} else {
  console.log('SKIP  live file /tmp/pa.md not present')
}

console.log(failures === 0 ? '\nPASS: api catalog (multi-source parse, merge, quality)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
