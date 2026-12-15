/**
 * Expansive research search. Every source here answers with CORS headers and needs no account, so
 * the app's own tab can call them directly — GDELT was tested and dropped (rate limits, no CORS),
 * DuckDuckGo's instant answers returned empty abstracts.
 */
export interface SearchHit {
  title: string
  snippet: string
  url: string
  /** Where it came from: 'wikipedia', 'openalex', 'crossref'. */
  source: string
  /** ISO or partial date, when the source gives one. */
  date?: string
  /** Extra lines the source knows (authors, journal, citations). */
  meta?: string
}

export type SearchSourceName =
  | 'wikipedia'
  | 'openalex'
  | 'crossref'
  | 'openlibrary'
  | 'internetarchive'
  | 'semanticscholar'
  | 'pubmed'
  | 'gleif'
  | 'secEdgar'
  | 'arxiv'
  | 'zenodo'
  | 'doaj'
  | 'europepmc'

export const SEARCH_SOURCES: { name: SearchSourceName; label: string; describe: string; twoStep?: boolean }[] = [
  { name: 'wikipedia', label: 'Wikipedia', describe: 'encyclopedia articles' },
  { name: 'openalex', label: 'OpenAlex', describe: 'scholarly works and authors' },
  { name: 'crossref', label: 'Crossref', describe: 'published papers with DOIs' },
  { name: 'openlibrary', label: 'Open Library', describe: 'books and editions, free and open' },
  { name: 'internetarchive', label: 'Internet Archive', describe: 'archived documents, media and texts' },
  { name: 'semanticscholar', label: 'Semantic Scholar', describe: 'papers with abstracts and citation counts' },
  { name: 'pubmed', label: 'PubMed', describe: 'biomedical literature (two calls: ids, then summaries)', twoStep: true },
  { name: 'gleif', label: 'GLEIF', describe: 'company legal-entity records, the LEI index' },
  { name: 'secEdgar', label: 'SEC EDGAR', describe: 'US company filings, full-text — read through the app server' },
  { name: 'arxiv', label: 'arXiv', describe: 'preprints in physics, maths and computing — through the app server' },
  { name: 'zenodo', label: 'Zenodo', describe: 'research datasets and the files stored with them' },
  { name: 'doaj', label: 'DOAJ', describe: 'open-access articles and their full-text links' },
  { name: 'europepmc', label: 'Europe PMC', describe: 'life-science papers, including open-access copies' },
]

const collapse = (value: string): string => value.replace(/\s+/g, ' ').trim()

const stripTags = (value: string): string =>
  collapse(
    value
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&amp;/gi, '&')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
      .replace(/<[^>]*>/g, ''),
  )

/** The address a search for this source goes to. Pure, so the URLs can be asserted in tests. */
export function buildSearchUrl(source: SearchSourceName, query: string): string {
  const q = encodeURIComponent(query.trim())
  if (source === 'wikipedia') {
    return `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${q}&format=json&origin=*&srlimit=10`
  }
  if (source === 'openalex') {
    // search= matches titles and abstracts; the mailto joins the polite pool rather than a shared one.
    return `https://api.openalex.org/works?search=${q}&per-page=10&mailto=documind@example.com`
  }
  if (source === 'openlibrary') {
    return `https://openlibrary.org/search.json?q=${q}&limit=10`
  }
  if (source === 'internetarchive') {
    return `https://archive.org/advancedsearch.php?q=${q}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=year&fl%5B%5D=mediatype&fl%5B%5D=creator&rows=10&output=json`
  }
  if (source === 'semanticscholar') {
    // The bulk endpoint is the one that answers without a key; the plain search endpoint rate-limits hard.
    return `https://api.semanticscholar.org/graph/v1/paper/search/bulk?query=${q}&fields=title,abstract,year,externalIds,citationCount,url,venue`
  }
  if (source === 'pubmed') {
    return `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${q}&retmode=json&retmax=10&sort=relevance`
  }
  if (source === 'gleif') {
    return `https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=${q}&page%5Bsize%5D=10`
  }
  // These two answer anonymous callers but send no CORS header, so they go through the app's own
  // allow-listed /api/fetch route rather than straight from the browser.
  if (source === 'secEdgar') {
    const upstream = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(`"${query.trim()}"`)}`
    return `/api/fetch?url=${encodeURIComponent(upstream)}`
  }
  if (source === 'arxiv') {
    const upstream = `https://export.arxiv.org/api/query?search_query=all:${q}&max_results=10&sortBy=relevance`
    return `/api/fetch?url=${encodeURIComponent(upstream)}`
  }
  if (source === 'zenodo') {
    return `https://zenodo.org/api/records?q=${q}&size=10`
  }
  if (source === 'doaj') {
    return `https://doaj.org/api/search/articles/${q}?pageSize=10`
  }
  if (source === 'europepmc') {
    return `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${q}&format=json&pageSize=10`
  }
  return `https://api.crossref.org/works?query=${q}&rows=10`
}

