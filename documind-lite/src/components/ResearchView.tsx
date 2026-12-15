import { useState, type FormEvent } from 'react'
import { downloadJson, downloadText, researchReport, uid } from '../lib/workspace'
import { copyText } from '../lib/share'
import type {
  ProjectState,
  ResearchResource,
  ResearchSignal,
  WorkspaceDoc,
  WorkspaceSettings,
} from '../types'
import {
  OPEN_APIS,
  OPEN_APIS_CHECKED,
  accessLabel,
  browserUsableApis,
  searchableApiCount,
} from '../lib/openApis'
import type { ResearchItem } from '../lib/researchImport'
import {
  buildSearchUrl,
  buildPubMedSummaryUrl,
  mergeHits,
  parseCrossrefSearch,
  parseOpenAlexSearch,
  parseWikipediaSearch,
  parseOpenLibrarySearch,
  parseInternetArchiveSearch,
  parseSemanticScholarSearch,
  parsePubMedIds,
  parsePubMedSummaries,
  parseGleifSearch,
  parseEdgarSearch,
  parseArxivSearch,
  parseZenodoSearch,
  parseDoajSearch,
  parseEuropePmcSearch,
  queryAddressHit,
  SEARCH_SOURCES,
  type SearchHit,
} from '../lib/researchSearch'
import {
  classifyUrl,
  findNonWebLinks,
  ftpProxyUrl,
  ftpTargetLabel,
  isFtpUrl,
  nonWebSummary,
  schemeNote,
} from '../lib/urlKind'
import {
  browserReadyCount,
  freshnessLabel,
  isBrowserReady,
  mergeCatalog,
  parseApisGuru,
  parsePublicApisMarkdown,
  sourceCounts,
  type CatalogEntry,
} from '../lib/apiCatalog'
import {
  filterResources,
  hostOf,
  isBlocked,
  isSaved,
  makeResource,
  removeResource,
  resourceCounts,
  setResourceList,
  statusOf,
  toggleBookmark,
  upsertResource,
  type ResourceFilter,
} from '../lib/researchResources'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
  /** Bring research text into the library, so the normal parse pipeline (and the wiki) handles it. */
  onImportResearch: (items: ResearchItem[]) => void
}

interface ApiEntry extends CatalogEntry {}

interface CatalogCache {
  fetchedAt: string
  entries: CatalogEntry[]
  metrics: { numAPIs?: number; numSpecs?: number; unreachable?: number; invalid?: number } | null
  freshness: string
}

const FALLBACK_APIS: CatalogEntry[] = [
  { name: 'Wikipedia Search', description: 'Public article search and snippets.', category: 'Reference', url: 'https://en.wikipedia.org/w/api.php', sources: ['built-in'], cors: 'yes', auth: 'No' },
  { name: 'OpenStreetMap Nominatim', description: 'Place geocoding, used by the Locations tab with rate limits.', category: 'Mapping', url: 'https://nominatim.openstreetmap.org/', sources: ['built-in'], cors: 'yes', auth: 'No' },
  { name: 'Crossref', description: 'DOI, title, and author metadata for scholarly work.', category: 'Scholarly', url: 'https://api.crossref.org/', sources: ['built-in'], cors: 'yes', auth: 'No' },
  { name: 'OpenAlex', description: 'Open scholarly indexes, works, and institutions.', category: 'Scholarly', url: 'https://api.openalex.org/', sources: ['built-in'], cors: 'yes', auth: 'No' },
  { name: 'Open-Meteo', description: 'Free weather forecast and historical weather, no key.', category: 'Weather', url: 'https://open-meteo.com/', sources: ['built-in'], cors: 'yes', auth: 'No' },
]

/** Where the catalog data comes from, freshest-first: two independent, actively maintained lists. */
const CATALOG_SOURCES = [
  {
    name: 'public-apis',
    url: 'https://raw.githubusercontent.com/public-apis/public-apis/master/README.md',
    kind: 'markdown' as const,
  },
  {
    name: 'apis.guru',
    url: 'https://api.apis.guru/v2/list.json',
    kind: 'guru' as const,
  },
]
const GURU_METRICS_URL = 'https://api.apis.guru/v2/metrics.json'
const GURU_REPO_URL = 'https://api.github.com/repos/APIs-guru/openapi-directory'
const CATALOG_CACHE_KEY = 'documind-api-catalog'
/** The lists change slowly; a week keeps it fresh without re-downloading 9 MB on every open. */
const CATALOG_TTL_MS = 7 * 24 * 60 * 60 * 1000
/** Rows drawn at once: the catalog is thousands of entries and this is a phone-first screen. */
const CATALOG_PAGE = 60

