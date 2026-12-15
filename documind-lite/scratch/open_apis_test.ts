import {
  SEARCH_SOURCES,
  buildPubMedSummaryUrl,
  buildSearchUrl,
  isProxiedSource,
  parseEdgarSearch,
  parseArxivSearch,
  parseGleifSearch,
  parseInternetArchiveSearch,
  parseOpenLibrarySearch,
  parsePubMedIds,
  parsePubMedSummaries,
  parseSemanticScholarSearch,
  parseZenodoSearch,
  parseDoajSearch,
  parseEuropePmcSearch,
  queryAddressHit,
} from '../src/lib/researchSearch.ts'
import {
  OPEN_APIS,
  OPEN_APIS_CHECKED,
  accessLabel,
  browserUsableApis,
  keyNeededApis,
  proxyNeededApis,
  searchableApiCount,
} from '../src/lib/openApis.ts'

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

// ---------------------------------------------------------------------------
// The new sources are actually wired into the search.
// ---------------------------------------------------------------------------
const names = SEARCH_SOURCES.map((source) => source.name)
for (const expected of ['openlibrary', 'internetarchive', 'semanticscholar', 'pubmed', 'gleif'] as const) {
  checkTrue(`${expected} is a search source`, names.includes(expected))
}
checkTrue('every search source is described', SEARCH_SOURCES.every((source) => source.label.length > 0 && source.describe.length > 10))
checkTrue('only PubMed is marked as a two-call source', SEARCH_SOURCES.filter((s) => s.twoStep).map((s) => s.name).join() === 'pubmed')