/** True when this source is reached through the app's own server rather than straight from the tab. */
export function isProxiedSource(source: SearchSourceName): boolean {
  return buildSearchUrl(source, 'x').startsWith('/api/fetch')
}

/** PubMed answers with ids only, so the summaries have to be asked for by id. */
export function buildPubMedSummaryUrl(ids: string[]): string {
  return `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(',')}&retmode=json`
}

/** OpenAlex sends an abstract as a word → positions map; this puts the sentence back together. */
export function reconstructAbstract(inverted: unknown, limit = 400): string {
  if (!inverted || typeof inverted !== 'object') return ''
  const slots: { word: string; position: number }[] = []
  for (const [word, positions] of Object.entries(inverted as Record<string, number[]>)) {
    if (!Array.isArray(positions)) continue
    for (const position of positions) {
      if (typeof position === 'number') slots.push({ word, position })
    }
  }
  slots.sort((a, b) => a.position - b.position)
  return collapse(slots.map((slot) => slot.word).join(' ')).slice(0, limit)
}

export function parseWikipediaSearch(data: unknown): SearchHit[] {
  const pages = (data as { query?: { search?: { title?: string; snippet?: string; pageid?: number }[] } })?.query
    ?.search
  if (!Array.isArray(pages)) return []
  return pages
    .map((page) => ({
      title: collapse(page.title ?? ''),
      snippet: stripTags(page.snippet ?? ''),
      url: page.pageid ? `https://en.wikipedia.org/?curid=${page.pageid}` : '',
      source: 'wikipedia' as const,
    }))
    .filter((hit) => hit.title && hit.url)
}