export function ResearchView({ project, setProject, onImportResearch }: Props) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchHit[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [lastQuery, setLastQuery] = useState('')
  /** Which search sources failed, so a silent half-answer is impossible. */
  const [sourceErrors, setSourceErrors] = useState<string[]>([])
  const [apis, setApis] = useState<CatalogEntry[]>(FALLBACK_APIS)
  const [apisLoaded, setApisLoaded] = useState(false)
  const [apisLoading, setApisLoading] = useState(false)
  const [apisError, setApisError] = useState('')
  const [apiQuery, setApiQuery] = useState('')
  const [apiCategory, setApiCategory] = useState('All')
  /** Only APIs this app's own tab can call: sends CORS headers and needs no account. */
  const [browserOnly, setBrowserOnly] = useState(false)
  /** How many catalog rows are drawn; the merged list runs to thousands on a phone screen. */
  const [shownApis, setShownApis] = useState(CATALOG_PAGE)
  /** What each source answered, so a dead list is visible rather than silent. */
  const [sourceNotes, setSourceNotes] = useState<string[]>([])
  const [catalogMeta, setCatalogMeta] = useState<CatalogCache['metrics']>(null)
  const [freshness, setFreshness] = useState('')
  const [fetchedAt, setFetchedAt] = useState('')
  /** The in-app reader: which result is open, its fetched text, and its state. */
  const [readerResult, setReaderResult] = useState<{ title: string; snippet: string; url: string } | null>(null)
  const [readerText, setReaderText] = useState('')
  const [readerError, setReaderError] = useState('')
  const [readerLoading, setReaderLoading] = useState(false)
  /** The user's own resource list: add, delete, bookmark, and the green/block lists. */
  const [resourceFilter, setResourceFilter] = useState<ResourceFilter>('all')
  const [resourceQuery, setResourceQuery] = useState('')
  const [newResourceName, setNewResourceName] = useState('')
  const [newResourceUrl, setNewResourceUrl] = useState('')

  const resources = project.researchResources
  const counts = resourceCounts(resources)
  const visibleResources = filterResources(resources, resourceFilter, resourceQuery)

  const updateResources = (next: ResearchResource[]) =>
    setProject((prev) => ({ ...prev, researchResources: next }))

  const addResource = (event: FormEvent) => {
    event.preventDefault()
    const url = newResourceUrl.trim()
    if (!url) return
    updateResources(upsertResource(resources, makeResource(uid(), { name: newResourceName, url })))
    setNewResourceName('')
    setNewResourceUrl('')
  }

  const stamp = () => new Date().toISOString()

  /** Save a catalog entry straight on to a list (green or block), or just bookmark it. */
  const saveApi = (api: ApiEntry, target: 'green' | 'block' | null) => {
    const host = hostOf(api.url)
    const existing = host ? resources.find((item) => hostOf(item.url) === host) : undefined
    const id = existing?.id ?? uid()
    const saved = upsertResource(
      resources,
      makeResource(id, {
        name: api.name,
        url: api.url,
        description: api.description,
        category: api.category,
      }),
    )
    updateResources(target ? setResourceList(saved, id, target) : saved)
  }

  /** Bring a saved resource into the library so the normal pipeline parses it. */
  const importResource = (resource: ResearchResource) =>
    importOne({
      title: resource.name,
      url: resource.url,
      snippet: resource.description ?? `Saved research resource: ${resource.name}`,
      source: resource.category ? `Resource · ${resource.category}` : 'Saved resource',
    })

  const importOne = (item: {
    title: string
    url: string
    snippet: string
    source?: string
    body?: string
  }) => onImportResearch([{ ...item, fetchedAt: stamp() }])

  const importAll = (
    rows: { title: string; url: string; snippet: string; source?: string; body?: string }[],
  ) => onImportResearch(rows.map((row) => ({ ...row, fetchedAt: stamp() })))

  const categories = Array.from(new Set(apis.map((api) => api.category))).sort()
  const filteredApis = apis.filter((api) => {
    if (browserOnly && !isBrowserReady(api)) return false
    const matchesCategory = apiCategory === 'All' || api.category === apiCategory
    const haystack = `${api.name} ${api.description} ${api.category} ${api.sources.join(' ')}`.toLowerCase()
    return matchesCategory && haystack.includes(apiQuery.trim().toLowerCase())
  })

  const visibleResults = results.filter((result) => !isBlocked(resources, result.url))
  const hiddenResults = results.length - visibleResults.length
  const catalogApis = filteredApis.slice(0, shownApis).filter((api) => !isBlocked(resources, api.url))
  const blockedApis = apis.filter((api) => isBlocked(resources, api.url)).length
  /** FTP and other non-web sources the app discovered inside the text it fetched. */
  const discovered = findNonWebLinks(readerText)
  const catalogHits = visibleResults.filter((hit) => hit.source === 'api catalog').length

  const readCache = (): CatalogCache | null => {
    try {
      const raw = localStorage.getItem(CATALOG_CACHE_KEY)
      if (!raw) return null
      const parsed = JSON.parse(raw) as CatalogCache
      if (!Array.isArray(parsed.entries) || parsed.entries.length === 0) return null
      const age = Date.now() - Date.parse(parsed.fetchedAt)
      if (Number.isNaN(age) || age > CATALOG_TTL_MS) return null
      return parsed
    } catch {
      return null
    }
  }

  /**
   * Fetch every catalog at once and merge them. One list being down must not empty the panel, so the
   * sources are settled independently and whichever answered fills the rows.
   */
  const loadApis = async (force = false) => {
    if (apisLoading) return
    if (apisLoaded && !force) return
    if (!force) {
      const cached = readCache()
      if (cached) {
        setApis(cached.entries)
        setCatalogMeta(cached.metrics)
        setFreshness(cached.freshness)
        setFetchedAt(cached.fetchedAt)
        setApisError('')
        setApisLoaded(true)
        return
      }
    }
    setApisLoading(true)
    setSourceNotes([])
    const notes: string[] = []
    const results = await Promise.allSettled(
      CATALOG_SOURCES.map(async (source) => {
        const res = await fetch(source.url, { cache: force ? 'reload' : 'default' })
        if (!res.ok) throw new Error(`${res.status}`)
        const body = await res.text()
        const entries =
          source.kind === 'markdown' ? parsePublicApisMarkdown(body, source.name) : parseApisGuru(JSON.parse(body), source.name)
        notes.push(`${source.name}: ${entries.length}`)
        return entries
      }),
    )
    const lists: CatalogEntry[] = []
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') lists.push(...result.value)
      else notes.push(`${CATALOG_SOURCES[index].name}: failed (${result.reason?.message ?? 'no answer'})`)
    })

    // Quality metadata: totals and the spec counts say how fresh and how sound the directory is.
    let metrics: CatalogCache['metrics'] = null
    let freshness = ''
    const [metricsResult, repoResult] = await Promise.allSettled([
      fetch(GURU_METRICS_URL, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch(GURU_REPO_URL, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
    if (metricsResult.status === 'fulfilled' && metricsResult.value) {
      metrics = metricsResult.value as CatalogCache['metrics']
    }
    if (repoResult.status === 'fulfilled' && repoResult.value) {
      const pushed = (repoResult.value as { pushed_at?: string }).pushed_at
      if (pushed) freshness = freshnessLabel(pushed)
    }

    const merged = mergeCatalog(lists)
    if (merged.length > 0) {
      setApis(merged)
      setCatalogMeta(metrics)
      setFreshness(freshness)
      const at = new Date().toISOString()
      setFetchedAt(at)
      setApisError('')
      try {
        localStorage.setItem(
          CATALOG_CACHE_KEY,
          JSON.stringify({ fetchedAt: at, entries: merged, metrics, freshness } satisfies CatalogCache),
        )
      } catch {
        // A full browser store is not a reason to lose the list already in memory.
      }
    } else {
      setApisError('No catalog answered; showing the built-in list.')
    }
    setSourceNotes(notes)
    setApisLoading(false)
    setApisLoaded(true)
  }

  /**
   * The in-app reader: the research list used to only open external tabs, which do nothing inside an
   * installed app. Wikipedia's own API allows cross-origin reads, so the article text is fetched and
   * shown here.
   */
  const openInside = async (result: { title: string; snippet: string; url: string }) => {
    setReaderResult(result)
    setReaderText('')
    setReaderError('')
    setReaderLoading(true)
    try {
      const title = result.title.replace(/^.*?:\s*/, '')
      const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&origin=*&titles=${encodeURIComponent(title)}`
      const res = await fetch(url)
      if (!res.ok) throw new Error(`Wikipedia returned ${res.status}`)
      const data = (await res.json()) as {
        query?: { pages?: Record<string, { extract?: string }> }
      }
      const page = Object.values(data.query?.pages ?? {})[0]
      const text = (page?.extract ?? '').replace(/\n{3,}/g, '\n\n').trim()
      if (text) setReaderText(text.slice(0, 6000))
      else setReaderError('No article text came back — the snippet below is what the search returned.')
    } catch (e) {
      setReaderError(
        `${e instanceof Error ? e.message : 'Could not read the page'} — use “Open on the web” below.`,
      )
    } finally {
      setReaderLoading(false)
    }
  }

  const updateSignals = (signals: ResearchSignal[]) => {
    setProject((prev) => ({ ...prev, researchSignals: signals, updatedAt: new Date().toISOString() }))
  }

  /**
   * Search across everything the app knows: the merged API catalog (instantly, it is already here)
   * and every web source that answers with CORS. One source failing must not hide the others, so
   * they are settled independently and the failures are named.
   */
  const search = async (e?: FormEvent) => {
    e?.preventDefault()
    const needle = query.trim()
    if (!needle) return
    setLoading(true)
    setError('')
    setSourceErrors([])

    // The catalog is local and instant: an API that matches should appear even if the network is down.
    const fromCatalog: SearchHit[] = apis
      .filter((api) => {
        const haystack = `${api.name} ${api.description} ${api.category}`.toLowerCase()
        return haystack.includes(needle.toLowerCase())
      })
      .slice(0, 12)
      .map((api) => ({
        title: api.name,
        snippet: api.description,
        url: api.url,
        source: 'api catalog',
        meta: [api.auth ? `auth: ${api.auth}` : '', api.cors ? `cors: ${api.cors}` : '', api.sources.join(', ')]
          .filter(Boolean)
          .join(' · '),
      }))

    const remote = await Promise.allSettled(
      SEARCH_SOURCES.map(async (source) => {
        // PubMed answers with ids only, so its summaries are a second call.
        if (source.name === 'pubmed') {
          const res = await fetch(buildSearchUrl(source.name, needle), { signal: AbortSignal.timeout(20_000) })
          if (!res.ok) throw new Error(`${source.label} returned ${res.status}`)
          const ids = parsePubMedIds(await res.json())
          if (ids.length === 0) return []
          const summary = await fetch(buildPubMedSummaryUrl(ids.slice(0, 10)), { signal: AbortSignal.timeout(20_000) })
          if (!summary.ok) throw new Error(`${source.label} summaries returned ${summary.status}`)
          return parsePubMedSummaries(await summary.json(), ids.slice(0, 10))
        }
        const res = await fetch(buildSearchUrl(source.name, needle), { signal: AbortSignal.timeout(20_000) })
        if (!res.ok) throw new Error(`${source.label} returned ${res.status}`)
        // arXiv answers with Atom XML, not JSON.
        if (source.name === 'arxiv') return parseArxivSearch(await res.text())
        const data: unknown = await res.json()
        if (source.name === 'wikipedia') return parseWikipediaSearch(data)
        if (source.name === 'openalex') return parseOpenAlexSearch(data)
        if (source.name === 'openlibrary') return parseOpenLibrarySearch(data)
        if (source.name === 'internetarchive') return parseInternetArchiveSearch(data)
        if (source.name === 'semanticscholar') return parseSemanticScholarSearch(data)
        if (source.name === 'gleif') return parseGleifSearch(data)
        if (source.name === 'secEdgar') return parseEdgarSearch(data, needle)
        if (source.name === 'zenodo') return parseZenodoSearch(data)
        if (source.name === 'doaj') return parseDoajSearch(data)
        if (source.name === 'europepmc') return parseEuropePmcSearch(data)
        return parseCrossrefSearch(data)
      }),
    )

    const direct = queryAddressHit(needle)
    const hits: SearchHit[] = [...(direct ? [direct] : []), ...fromCatalog]
    const problems: string[] = []
    remote.forEach((result, index) => {
      if (result.status === 'fulfilled') hits.push(...result.value)
      else problems.push(`${SEARCH_SOURCES[index].label}: ${result.reason?.message ?? 'no answer'}`)
    })
    if (!apisLoaded && apis.length <= FALLBACK_APIS.length) {
      problems.push('API catalog: open the catalog below to search all 4,000+ APIs')
    }

    const merged = mergeHits(hits)
    setResults(merged)
    setSourceErrors(problems)
    setLastQuery(needle)
    if (merged.length === 0) setError('Nothing answered for that query.')
    setLoading(false)
  }

  /**
   * Open an FTP source through the app's own server: no browser can follow ftp:// any more, so the
   * local helper reads it and the text lands in the reader, where it can be imported and parsed.
   */
  const openFtp = async (url: string) => {
    setReaderResult({ title: ftpTargetLabel(url), snippet: schemeNote(url), url })
    setReaderText('')
    setReaderError('')
    setReaderLoading(true)
    try {
      const res = await fetch(ftpProxyUrl(url))
      const body = await res.text()
      if (!res.ok) throw new Error(body.trim() || `The local helper answered ${res.status}`)
      setReaderText(body)
    } catch (e) {
      setReaderError(
        `${e instanceof Error ? e.message : 'Could not read that FTP source'}. The helper only works when the app's own server is running (npm start).`,
      )
    } finally {
      setReaderLoading(false)
    }
  }

  const clip = (result: { title: string; snippet: string; url: string }) => {
    if (project.researchSignals.some((s) => s.url === result.url)) return
    updateSignals([
      ...project.researchSignals,
      {
        id: uid(),
        title: result.title,
        url: result.url,
        snippet: result.snippet.slice(0, 1000),
        timestamp: new Date().toISOString(),
        source: 'Wikipedia',
      },
    ])
  }

  const clipAll = () => {
    const existing = new Set(project.researchSignals.map((s) => s.url))
    const additions = results
      .filter((r) => !existing.has(r.url))
      .map((r) => ({
        id: uid(),
        title: r.title,
        url: r.url,
        snippet: r.snippet.slice(0, 1000),
        timestamp: new Date().toISOString(),
        source: 'Wikipedia',
      }))
    if (additions.length > 0) updateSignals([...project.researchSignals, ...additions])
  }

  /**
   * Show an API entry inside the app. Catalog keys are not always real domains (`local:connect`),
   * and a Docs link to one of those either navigates nowhere useful or replaces the app window in
   * an installed app — so the entry itself is read in-panel and the external link is optional.
   */
  const openApiInside = (api: ApiEntry) => {
    setReaderResult({ title: api.name, snippet: api.description, url: api.url })
    const flags = [
      api.auth ? `Auth: ${api.auth}` : '',
      api.https === undefined ? '' : `HTTPS: ${api.https ? 'yes' : 'no'}`,
      api.cors ? `CORS: ${api.cors}` : '',
      api.sources.length ? `Listed by: ${api.sources.join(', ')}` : '',
    ].filter(Boolean)
    setReaderText([api.name, api.description, flags.join(' · ')].filter(Boolean).join('\n\n'))
    setReaderError(
      api.url
        ? ''
        : 'This catalog entry has no usable docs address — the description above is all it provides.',
    )
    setReaderLoading(false)
  }

  const removeSignal = (id: string) => updateSignals(project.researchSignals.filter((s) => s.id !== id))

  const exportReport = () => {
    downloadJson('documind-research.json', {
      generatedAt: new Date().toISOString(),
      query: lastQuery,
      results,
      signals: project.researchSignals,
      apiDirectory: apis,
    })
  }

  /** The readable intelligence report: hypothesis, facts, actors, entities, signals, bounties. */
  const exportIntelReport = () => {
    downloadText('documind-intel-report.txt', researchReport(project))
  }

  return (
    <div className="workspace-page">
      <div className="card research-card">
        <div className="card-head">
          <div>
            <h4>Web Research</h4>
            <span className="muted tiny">
              {project.researchSignals.length} clipped signal{project.researchSignals.length === 1 ? '' : 's'} · public
              lookups only
            </span>
          </div>
          <div className="row">
            <button className="btn small ghost" onClick={exportReport}>
              Export report
            </button>
            <button
              className="btn small ghost"
              onClick={exportIntelReport}
              title="Readable intelligence report: case hypothesis, facts, actors, entities, signals and bounties"
            >
              Intel report (.txt)
            </button>
          </div>
        </div>

        <div className="online-note">
          <b>Online opt-in.</b> This tab searches open sources for pages, papers, datasets and files. Document text and
          vault data are not uploaded. An ftp:// address is read through this app. A mail address is copied, not
          contacted — this app does not sign in to a mail server.
        </div>

        <form className="search-form" onSubmit={(e) => void search(e)}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Research search"
            placeholder="Search pages, papers, files, or paste an ftp:// or mail address…"
          />
          <button className="btn" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        {error && <div className="banner">{error}</div>}

        <details className="open-apis">
          <summary>
            Free &amp; open sources, verified {OPEN_APIS_CHECKED}{' '}
            <span className="muted tiny">
              · {OPEN_APIS.length} checked · {searchableApiCount()} searched above · {browserUsableApis().length} need no
              key at all
            </span>
          </summary>
          <p className="muted tiny">
            Each of these was called from this machine and its answer recorded, rather than copied from a directory.
            “No key · works in the tab” means the Research search can query it directly; “via the app server” means it
            answers but sends no CORS header, so it is fetched through your own server; “needs a free key” is a genuine
            account requirement. Status is the HTTP code seen at that check.
          </p>
          <ul className="settings-list">
            {OPEN_APIS.map((api) => (
              <li key={api.name}>
                <span>
                  <b>{api.name}</b> <span className="muted tiny">· {api.what}</span>
                  <br />
                  <span className="muted tiny break">
                    {accessLabel(api)} · status {api.status} · {api.licence}
                    {api.inSearch ? ' · in your search' : ''} · {api.url}
                  </span>
                </span>
                <span className={`chip ${api.access === 'browser' ? 'verified' : api.access === 'key' ? 'blocked' : ''}`}>
                  {api.access === 'browser' ? 'open' : api.access === 'key' ? 'key' : 'proxy'}
                </span>
              </li>
            ))}
          </ul>
        </details>

        {results.length > 0 && (
          <>
            <div className="row between">
              <span className="muted tiny">
                {visibleResults.length} of {results.length} results for “{lastQuery}”
                {catalogHits > 0 ? ` · ${catalogHits} from the API catalog` : ''}
                {hiddenResults > 0 ? ` · ${hiddenResults} hidden by your block list` : ''}
              </span>
              <span className="row">
                <button
                  className="btn tiny"
                  onClick={() =>
                    importAll(
                      visibleResults.map((result) => ({
                        title: result.title,
                        url: result.url,
                        snippet: result.snippet,
                        source: result.source,
                      })),
                    )
                  }
                  title="Parse every visible result so its people, places, organizations, dates and links land in the library"
                >
                  Import all ({visibleResults.length})
                </button>
                <button className="btn tiny ghost" onClick={clipAll}>
                  Clip all results
                </button>
              </span>
            </div>
            {sourceErrors.length > 0 && <p className="muted tiny">{sourceErrors.join(' · ')}</p>}
            {(() => {
              const addresses = findNonWebLinks(
                visibleResults.map((result) => [result.title, result.snippet, result.meta, result.url].filter(Boolean).join('\n')).join('\n'),
              ).filter((link) => link.kind === 'ftp' || link.kind === 'mail')
              if (addresses.length === 0) return null
              return (
                <div className="research-discovered">
                  <b>FTP and mail addresses in these results ({nonWebSummary(addresses)})</b>
                  {addresses.slice(0, 20).map((link) => (
                    <div key={link.url} className="research-discovered-row">
                      <span className="muted tiny break">{link.url}</span>
                      {link.kind === 'ftp' && (
                        <button className="btn tiny" type="button" onClick={() => void openFtp(link.url)}>
                          Open FTP
                        </button>
                      )}
                      <button className="btn tiny ghost" type="button" onClick={() => void copyText(link.url)}>
                        Copy address
                      </button>
                    </div>
                  ))}
                  <p className="muted tiny">
                    FTP is read through this app. Mail addresses are copied. This app does not sign in to a mail server.
                  </p>
                </div>
              )
            })()}
            <ul className="research-results">
              {visibleResults.map((result) => (
                <li key={result.url} className={readerResult?.url === result.url ? 'active' : ''}>
                  <div className="research-result-head">
                    <button className="research-result-title" onClick={() => void openInside(result)}>
                      {result.title}
                    </button>
                    <span className="chip">{result.source}</span>
                    {result.date && <span className="muted tiny">{result.date}</span>}
                    <button
                      className="btn tiny"
                      onClick={() =>
                        importOne({
                          title: result.title,
                          url: result.url,
                          snippet: result.snippet,
                          source: result.source,
                          body: readerResult?.url === result.url ? readerText : undefined,
                        })
                      }
                      title="Add to the library and parse it: people, places, organizations, dates and links"
                    >
                      Import
                    </button>
                    <button className="btn tiny ghost" onClick={() => clip(result)}>
                      Clip
                    </button>
                    {classifyUrl(result.url) === 'web' && (
                      <a className="btn tiny ghost" href={result.url} target="_blank" rel="noreferrer noopener">
                        Web ↗
                      </a>
                    )}
                    {isFtpUrl(result.url) && (
                      <button className="btn tiny ghost" onClick={() => void openFtp(result.url)} title={schemeNote(result.url)}>
                        Open FTP
                      </button>
                    )}
                    {classifyUrl(result.url) !== 'web' && classifyUrl(result.url) !== 'ftp' && (
                      <span className="muted tiny">{schemeNote(result.url)}</span>
                    )}
                  </div>
                  <p>{result.snippet}</p>
                  {result.meta && <span className="muted tiny">{result.meta}</span>}
                  <span className="muted tiny break">{result.url}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {readerResult && (
          <section className="research-reader" aria-live="polite">
            <div className="research-reader-head">
              <b>{readerResult.title}</b>
              <span className="row">
                <button
                  className="btn tiny"
                  onClick={() =>
                    importOne({
                      title: readerResult.title,
                      url: readerResult.url,
                      snippet: readerResult.snippet,
                      source: 'Wikipedia',
                      body: readerText || undefined,
                    })
                  }
                  title="Add to the library and parse the text you are reading"
                >
                  Import
                </button>
                <button className="btn tiny ghost" onClick={() => clip(readerResult)}>
                  Clip
                </button>
                {/^https?:\/\//i.test(readerResult.url) ? (
                  <a className="btn tiny ghost" href={readerResult.url} target="_blank" rel="noreferrer noopener">
                    Open on the web ↗
                  </a>
                ) : (
                  <>
                    {isFtpUrl(readerResult.url) && (
                      <button className="btn tiny ghost" onClick={() => void openFtp(readerResult.url)}>
                        Re-read source
                      </button>
                    )}
                    <button
                      className="btn tiny ghost"
                      onClick={() => void copyText(readerResult.url)}
                      title="Copy the address for Finder or an FTP client"
                    >
                      Copy address
                    </button>
                  </>
                )}
                <button className="btn tiny ghost" onClick={() => setReaderResult(null)}>
                  Close
                </button>
              </span>
            </div>
            {readerLoading && <p className="muted tiny">Reading…</p>}
            {readerError && <p className="muted tiny">{readerError}</p>}
            {readerText && <p className="research-reader-text">{readerText}</p>}
            {!readerLoading && !readerText && !readerError && <p className="muted tiny">{readerResult.snippet}</p>}
            {discovered.length > 0 && (
              <div className="research-discovered">
                <b>Sources found in this page ({nonWebSummary(discovered)})</b>
                {discovered.map((link) => (
                  <div key={link.url} className="research-discovered-row">
                    <span className="muted tiny break">{link.url}</span>
                    {link.kind === 'ftp' && (
                      <button className="btn tiny" onClick={() => void openFtp(link.url)}>
                        Open FTP
                      </button>
                    )}
                    <button className="btn tiny ghost" onClick={() => void copyText(link.url)}>
                      Copy address
                    </button>
                    <button
                      className="btn tiny ghost"
                      onClick={() =>
                        importOne({
                          title: ftpTargetLabel(link.url),
                          url: link.url,
                          snippet: `Source discovered in ${readerResult.title}`,
                          source: link.kind.toUpperCase(),
                        })
                      }
                      title="Add this source to the library so its address is parsed and searchable"
                    >
                      Add to library
                    </button>
                  </div>
                ))}
                <p className="muted tiny">
                  FTP cannot be opened by a browser; “Open FTP” reads it through the app’s own server while it is
                  running.
                </p>
              </div>
            )}
          </section>
        )}

        {results.length === 0 && !loading && !error && (
          <div className="empty-inline">
            <h5>Search a public source</h5>
            <p className="muted tiny">
              Try a name from the vault, an organization, a city, or a case number. Results are shown as snippets;
              clip the ones that matter into the research log.
            </p>
          </div>
        )}

        <section className="research-resource-panel">
          <div className="card-head">
            <div>
              <h5>My resources ({counts.all})</h5>
              <span className="muted tiny">
                Yours to keep: add a source, bookmark it, mark it trusted on the green list, or block it so it is
                never searched or imported.
              </span>
            </div>
          </div>

          <form className="resource-add" onSubmit={addResource}>
            <input
              value={newResourceName}
              onChange={(e) => setNewResourceName(e.target.value)}
              placeholder="Name (optional)"
              aria-label="Resource name"
            />
            <input
              value={newResourceUrl}
              onChange={(e) => setNewResourceUrl(e.target.value)}
              placeholder="example.com or https://example.com/court-records"
              aria-label="Resource address"
            />
            <button className="btn tiny" disabled={!newResourceUrl.trim()}>
              Add
            </button>
          </form>

          <div className="resource-filters">
            {(
              [
                ['all', `All (${counts.all})`],
                ['bookmarked', `Bookmarked (${counts.bookmarked})`],
                ['green', `Green (${counts.green})`],
                ['blocked', `Blocked (${counts.blocked})`],
              ] as [ResourceFilter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                className={`btn tiny ${resourceFilter === value ? '' : 'ghost'}`}
                onClick={() => setResourceFilter(value)}
              >
                {label}
              </button>
            ))}
            <input
              className="resource-search"
              value={resourceQuery}
              onChange={(e) => setResourceQuery(e.target.value)}
              placeholder="Filter your resources…"
              aria-label="Filter resources"
            />
          </div>

          {visibleResources.length === 0 ? (
            <p className="muted tiny">
              {counts.all === 0
                ? 'No saved resources yet. Add one above, or save an entry from the catalog below.'
                : 'Nothing matches that filter.'}
            </p>
          ) : (
            <ul className="resource-list">
              {visibleResources.map((resource) => {
                const status = statusOf(resources, resource.url)
                return (
                  <li key={resource.id} className={status === 'block' ? 'blocked' : ''}>
                    <div className="resource-main">
                      <button className="research-result-title" onClick={() => importResource(resource)}>
                        {resource.name}
                      </button>
                      <span className="muted tiny break">{resource.url}</span>
                      {resource.description && <span className="muted tiny">{resource.description}</span>}
                    </div>
                    <div className="resource-actions">
                      <span className="chip">{hostOf(resource.url) || 'no host'}</span>
                      {status === 'green' && <span className="chip green">green list</span>}
                      {status === 'block' && <span className="chip blocked">blocked</span>}
                      <button
                        className="btn tiny"
                        onClick={() => importResource(resource)}
                        title="Add to the library and parse it"
                      >
                        Import
                      </button>
                      <button
                        className={`btn tiny ${resource.bookmark ? '' : 'ghost'}`}
                        onClick={() => updateResources(toggleBookmark(resources, resource.id))}
                        aria-pressed={Boolean(resource.bookmark)}
                        title={resource.bookmark ? 'Remove the bookmark' : 'Bookmark this resource'}
                      >
                        {resource.bookmark ? '★' : '☆'}
                      </button>
                      <button
                        className={`btn tiny ${resource.list === 'green' ? '' : 'ghost'}`}
                        onClick={() =>
                          updateResources(
                            setResourceList(resources, resource.id, resource.list === 'green' ? null : 'green'),
                          )
                        }
                        title="Trusted: kept at the top of your list"
                      >
                        Green
                      </button>
                      <button
                        className={`btn tiny ${resource.list === 'block' ? '' : 'ghost'}`}
                        onClick={() =>
                          updateResources(
                            setResourceList(resources, resource.id, resource.list === 'block' ? null : 'block'),
                          )
                        }
                        title="Blocked: hidden from results and never imported"
                      >
                        Block
                      </button>
                      <button
                        className="btn tiny ghost"
                        onClick={() => updateResources(removeResource(resources, resource.id))}
                        title="Delete this resource"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <details className="doc-details"
          onToggle={(event) => {
            if (event.currentTarget.open) void loadApis()
          }}
        >
          <summary>
            Public API catalog ({apis.length.toLocaleString()} APIs from {sourceCounts(apis).length || 1} sources)
          </summary>
          <div className="api-tools">
            <input
              value={apiQuery}
              onChange={(e) => {
                setApiQuery(e.target.value)
                setShownApis(CATALOG_PAGE)
              }}
              placeholder="Filter APIs by name, description, category, or source…"
            />
            <select
              value={apiCategory}
              onChange={(e) => {
                setApiCategory(e.target.value)
                setShownApis(CATALOG_PAGE)
              }}
            >
              <option value="All">All categories</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <button
              className={`btn tiny ${browserOnly ? '' : 'ghost'}`}
              onClick={() => {
                setBrowserOnly((prev) => !prev)
                setShownApis(CATALOG_PAGE)
              }}
              aria-pressed={browserOnly}
              title="Only APIs that send CORS headers and need no account, so this tab can call them"
            >
              Browser-ready ({browserReadyCount(apis)})
            </button>
            <button
              className="btn tiny ghost"
              onClick={() => void loadApis(true)}
              disabled={apisLoading}
              title="Fetch every catalog again, ignoring the cached copy"
            >
              {apisLoading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <p className="muted tiny catalog-source-line">
            {apisLoading
              ? 'Fetching every catalog…'
              : `${apis.length.toLocaleString()} APIs · ${browserReadyCount(apis).toLocaleString()} callable from this tab${
                  freshness ? ` · directory ${freshness}` : ''
                }${fetchedAt ? ` · fetched ${new Date(fetchedAt).toLocaleDateString()}` : ''}`}
            {catalogMeta?.numSpecs ? ` · ${catalogMeta.numSpecs.toLocaleString()} specs` : ''}
            {catalogMeta?.unreachable ? ` · ${catalogMeta.unreachable} unreachable` : ''}
            {catalogMeta?.invalid ? ` · ${catalogMeta.invalid} invalid` : ''}
            {sourceNotes.length > 0 ? ` — ${sourceNotes.join(' · ')}` : ''}
          </p>
          {apisError && <p className="muted tiny">{apisError}</p>}
          {blockedApis > 0 && (
            <p className="muted tiny">{blockedApis} entry(ies) hidden by your block list.</p>
          )}
          <div className="api-grid">
            {catalogApis.map((api) => (
              <div key={`${api.name}-${api.url}`} className="api-item">
                <button className="research-result-title" onClick={() => openApiInside(api)}>
                  {api.name}
                </button>
                <span className="chip">{api.category}</span>
                <span>{api.description}</span>
                <span className="muted tiny">
                  {[
                    api.auth ? `auth: ${api.auth}` : '',
                    api.https === undefined ? '' : `https: ${api.https ? 'yes' : 'no'}`,
                    api.cors ? `cors: ${api.cors}` : '',
                    api.sources.join(', '),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span className="resource-actions">
                  {api.url ? (
                    <a href={api.url} target="_blank" rel="noreferrer noopener">
                      Docs ↗
                    </a>
                  ) : (
                    <span className="muted tiny">no docs link in the catalog</span>
                  )}
                  <button
                    className="btn tiny ghost"
                    onClick={() => importOne({ title: api.name, url: api.url, snippet: api.description, source: 'API catalog' })}
                    title="Parse this entry into the library"
                  >
                    Import
                  </button>
                  <button
                    className="btn tiny ghost"
                    disabled={isSaved(resources, api.url)}
                    onClick={() => saveApi(api, null)}
                    title="Keep this API in My resources"
                  >
                    {isSaved(resources, api.url) ? 'Saved' : 'Save'}
                  </button>
                  {api.url && (
                    <>
                      <button
                        className="btn tiny ghost"
                        onClick={() => saveApi(api, 'green')}
                        title="Trusted source: saved and marked green"
                      >
                        Green
                      </button>
                      <button
                        className="btn tiny ghost"
                        onClick={() => saveApi(api, 'block')}
                        title="Blocked: hidden from results and never imported"
                      >
                        Block
                      </button>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
          {filteredApis.length > catalogApis.length + blockedApis && (
            <button className="btn tiny ghost api-more" onClick={() => setShownApis((n) => n + CATALOG_PAGE * 2)}>
              Show {Math.min(CATALOG_PAGE * 2, filteredApis.length - catalogApis.length - blockedApis)} more (
              {filteredApis.length.toLocaleString()} match)
            </button>
          )}
          {catalogApis.length === 0 && (
            <p className="muted tiny">
              {filteredApis.length === 0
                ? 'No APIs match that filter. The built-in list is always available.'
                : 'Every match is hidden by your block list.'}
            </p>
          )}
        </details>

        <section className="research-signals">
          <div className="card-head">
            <h5>Research signals ({project.researchSignals.length})</h5>
            <button className="btn tiny ghost" onClick={() => downloadJson('documind-research-signals.json', project.researchSignals)}>
              Export signals
            </button>
          </div>
          {project.researchSignals.length === 0 ? (
            <p className="muted tiny">No clipped signals yet.</p>
          ) : (
            <ul className="signal-list">
              {project.researchSignals.map((signal) => (
                <li key={signal.id}>
                  <div className="signal-line">
                    <span className="chip">{signal.source}</span>
                    <strong>{signal.title}</strong>
                    <button className="btn tiny ghost" onClick={() => removeSignal(signal.id)}>
                      Remove
                    </button>
                  </div>
                  {signal.snippet && <p className="muted tiny">{signal.snippet}</p>}
                  <a className="muted tiny break" href={signal.url} target="_blank" rel="noreferrer">
                    {signal.url}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}