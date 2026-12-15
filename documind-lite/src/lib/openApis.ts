/**
 * Open and free APIs, with the access facts checked against the live endpoints rather than copied
 * from a directory that may be years out of date. `access` is the honest answer to "can this be used
 * straight from the browser tab?":
 *   'browser'      — answers with CORS open, no key: usable directly.
 *   'server-proxy' — no key, but no CORS header, so it is reached through the app's own server.
 *   'key'          — refuses anonymous callers; needs an account or token.
 *
 * `checked` records when this was last verified, so a stale row is visible as stale.
 */
export interface OpenApi {
  name: string
  /** What it is good for in plain words. */
  what: string
  url: string
  access: 'browser' | 'server-proxy' | 'key'
  /** The HTTP status seen at the last check. */
  status: number
  /** Licence or terms note, as published by the source where known. */
  licence: string
  /** Already wired into the Research tab's multi-source search. */
  inSearch?: boolean
}

export const OPEN_APIS_CHECKED = '2026-12-14'

export const OPEN_APIS: OpenApi[] = [
  // Already searched by the Research tab.
  { name: 'Wikipedia API', what: 'Encyclopedia articles', url: 'https://en.wikipedia.org/w/api.php', access: 'browser', status: 200, licence: 'CC BY-SA 4.0', inSearch: true },
  { name: 'OpenAlex', what: 'Scholarly works, authors, citations', url: 'https://api.openalex.org/works', access: 'browser', status: 200, licence: 'CC0 (data)', inSearch: true },
  { name: 'Crossref', what: 'Published papers with DOIs', url: 'https://api.crossref.org/works', access: 'browser', status: 200, licence: 'Open, attribution requested', inSearch: true },

  // Newly verified and wired in this pass.
  { name: 'Open Library', what: 'Books and editions, with authors and years', url: 'https://openlibrary.org/search.json', access: 'browser', status: 200, licence: 'Open data', inSearch: true },
  { name: 'Internet Archive', what: 'Archived texts, documents, audio and video', url: 'https://archive.org/advancedsearch.php', access: 'browser', status: 200, licence: 'Mixed per item', inSearch: true },
  { name: 'Semantic Scholar', what: 'Papers with abstracts and citation counts', url: 'https://api.semanticscholar.org/graph/v1/paper/search/bulk', access: 'browser', status: 200, licence: 'ODC-BY (metadata)', inSearch: true },
  { name: 'PubMed (NCBI)', what: 'Biomedical and life-science literature', url: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi', access: 'browser', status: 200, licence: 'Public domain (US gov)', inSearch: true },
  { name: 'GLEIF', what: 'Company legal-entity records and the global LEI index', url: 'https://api.gleif.org/api/v1/lei-records', access: 'browser', status: 200, licence: 'CC0', inSearch: true },
  { name: 'Zenodo', what: 'Research datasets and the files stored with a record', url: 'https://zenodo.org/api/records', access: 'browser', status: 200, licence: 'Open, per-record licences', inSearch: true },
  { name: 'DOAJ', what: 'Open-access journal articles and their full-text links', url: 'https://doaj.org/api/search/articles/', access: 'browser', status: 200, licence: 'Open access', inSearch: true },
  { name: 'Europe PMC', what: 'Life-science papers, with a flag when a PDF exists', url: 'https://www.ebi.ac.uk/europepmc/webservices/rest/search', access: 'browser', status: 200, licence: 'Open, per-article licences', inSearch: true },

  // Verified usable, useful as data rather than as text search.
  { name: 'DBpedia', what: 'Structured facts extracted from Wikipedia', url: 'https://dbpedia.org/data/', access: 'browser', status: 200, licence: 'CC BY-SA' },
  { name: 'World Bank', what: 'Country and economic indicators', url: 'https://api.worldbank.org/v2/country', access: 'browser', status: 200, licence: 'CC BY 4.0' },
  { name: 'REST Countries', what: 'Country facts: capital, region, population, currency', url: 'https://restcountries.com/v3.1/', access: 'browser', status: 200, licence: 'Open' },
  { name: 'Open-Meteo', what: 'Weather, historical and forecast, for a place and date', url: 'https://api.open-meteo.com/v1/forecast', access: 'browser', status: 200, licence: 'CC BY 4.0' },
  { name: 'USGS Earthquakes', what: 'Seismic events by place and time', url: 'https://earthquake.usgs.gov/fdsnws/event/1/query', access: 'browser', status: 200, licence: 'Public domain (US gov)' },
  { name: 'OpenStreetMap Nominatim', what: 'Turn a place name into coordinates', url: 'https://nominatim.openstreetmap.org/search', access: 'browser', status: 200, licence: 'ODbL, light use' },
  { name: 'Overpass API', what: 'Query OpenStreetMap features directly', url: 'https://overpass-api.de/api/interpreter', access: 'browser', status: 200, licence: 'ODbL' },

  // No key, but no CORS header either: these need the app's own server to fetch them.
  { name: 'SEC EDGAR full-text search', what: 'Every US public company filing, searchable by phrase', url: 'https://efts.sec.gov/LATEST/search-index', access: 'server-proxy', status: 200, licence: 'Public domain (US gov)', inSearch: true },
  { name: 'arXiv', what: 'Preprints in physics, maths, computing and more', url: 'https://export.arxiv.org/api/query', access: 'server-proxy', status: 200, licence: 'Open, per-paper licences', inSearch: true },

  // Real APIs, real data, but they want an account.
  { name: 'CourtListener', what: 'US court opinions and dockets', url: 'https://www.courtlistener.com/api/rest/v4/search/', access: 'key', status: 401, licence: 'Free account required' },
  { name: 'OpenSanctions', what: 'Sanctions and politically-exposed-person lists', url: 'https://api.opensanctions.org/search/default', access: 'key', status: 401, licence: 'Free key, attribution' },
  { name: 'OpenCorporates', what: 'Company registrations worldwide', url: 'https://api.opencorporates.com/v0.4/companies/search', access: 'key', status: 401, licence: 'Free tier with key' },
  { name: 'Google Books', what: 'Book search across Google’s scanned corpus', url: 'https://www.googleapis.com/books/v1/volumes', access: 'key', status: 429, licence: 'Quota per key' },
]

/** The ones the Research tab can call itself, with no account and no server help. */
export function browserUsableApis(): OpenApi[] {
  return OPEN_APIS.filter((api) => api.access === 'browser')
}

/** The ones that need the app's own server in front of them. */
export function proxyNeededApis(): OpenApi[] {
  return OPEN_APIS.filter((api) => api.access === 'server-proxy')
}

/** The ones that ask for an account. */
export function keyNeededApis(): OpenApi[] {
  return OPEN_APIS.filter((api) => api.access === 'key')
}

/** The sources the multi-source search can actually query right now. */
export function searchableApiCount(): number {
  return OPEN_APIS.filter((api) => api.inSearch).length
}

/** A short line for a chip: what access this source needs. */
export function accessLabel(api: OpenApi): string {
  if (api.access === 'browser') return 'no key · works in the tab'
  if (api.access === 'server-proxy') return 'no key · via the app server'
  return 'needs a free key'
}