// The URLs must carry the query and hit the right host.
checkTrue('Open Library URL carries the query', buildSearchUrl('openlibrary', 'oklahoma mesonet').includes('oklahoma%20mesonet'))
checkTrue('Internet Archive URL asks for JSON', /archive\.org\/advancedsearch\.php/.test(buildSearchUrl('internetarchive', 'x')) && buildSearchUrl('internetarchive', 'x').includes('output=json'))
checkTrue('Semantic Scholar uses the bulk endpoint that answers without a key', buildSearchUrl('semanticscholar', 'x').includes('/paper/search/bulk'))
checkTrue('PubMed asks for relevance ids as JSON', buildSearchUrl('pubmed', 'x').includes('esearch.fcgi') && buildSearchUrl('pubmed', 'x').includes('retmode=json'))
checkTrue('GLEIF filters on the legal name', buildSearchUrl('gleif', 'northwind').includes('filter%5Bentity.legalName%5D=northwind'))
check('the PubMed summary URL lists the ids', buildPubMedSummaryUrl(['1', '2']), 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=1,2&retmode=json')

// ---------------------------------------------------------------------------
// Parsers, against the shapes the live endpoints returned.
// ---------------------------------------------------------------------------
const library = parseOpenLibrarySearch({
  numFound: 22825,
  docs: [
    { key: '/works/OL123W', title: 'Oklahoma: A History', author_name: ['Alice Plum'], first_publish_year: 1907, edition_count: 5 },
    { key: '', title: 'No address', author_name: [] },
  ],
})
check('Open Library: hits with a real address are kept', library.length, 1)
check('Open Library: the title is read', library[0].title, 'Oklahoma: A History')
check('Open Library: the address is the work page', library[0].url, 'https://openlibrary.org/works/OL123W')
check('Open Library: the source is credited', library[0].source, 'openlibrary')
checkTrue('Open Library: author, year and editions are shown', /Alice Plum/.test(library[0].meta ?? '') && /1907/.test(library[0].meta ?? '') && /5 edition/.test(library[0].meta ?? ''))
check('Open Library: the year is the date', library[0].date, '1907')
check('Open Library: a malformed payload gives nothing', parseOpenLibrarySearch({}), [])

const archive = parseInternetArchiveSearch({
  responseHeader: { status: 0 },
  response: { docs: [{ identifier: 'oklahoma-history-1912', title: 'Oklahoma History', year: '1912', mediatype: 'texts', creator: 'Bob Vale' }] },
})
check('Internet Archive: the item is read', archive.length, 1)
check('Internet Archive: the address is the item page', archive[0].url, 'https://archive.org/details/oklahoma-history-1912')
checkTrue('Internet Archive: the media type is shown', /texts/.test(archive[0].meta ?? ''))
check('Internet Archive: an empty response gives nothing', parseInternetArchiveSearch({ response: {} }), [])

const scholar = parseSemanticScholarSearch({
  total: 49196,
  token: 'PCOKWVSKJJGM4',
  data: [
    { title: 'A Study of Tulsa', abstract: 'We examine Tulsa.', year: 2021, citationCount: 34, url: 'https://www.semanticscholar.org/paper/abc', venue: 'J. Urban Studies', externalIds: { DOI: '10.1/xyz' } },
    { title: 'No address at all', externalIds: {} },
  ],
})
check('Semantic Scholar: hits with an address are kept', scholar.length, 1)
check('Semantic Scholar: the abstract is the snippet', scholar[0].snippet, 'We examine Tulsa.')
check('Semantic Scholar: the paper URL is used', scholar[0].url, 'https://www.semanticscholar.org/paper/abc')
checkTrue('Semantic Scholar: citations and the journal are shown', /34 citation/.test(scholar[0].meta ?? '') && /J\. Urban Studies/.test(scholar[0].meta ?? ''))
check('Semantic Scholar: a paper with only a DOI links to the DOI', parseSemanticScholarSearch({ data: [{ title: 'Doi only', externalIds: { DOI: '10.5/abc' } }] })[0].url, 'https://doi.org/10.5/abc')

const ids = parsePubMedIds({ esearchresult: { idlist: ['34999209', '12345'] } })
check('PubMed: the ids are read', ids, ['34999209', '12345'])
check('PubMed: a payload with no ids gives none', parsePubMedIds({}), [])
const summaries = parsePubMedSummaries(
  {
    result: {
      uids: ['34999209'],
      '34999209': { title: 'Tulsa water quality', authors: [{ name: 'Cara Ng' }], source: 'Environ Sci', pubdate: '2022 Jan', sortpubdate: '2022-01-05 00:00' },
    },
  },
  ids,
)
check('PubMed: only the ids that have a summary come back', summaries.length, 1)
check('PubMed: the address is the PubMed record', summaries[0].url, 'https://pubmed.ncbi.nlm.nih.gov/34999209/')
check('PubMed: the date is normalised to a day', summaries[0].date, '2022-01-05')
checkTrue('PubMed: the author and journal are shown', /Cara Ng/.test(summaries[0].meta ?? '') && /Environ Sci/.test(summaries[0].meta ?? ''))

const gleif = parseGleifSearch({
  data: [
    {
      id: '529900T8BM49AURSDO55',
      attributes: {
        entity: {
          legalName: { name: 'NORTHWIND TRADERS INC.' },
          legalAddress: { addressLines: ['1 Main St'], city: 'Tulsa', region: 'OK', country: 'US' },
          status: 'ACTIVE',
        },
        registration: { status: 'ISSUED' },
      },
    },
    { id: '', attributes: {} },
  ],
})
check('GLEIF: records with an id are kept', gleif.length, 1)
check('GLEIF: the legal name is the title', gleif[0].title, 'NORTHWIND TRADERS INC.')
check('GLEIF: the address is the LEI record page', gleif[0].url, 'https://search.gleif.org/#/record/529900T8BM49AURSDO55')
checkTrue('GLEIF: the address and the LEI are shown', /Tulsa/.test(gleif[0].meta ?? '') && /529900T8BM49AURSDO55/.test(gleif[0].meta ?? ''))
checkTrue('GLEIF: the registration status is shown', /ISSUED/.test(gleif[0].meta ?? ''))
check('GLEIF: an empty payload gives nothing', parseGleifSearch({}), [])

// ---------------------------------------------------------------------------
// The two sources that need the app's own server, and the parser for each.
// ---------------------------------------------------------------------------
check('SEC EDGAR is marked as proxied', isProxiedSource('secEdgar'), true)
check('arXiv is marked as proxied', isProxiedSource('arxiv'), true)
check('Wikipedia is not proxied', isProxiedSource('wikipedia'), false)
checkTrue('the proxied URL points at the allow-listed route', buildSearchUrl('secEdgar', 'oklahoma').startsWith('/api/fetch?url='))
checkTrue('the proxied URL encodes an https upstream', (() => {
  const inner = decodeURIComponent(buildSearchUrl('arxiv', 'tulsa').replace('/api/fetch?url=', ''))
  return inner.startsWith('https://export.arxiv.org/') && inner.includes('tulsa')
})())
checkTrue('the EDGAR query is quoted so the phrase is matched as a phrase', decodeURIComponent(buildSearchUrl('secEdgar', 'oklahoma city')).includes('%22oklahoma%20city%22'))

// The EDGAR shape below is the one the live endpoint returned.
const edgar = parseEdgarSearch(
  {
    took: 668,
    hits: {
      total: { value: 10000, relation: 'gte' },
      hits: [
        {
          _id: '0001193125-04-042443:dex21.htm',
          _source: {
            ciks: ['0000895126'],
            display_names: ['CHESAPEAKE ENERGY CORP  (CHK, CHKEL)  (CIK 0000895126)'],
            form: '10-K',
            file_date: '2004-03-15',
            file_description: 'SUBSIDIARIES OF CHESAPEAKE',
            adsh: '0001193125-04-042443',
            biz_locations: ['Oklahoma City, OK'],
          },
        },
        { _id: 'no-colon-here', _source: {} },
      ],
    },
  },
  'oklahoma',
)
check('EDGAR: the filing is read', edgar.length, 2)
check('EDGAR: the company is the title, without the CIK noise', edgar[0].title, 'CHESAPEAKE ENERGY CORP (CHK, CHKEL) — 10-K')
check('EDGAR: the address is the filing document', edgar[0].url, 'https://www.sec.gov/Archives/edgar/data/895126/000119312504042443/dex21.htm')
check('EDGAR: the filing date is the date', edgar[0].date, '2004-03-15')
checkTrue('EDGAR: the form, description and location are shown', /10-K/.test(edgar[0].meta ?? '') && /SUBSIDIARIES/.test(edgar[0].meta ?? '') && /Oklahoma City/.test(edgar[0].meta ?? ''))
checkTrue('EDGAR: a filing with no address falls back to the search page', String(edgar[1]?.url ?? '').includes('sec.gov/edgar/search'))
check('EDGAR: an empty response gives nothing', parseEdgarSearch({}, 'x'), [])

// The arXiv shape below is the one the live endpoint returned.
const arxivXml = `<?xml version='1.0' encoding='UTF-8'?>
<feed xmlns:arxiv="http://arxiv.org/schemas/atom" xmlns="http://www.w3.org/2005/Atom">
  <opensearch:totalResults xmlns:opensearch="http://a9.com/-/spec/opensearch/1.1/">5</opensearch:totalResults>
  <entry>
    <id>http://arxiv.org/abs/1912.05507v3</id>
    <updated>2021-06-30T23:05:52Z</updated>
    <published>2019-12-11T18:00:00Z</published>
    <title>Automated Pipeline for EEG Artifact Reduction</title>
    <summary>We describe a pipeline for artefact reduction in Tulsa.</summary>
    <author><name>Cara Ng</name></author>
    <author><name>Bob Vale</name></author>
    <arxiv:primary_category term="eess.SP" />
  </entry>
</feed>`
const arxiv = parseArxivSearch(arxivXml)
check('arXiv: the entry is read', arxiv.length, 1)
check('arXiv: the title is unescaped and spaced', arxiv[0].title, 'Automated Pipeline for EEG Artifact Reduction')
check('arXiv: the abstract is the snippet', arxiv[0].snippet, 'We describe a pipeline for artefact reduction in Tulsa.')
check('arXiv: the address is https', arxiv[0].url, 'https://arxiv.org/abs/1912.05507v3')
check('arXiv: the published date is normalised', arxiv[0].date, '2019-12-11')
checkTrue('arXiv: the authors are listed', /Cara Ng/.test(arxiv[0].meta ?? ''))
check('arXiv: something that is not a feed gives nothing', parseArxivSearch('<html>nope</html>'), [])
check('arXiv: an empty string gives nothing', parseArxivSearch(''), [])

checkTrue('Zenodo is a search source', names.includes('zenodo'))
checkTrue('DOAJ is a search source', names.includes('doaj'))
checkTrue('Europe PMC is a search source', names.includes('europepmc'))
checkTrue('Zenodo asks the records API', buildSearchUrl('zenodo', 'climate data').includes('zenodo.org/api/records') && buildSearchUrl('zenodo', 'climate data').includes('climate%20data'))
checkTrue('DOAJ puts the query in the article search', buildSearchUrl('doaj', 'open access').includes('/search/articles/open%20access'))
checkTrue('Europe PMC asks for JSON', buildSearchUrl('europepmc', 'aspirin').includes('europepmc/webservices/rest/search') && buildSearchUrl('europepmc', 'aspirin').includes('format=json'))
check('Zenodo, DOAJ and Europe PMC are called from the tab', [isProxiedSource('zenodo'), isProxiedSource('doaj'), isProxiedSource('europepmc')], [false, false, false])

const zenodo = parseZenodoSearch({
  hits: {
    hits: [
      {
        metadata: {
          title: 'Climate sites',
          description: '<p>Files and a mirror at ftp://ftp.example.org/climate/. Write to ada@example.org.</p>',
          publication_date: '2024-05-01',
          creators: [{ name: 'Ada Lovelace' }],
        },
        links: { self_html: 'https://zenodo.org/records/10' },
        files: [
          { key: 'sites.json', size: 12, links: { self: 'https://zenodo.org/api/records/10/files/sites.json/content' } },
          { key: 'notes.csv', links: { self: 'https://zenodo.org/api/records/10/files/notes.csv/content' } },
        ],
      },
      { metadata: {} },
    ],
  },
})
check('Zenodo: the record and its extra file are kept', zenodo.length, 2)
check('Zenodo: the first address is the file', zenodo[0].url, 'https://zenodo.org/api/records/10/files/sites.json/content')
check('Zenodo: the description keeps the ftp and mail address', /ftp:\/\/ftp\.example\.org\/climate\//.test(zenodo[0].snippet) && /ada@example.org/.test(zenodo[0].snippet), true)
check('Zenodo: an empty payload gives nothing', parseZenodoSearch({}), [])

const doaj = parseDoajSearch({
  results: [
    {
      bibjson: {
        title: 'Herring decline',
        abstract: 'A paper.',
        year: 2021,
        author: [{ name: 'Daniel Boyce' }],
        journal: { title: 'Ecology' },
        identifier: [{ type: 'doi', id: '10.1002/ece3.8411' }],
        link: [{ content_type: 'HTML', type: 'fulltext', url: 'https://doi.org/10.1002/ece3.8411' }],
      },
    },
  ],
})
check('DOAJ: the full text is the address', doaj[0].url, 'https://doi.org/10.1002/ece3.8411')
check('DOAJ: the year is the date', doaj[0].date, '2021')
check('DOAJ: an empty payload gives nothing', parseDoajSearch({}), [])

const epmc = parseEuropePmcSearch({
  resultList: {
    result: [
      {
        id: '123',
        source: 'MED',
        title: '&lt;b&gt;Aspirin and sleep&lt;/b&gt;',
        authorString: 'Ng C',
        journalTitle: 'Sleep',
        pubYear: '2020',
        doi: '10.1/aspirin',
        isOpenAccess: 'Y',
        hasPDF: 'Y',
      },
    ],
  },
})
check('Europe PMC: the title is unescaped', epmc[0].title, 'Aspirin and sleep')
check('Europe PMC: the address is the article page', epmc[0].url, 'https://europepmc.org/article/MED/123')
checkTrue('Europe PMC: open access and PDF are named', /open access/.test(epmc[0].meta ?? '') && /PDF/.test(epmc[0].meta ?? ''))
check('Europe PMC: an empty payload gives nothing', parseEuropePmcSearch({}), [])

check('an ftp query is a file to open', queryAddressHit('ftp://ftp.gnu.org/gnu/')?.source, 'ftp')
check('a mail query is copied, not contacted', queryAddressHit('ada@example.org')?.url, 'mailto:ada@example.org')
check('a plain query is not an address', queryAddressHit('climate'), null)

// ---------------------------------------------------------------------------
// The registry of free and open APIs.
// ---------------------------------------------------------------------------
checkTrue('the registry records when it was checked', /^\d{4}-\d{2}-\d{2}$/.test(OPEN_APIS_CHECKED))
checkTrue(`the registry holds a real set of APIs (${OPEN_APIS.length})`, OPEN_APIS.length >= 20)
checkTrue('every entry is complete', OPEN_APIS.every((api) => api.name && api.what.length > 10 && /^https:\/\//.test(api.url) && api.licence.length > 2))
checkTrue('every entry carries the status it was seen at', OPEN_APIS.every((api) => typeof api.status === 'number' && api.status > 0))
checkTrue('no entry is listed twice', (() => {
  const seen = OPEN_APIS.map((api) => api.name)
  return new Set(seen).size === seen.length
})())
checkTrue('every browser-usable entry answered 200', browserUsableApis().every((api) => api.status === 200))
checkTrue('every proxied entry has no CORS but no key either', proxyNeededApis().every((api) => api.status === 200))
checkTrue('every key-required entry really refused us', keyNeededApis().every((api) => api.status === 401 || api.status === 429))
checkTrue(`most of the open sources need no key at all (${browserUsableApis().length})`, browserUsableApis().length >= 10)
checkTrue('the searchable sources are all browser-usable or proxied', searchableApiCount() >= 10)
checkTrue('the sources the search uses are marked in the registry', OPEN_APIS.filter((api) => api.inSearch).length === searchableApiCount())
checkTrue('SEC EDGAR is recorded as reachable through the app server', proxyNeededApis().some((api) => /SEC EDGAR/.test(api.name)))
checkTrue('SEC EDGAR is listed as part of the search', OPEN_APIS.find((api) => /SEC EDGAR/.test(api.name))?.inSearch === true)
checkTrue('arXiv is listed as part of the search', OPEN_APIS.find((api) => api.name === 'arXiv')?.inSearch === true)
checkTrue('GLEIF is recorded as usable in the tab', browserUsableApis().some((api) => api.name === 'GLEIF'))
check('the access label explains a browser source', accessLabel(browserUsableApis()[0]), 'no key · works in the tab')
check('the access label explains a keyed source', accessLabel(keyNeededApis()[0]), 'needs a free key')
checkTrue('nothing in the registry claims to need no key while also being keyed', OPEN_APIS.every((api) => (api.access === 'key') === (api.status === 401 || api.status === 429)))

console.log(failures === 0 ? '\nPASS: open APIs and the five new search sources' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