export function parseOpenAlexSearch(data: unknown): SearchHit[] {
  const results = (data as { results?: unknown[] })?.results
  if (!Array.isArray(results)) return []
  return results
    .map((raw) => {
      const work = raw as {
        title?: string
        display_name?: string
        doi?: string | null
        publication_date?: string
        publication_year?: number
        cited_by_count?: number
        abstract_inverted_index?: unknown
        primary_location?: { landing_page_url?: string | null; source?: { display_name?: string } | null }
        authorships?: { author?: { display_name?: string } }[]
        id?: string
      }
      const authors = (work.authorships ?? [])
        .map((entry) => entry.author?.display_name ?? '')
        .filter(Boolean)
        .slice(0, 4)
      const journal = work.primary_location?.source?.display_name
      const url = work.primary_location?.landing_page_url || (work.doi ? work.doi : '') || work.id || ''
      const meta = [
        authors.length ? authors.join(', ') : '',
        journal ?? '',
        typeof work.cited_by_count === 'number' ? `${work.cited_by_count} citations` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        title: collapse(work.title ?? work.display_name ?? ''),
        snippet: reconstructAbstract(work.abstract_inverted_index) || meta,
        url,
        source: 'openalex' as const,
        date: work.publication_date ?? (work.publication_year ? String(work.publication_year) : undefined),
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

export function parseCrossrefSearch(data: unknown): SearchHit[] {
  const items = (data as { message?: { items?: unknown[] } })?.message?.items
  if (!Array.isArray(items)) return []
  return items
    .map((raw) => {
      const item = raw as {
        title?: string[]
        author?: { given?: string; family?: string }[]
        DOI?: string
        URL?: string
        'container-title'?: string[]
        abstract?: string
        issued?: { 'date-parts'?: number[][] }
      }
      const authors = (item.author ?? [])
        .map((entry) => [entry.given, entry.family].filter(Boolean).join(' '))
        .filter(Boolean)
        .slice(0, 4)
      const parts = item.issued?.['date-parts']?.[0] ?? []
      const date = parts.length ? parts.map((part, index) => (index === 0 ? String(part) : String(part).padStart(2, '0'))).join('-') : undefined
      const journal = item['container-title']?.[0]
      const meta = [authors.length ? authors.join(', ') : '', journal ?? '', item.DOI ? `doi:${item.DOI}` : '']
        .filter(Boolean)
        .join(' · ')
      return {
        title: collapse((item.title ?? [])[0] ?? ''),
        snippet: stripTags(item.abstract ?? '') || meta,
        url: item.URL ?? (item.DOI ? `https://doi.org/${item.DOI}` : ''),
        source: 'crossref' as const,
        date,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** Open Library: books and editions. The work key is the stable address for a title. */
export function parseOpenLibrarySearch(data: unknown): SearchHit[] {
  const docs = (data as { docs?: unknown[] })?.docs
  if (!Array.isArray(docs)) return []
  return docs
    .map((raw) => {
      const book = raw as {
        key?: string
        title?: string
        author_name?: string[]
        first_publish_year?: number
        edition_count?: number
        subject?: string[]
      }
      const authors = (book.author_name ?? []).filter(Boolean).slice(0, 3)
      const meta = [
        authors.length ? authors.join(', ') : '',
        book.first_publish_year ? String(book.first_publish_year) : '',
        book.edition_count ? `${book.edition_count} edition(s)` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        title: collapse(book.title ?? ''),
        snippet: meta,
        url: book.key ? `https://openlibrary.org${book.key}` : '',
        source: 'openlibrary' as const,
        date: book.first_publish_year ? String(book.first_publish_year) : undefined,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** Internet Archive: archived texts, documents, audio and video. */
export function parseInternetArchiveSearch(data: unknown): SearchHit[] {
  const docs = (data as { response?: { docs?: unknown[] } })?.response?.docs
  if (!Array.isArray(docs)) return []
  return docs
    .map((raw) => {
      const item = raw as { identifier?: string; title?: string; year?: string | number; mediatype?: string; creator?: string | string[] }
      const creator = Array.isArray(item.creator) ? item.creator[0] : item.creator
      const meta = [creator ?? '', item.mediatype ?? '', item.year ? String(item.year) : ''].filter(Boolean).join(' · ')
      return {
        title: collapse(typeof item.title === 'string' ? item.title : item.identifier ?? ''),
        snippet: meta,
        url: item.identifier ? `https://archive.org/details/${item.identifier}` : '',
        source: 'internetarchive' as const,
        date: item.year ? String(item.year) : undefined,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** Semantic Scholar's bulk endpoint: papers with abstracts, citation counts and DOIs. */
export function parseSemanticScholarSearch(data: unknown): SearchHit[] {
  const rows = (data as { data?: unknown[] })?.data
  if (!Array.isArray(rows)) return []
  return rows
    .map((raw) => {
      const paper = raw as {
        title?: string
        abstract?: string
        year?: number
        citationCount?: number
        url?: string
        venue?: string
        externalIds?: { DOI?: string }
      }
      const doi = paper.externalIds?.DOI
      const meta = [
        paper.venue ?? '',
        paper.year ? String(paper.year) : '',
        typeof paper.citationCount === 'number' ? `${paper.citationCount} citation(s)` : '',
        doi ? `doi:${doi}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        title: collapse(paper.title ?? ''),
        snippet: collapse(paper.abstract ?? '') || meta,
        url: paper.url || (doi ? `https://doi.org/${doi}` : ''),
        source: 'semanticscholar' as const,
        date: paper.year ? String(paper.year) : undefined,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** PubMed step one: the ids matching the query. */
export function parsePubMedIds(data: unknown): string[] {
  const ids = (data as { esearchresult?: { idlist?: unknown[] } })?.esearchresult?.idlist
  if (!Array.isArray(ids)) return []
  return ids.map((id) => String(id)).filter(Boolean)
}

/** PubMed step two: the summaries for those ids, in the order they were asked for. */
export function parsePubMedSummaries(data: unknown, ids: string[]): SearchHit[] {
  const result = (data as { result?: Record<string, unknown> })?.result
  if (!result) return []
  const hits: SearchHit[] = []
  for (const id of ids) {
    const record = result[id] as
      | { title?: string; sortpubdate?: string; source?: string; authors?: { name?: string }[]; pubdate?: string }
      | undefined
    if (!record?.title) continue
    const authors = (record.authors ?? []).map((author) => author.name ?? '').filter(Boolean).slice(0, 3)
    const meta = [authors.join(', '), record.source ?? '', record.pubdate ?? ''].filter(Boolean).join(' · ')
    hits.push({
      title: collapse(record.title),
      snippet: meta,
      url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
      source: 'pubmed',
      date: record.sortpubdate?.slice(0, 10) ?? undefined,
      meta,
    })
  }
  return hits
}

/** GLEIF: the legal-entity records behind company names — the identity layer for organizations. */
export function parseGleifSearch(data: unknown): SearchHit[] {
  const rows = (data as { data?: unknown[] })?.data
  if (!Array.isArray(rows)) return []
  return rows
    .map((raw) => {
      const record = raw as {
        id?: string
        attributes?: {
          lei?: string
          entity?: {
            legalName?: { name?: string }
            legalAddress?: { addressLines?: string[]; city?: string; region?: string; country?: string }
            status?: string
          }
          registration?: { status?: string }
        }
      }
      const entity = record.attributes?.entity
      const name = entity?.legalName?.name ?? ''
      const address = entity?.legalAddress
      const where = address ? [address.addressLines?.[0], address.city, address.region, address.country].filter(Boolean).join(', ') : ''
      const meta = [where, entity?.status ?? '', record.attributes?.registration?.status ?? '', record.id ? `LEI ${record.id}` : '']
        .filter(Boolean)
        .join(' · ')
      return {
        title: collapse(name),
        snippet: meta,
        url: record.id ? `https://search.gleif.org/#/record/${record.id}` : '',
        source: 'gleif' as const,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** SEC EDGAR: full-text search over US company filings. The index id carries the filing address. */
export function parseEdgarSearch(data: unknown, query = ''): SearchHit[] {
  const rows = (data as { hits?: { hits?: unknown[] } })?.hits?.hits
  if (!Array.isArray(rows)) return []
  const fallback = `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(query)}`
  return rows
    .map((raw) => {
      const row = raw as {
        _id?: string
        _source?: {
          ciks?: string[]
          display_names?: string[]
          form?: string
          file_date?: string
          file_description?: string
          adsh?: string
          biz_locations?: string[]
        }
      }
      const source = row._source ?? {}
      const company = collapse((source.display_names?.[0] ?? '').replace(/\s*\(CIK[^)]*\)\s*$/, ''))
      const [adsh, file] = String(row._id ?? '').split(':')
      const cik = String(source.ciks?.[0] ?? '').replace(/^0+/, '')
      const accession = (source.adsh ?? adsh ?? '').replace(/-/g, '')
      const address = cik && accession && file ? `https://www.sec.gov/Archives/edgar/data/${cik}/${accession}/${file}` : fallback
      const meta = [
        source.form ?? '',
        source.file_date ? `filed ${source.file_date}` : '',
        source.file_description ?? '',
        source.biz_locations?.[0] ?? '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        title: [company || source.form || 'SEC filing', source.form].filter(Boolean).join(' — '),
        snippet: meta,
        url: address,
        source: 'secEdgar' as const,
        date: source.file_date,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** arXiv: an Atom feed of preprints. Parsed as text, so it works the same in the tab and in tests. */
export function parseArxivSearch(xml: string): SearchHit[] {
  if (typeof xml !== 'string' || !/<feed/.test(xml)) return []
  const between = (chunk: string, tag: string): string => {
    const match = chunk.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'))
    return match ? stripTags(match[1]) : ''
  }
  return xml
    .split(/<entry>/i)
    .slice(1)
    .map((entry) => {
      const id = between(entry, 'id').replace(/^http:/, 'https:')
      const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([^<]+)<\/name>/gi)].map((match) => match[1].trim())
      const published = between(entry, 'published')
      const meta = [
        authors.slice(0, 3).join(', '),
        between(entry, 'arxiv:primary_category') || '',
        published ? published.slice(0, 10) : '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        title: collapse(between(entry, 'title')),
        snippet: collapse(between(entry, 'summary')).slice(0, 400) || meta,
        url: id,
        source: 'arxiv' as const,
        date: published ? published.slice(0, 10) : undefined,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/** Zenodo: a dataset, and the files stored with it. The file link is the address when one exists. */
export function parseZenodoSearch(data: unknown): SearchHit[] {
  const rows = (data as { hits?: { hits?: unknown[] } })?.hits?.hits
  if (!Array.isArray(rows)) return []
  const hits: SearchHit[] = []
  for (const raw of rows) {
    const record = raw as {
      metadata?: {
        title?: string
        description?: string
        publication_date?: string
        creators?: { name?: string }[]
      }
      links?: { self_html?: string; doi?: string }
      doi_url?: string
      files?: { key?: string; size?: number; links?: { self?: string } }[]
    }
    const title = collapse(record.metadata?.title ?? '')
    if (!title) continue
    const page = record.links?.self_html || record.doi_url || record.links?.doi || ''
    const creators = (record.metadata?.creators ?? []).map((creator) => creator.name ?? '').filter(Boolean).slice(0, 3)
    const files = (record.files ?? []).filter((file) => file.links?.self || file.key)
    const description = stripTags(record.metadata?.description ?? '').slice(0, 400)
    const fileNote = files
      .slice(0, 4)
      .map((file) => file.key || 'file')
      .join(', ')
    const meta = [creators.join(', '), fileNote ? `files: ${fileNote}` : '', page && files[0]?.links?.self ? page : '']
      .filter(Boolean)
      .join(' · ')
    const primary = files[0]?.links?.self || page
    if (!primary) continue
    hits.push({
      title,
      snippet: description || meta,
      url: primary,
      source: 'zenodo',
      date: record.metadata?.publication_date,
      meta,
    })
    for (const file of files.slice(1, 3)) {
      if (!file.links?.self) continue
      hits.push({
        title: `${title} — ${file.key || 'file'}`,
        snippet: description || meta,
        url: file.links.self,
        source: 'zenodo',
        date: record.metadata?.publication_date,
        meta,
      })
    }
  }
  return hits
}

/** DOAJ: open-access articles. A full-text link is preferred over the DOI page. */
export function parseDoajSearch(data: unknown): SearchHit[] {
  const rows = (data as { results?: unknown[] })?.results
  if (!Array.isArray(rows)) return []
  const hits: SearchHit[] = []
  for (const raw of rows) {
      const article = (raw as { bibjson?: {
        title?: string
        abstract?: string
        year?: string | number
        author?: { name?: string }[]
        link?: { url?: string; type?: string; content_type?: string }[]
        identifier?: { id?: string; type?: string }[]
        journal?: { title?: string }
      } }).bibjson
      if (!article) continue
      const links = article.link ?? []
      const full = links.find((link) => /fulltext|pdf/i.test(`${link.type ?? ''} ${link.content_type ?? ''}`) && link.url)
      const doi = (article.identifier ?? []).find((id) => id.type === 'doi' && id.id)?.id
      const url = full?.url || (doi ? `https://doi.org/${doi}` : links.find((link) => link.url)?.url || '')
      const authors = (article.author ?? []).map((author) => author.name ?? '').filter(Boolean).slice(0, 3)
      const meta = [authors.join(', '), article.journal?.title ?? '', doi ? `doi:${doi}` : ''].filter(Boolean).join(' · ')
      const title = collapse(article.title ?? '')
      if (!title || !url) continue
      hits.push({
        title,
        snippet: stripTags(article.abstract ?? '').slice(0, 400) || meta,
        url,
        source: 'doaj',
        date: article.year ? String(article.year) : undefined,
        meta,
      })
  }
  return hits
}

/** Europe PMC: life-science papers. The article page is the stable address. */
export function parseEuropePmcSearch(data: unknown): SearchHit[] {
  const rows = (data as { resultList?: { result?: unknown[] } })?.resultList?.result
  if (!Array.isArray(rows)) return []
  return rows
    .map((raw) => {
      const paper = raw as {
        id?: string
        source?: string
        title?: string
        authorString?: string
        journalTitle?: string
        pubYear?: string
        doi?: string
        isOpenAccess?: string
        hasPDF?: string
      }
      const code = paper.source && paper.id ? `${paper.source}/${paper.id}` : ''
      const url = code ? `https://europepmc.org/article/${code}` : paper.doi ? `https://doi.org/${paper.doi}` : ''
      const meta = [
        paper.authorString ?? '',
        paper.journalTitle ?? '',
        paper.pubYear ?? '',
        paper.isOpenAccess === 'Y' ? 'open access' : '',
        paper.hasPDF === 'Y' ? 'PDF' : '',
        paper.doi ? `doi:${paper.doi}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        title: stripTags(paper.title ?? ''),
        snippet: meta,
        url,
        source: 'europepmc' as const,
        date: paper.pubYear,
        meta,
      }
    })
    .filter((hit) => hit.title && hit.url)
}

/**
 * A search box can itself be an address. An ftp:// query is a file to open. A mail address is shown
 * so it can be copied; nothing is sent, because SMTP is not a way to search files.
 */
export function queryAddressHit(query: string): SearchHit | null {
  const value = query.trim()
  if (/^ftps?:\/\//i.test(value)) {
    return {
      title: value.replace(/^ftps?:\/\//i, ''),
      snippet: 'FTP address from your search. Open it through this app; a browser cannot follow it.',
      url: value,
      source: 'ftp',
    }
  }
  const mail = value.replace(/^mailto:/i, '')
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
    return {
      title: mail,
      snippet: 'Mail address from your search. It can be copied. This app does not sign in to a mail server.',
      url: `mailto:${mail}`,
      source: 'mail',
    }
  }
  return null
}

/** The identity of a hit, so the same paper from two sources is one row. */
export function hitKey(hit: SearchHit): string {
  const url = hit.url
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/[#?].*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase()
  if (url) return url
  return hit.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

/**
 * Merge hits from every source: the same work found twice becomes one row that credits both, and
 * the freshest results come first so a new paper is not buried under an old article.
 */
export function mergeHits(hits: SearchHit[]): SearchHit[] {
  const byKey = new Map<string, SearchHit>()
  for (const hit of hits) {
    const key = hitKey(hit)
    if (!key) continue
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { ...hit })
      continue
    }
    byKey.set(key, {
      ...existing,
      // Keep the richer text, and record that more than one source found it.
      snippet: existing.snippet.length >= hit.snippet.length ? existing.snippet : hit.snippet,
      meta: existing.meta || hit.meta,
      date: existing.date ?? hit.date,
      source: existing.source === hit.source ? existing.source : `${existing.source}, ${hit.source}`,
    })
  }
  const rankDate = (hit: SearchHit): number => {
    if (!hit.date) return -1
    const parsed = Date.parse(hit.date.length === 4 ? `${hit.date}-01-01` : hit.date)
    return Number.isNaN(parsed) ? -1 : parsed
  }
  return [...byKey.values()]
    .map((hit, index) => ({ hit, index }))
    .sort((a, b) => rankDate(b.hit) - rankDate(a.hit) || a.index - b.index)
    .map((entry) => entry.hit)
}

/** How many hits came from each source, for the line above the results. */
export function hitsBySource(hits: SearchHit[]): { source: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const hit of hits) {
    for (const source of hit.source.split(',').map((s) => s.trim())) {
      counts.set(source, (counts.get(source) ?? 0) + 1)
    }  }
  return [...counts.entries()].map(([source, count]) => ({ source, count })).sort((a, b) => b.count - a.count)
}
