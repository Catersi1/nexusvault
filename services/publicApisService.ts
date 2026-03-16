/**
 * Integration with the Public APIs list (https://github.com/public-apis/public-apis).
 * Fetches from https://api.publicapis.org when available; falls back to a static snapshot.
 */

const PUBLIC_APIS_BASE = 'https://api.publicapis.org';

export interface PublicApiEntry {
  API: string;
  Description: string;
  Auth: string;
  HTTPS: boolean;
  Cors: string;
  Link: string;
  Category: string;
}

export interface PublicApisResponse {
  count: number;
  entries: PublicApiEntry[];
}

/** Static fallback when api.publicapis.org is unavailable (subset of useful APIs). */
const FALLBACK_ENTRIES: PublicApiEntry[] = [
  { API: 'Wikipedia', Description: 'Mediawiki Encyclopedia', Auth: 'No', HTTPS: true, Cors: 'Unknown', Link: 'https://www.mediawiki.org/wiki/API:Main_page', Category: 'Open Data' },
  { API: 'REST Countries', Description: 'Get information about countries via a RESTful API', Auth: 'No', HTTPS: true, Cors: 'Yes', Link: 'https://restcountries.com', Category: 'Geocoding' },
  { API: 'Open Library', Description: 'Books, book covers and related data', Auth: 'No', HTTPS: true, Cors: 'No', Link: 'https://openlibrary.org/developers/api', Category: 'Books' },
  { API: 'News API', Description: 'Headlines from news sources and blogs', Auth: 'apiKey', HTTPS: true, Cors: 'Unknown', Link: 'https://newsapi.org/', Category: 'News' },
  { API: 'GNews', Description: 'Search for news from various sources', Auth: 'apiKey', HTTPS: true, Cors: 'Yes', Link: 'https://gnews.io/', Category: 'News' },
  { API: 'DuckDuckGo Instant Answer', Description: 'DuckDuckGo zero-click info', Auth: 'No', HTTPS: true, Cors: 'Unknown', Link: 'https://duckduckgo.com/api', Category: 'Development' },
  { API: 'Dog Facts', Description: 'Random dog facts', Auth: 'No', HTTPS: true, Cors: 'Yes', Link: 'https://dukengn.github.io/Dog-facts-API/', Category: 'Animals' },
  { API: 'Bored', Description: 'Find random activities to fight boredom', Auth: 'No', HTTPS: true, Cors: 'Unknown', Link: 'https://www.boredapi.com/', Category: 'Development' },
  { API: 'NASA', Description: 'NASA data, including imagery', Auth: 'No', HTTPS: true, Cors: 'No', Link: 'https://api.nasa.gov', Category: 'Science & Math' },
  { API: 'Open Notify', Description: 'ISS astronauts, current location', Auth: 'No', HTTPS: false, Cors: 'No', Link: 'http://open-notify.org/Open-Notify-API/', Category: 'Science & Math' },
  { API: 'URLhaus', Description: 'Bulk queries and malware samples', Auth: 'No', HTTPS: true, Cors: 'Yes', Link: 'https://urlhaus-api.abuse.ch/', Category: 'Anti-Malware' },
  { API: 'UK Police', Description: 'UK Police data', Auth: 'No', HTTPS: true, Cors: 'Unknown', Link: 'https://data.police.uk/docs/', Category: 'Security' },
  { API: 'Nominatim', Description: 'Forward/reverse geocoding', Auth: 'No', HTTPS: true, Cors: 'Yes', Link: 'https://nominatim.org/release-docs/latest/api/Overview/', Category: 'Geocoding' },
  { API: 'Public Holidays', Description: 'National, regional, religious holidays', Auth: 'apiKey', HTTPS: true, Cors: 'Yes', Link: 'https://www.abstractapi.com/holidays-api', Category: 'Calendar' },
  { API: 'RandomUser', Description: 'Generates and list user data', Auth: 'No', HTTPS: true, Cors: 'Unknown', Link: 'https://randomuser.me', Category: 'Test Data' },
  { API: 'JSONPlaceholder', Description: 'Fake data for testing', Auth: 'No', HTTPS: false, Cors: 'Unknown', Link: 'http://jsonplaceholder.typicode.com/', Category: 'Development' },
  { API: 'HTTPBin', Description: 'HTTP Request & Response Service', Auth: 'No', HTTPS: true, Cors: 'Yes', Link: 'https://httpbin.org/', Category: 'Development' },
  { API: 'CoinGecko', Description: 'Cryptocurrency price and market data', Auth: 'No', HTTPS: true, Cors: 'Yes', Link: 'http://www.coingecko.com/api', Category: 'Cryptocurrency' },
  { API: 'ExchangeRate-API', Description: 'Free currency conversion', Auth: 'apiKey', HTTPS: true, Cors: 'Yes', Link: 'https://www.exchangerate-api.com', Category: 'Currency Exchange' },
  { API: 'Linguatools', Description: 'Language detection, synonyms', Auth: 'apiKey', HTTPS: true, Cors: 'Yes', Link: 'https://www.linguarobot.io', Category: 'Dictionaries' },
  { API: 'LibreTranslate', Description: 'Translation, 17+ languages', Auth: 'No', HTTPS: true, Cors: 'Unknown', Link: 'https://libretranslate.com/docs', Category: 'Text Analysis' },
];

/** Fetch all entries from api.publicapis.org; on failure use static fallback. */
export async function fetchPublicApisEntries(options?: { title?: string; category?: string }): Promise<PublicApiEntry[]> {
  const params = new URLSearchParams();
  if (options?.title) params.set('title', options.title);
  if (options?.category) params.set('category', options.category);
  const qs = params.toString();
  const url = `${PUBLIC_APIS_BASE}/entries${qs ? `?${qs}` : ''}`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as PublicApisResponse;
    if (data?.entries && Array.isArray(data.entries)) return data.entries;
  } catch (_) {
    // Use fallback
  }
  let list = FALLBACK_ENTRIES;
  if (options?.title) {
    const t = options.title.toLowerCase();
    list = list.filter((e) => e.API.toLowerCase().includes(t) || e.Description.toLowerCase().includes(t));
  }
  if (options?.category) {
    const c = options.category.toLowerCase();
    list = list.filter((e) => e.Category.toLowerCase().includes(c));
  }
  return list;
}

/** Fetch categories from api.publicapis.org; on failure return categories from fallback entries. */
export async function fetchPublicApisCategories(): Promise<string[]> {
  try {
    const res = await fetch(`${PUBLIC_APIS_BASE}/categories`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { count: number; categories: string[] };
    if (data?.categories && Array.isArray(data.categories)) return data.categories;
  } catch (_) {
    // Use fallback
  }
  const set = new Set(FALLBACK_ENTRIES.map((e) => e.Category));
  return Array.from(set).sort();
}

/** Build a "search" URL for an API when possible (e.g. Wikipedia, DuckDuckGo). Used to "start a search" from the catalog. */
export function getSearchUrlForApi(entry: PublicApiEntry, query: string): string | null {
  const q = encodeURIComponent(query.trim());
  if (!q) return null;
  const name = entry.API.toLowerCase();
  if (name.includes('wikipedia')) return `https://en.wikipedia.org/wiki/Special:Search?search=${q}`;
  if (name.includes('duckduckgo')) return `https://duckduckgo.com/?q=${q}`;
  if (name.includes('news') && entry.Link) return `${entry.Link.replace(/\/$/, '')}?q=${q}`.slice(0, 200);
  return null;
}

export type SearchResultItem = { title: string; url: string; snippet: string; source: string };

/** Run search in-app via a supported Public API; results can be shown in the same tab. */
export async function searchWithPublicApiInApp(
  entry: PublicApiEntry,
  query: string
): Promise<SearchResultItem[]> {
  const q = query.trim();
  if (!q) return [];
  const name = entry.API.toLowerCase();

  if (name.includes('wikipedia')) {
    const enc = encodeURIComponent(q);
    const url = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${enc}&limit=10&format=json&origin=*`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!Array.isArray(json) || json.length < 4) return [];
    const titles = json[1] as string[];
    const descriptions = json[2] as string[];
    const urls = json[3] as string[];
    if (!Array.isArray(titles) || !Array.isArray(urls)) return [];
    return titles.map((title: string, i: number) => ({
      title: title || 'Wikipedia',
      url: urls[i] ?? '#',
      snippet: Array.isArray(descriptions) && descriptions[i] ? descriptions[i] : 'Wikipedia result.',
      source: 'Wikipedia',
    }));
  }

  if (name.includes('duckduckgo')) {
    const enc = encodeURIComponent(q);
    const url = `https://api.duckduckgo.com/?q=${enc}&format=json&no_html=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const out: SearchResultItem[] = [];
    if (data.AbstractURL && data.Abstract) {
      out.push({
        title: data.Heading || data.AbstractText?.slice(0, 60) || 'DuckDuckGo',
        url: data.AbstractURL,
        snippet: data.Abstract,
        source: 'DuckDuckGo',
      });
    }
    const related = data.RelatedTopics ?? [];
    for (let i = 0; i < Math.min(related.length, 9); i++) {
      const t = related[i];
      const text = typeof t.Text === 'string' ? t.Text : '';
      const firstURL = t.FirstURL ?? t.FirstUrl ?? '';
      if (text && firstURL) {
        out.push({ title: text.slice(0, 80), url: firstURL, snippet: text, source: 'DuckDuckGo' });
      }
    }
    if (out.length === 0 && (data.Heading || data.AbstractText)) {
      out.push({
        title: data.Heading || 'Result',
        url: data.AbstractURL || `https://duckduckgo.com/?q=${enc}`,
        snippet: data.AbstractText || data.Abstract || '',
        source: 'DuckDuckGo',
      });
    }
    return out;
  }

  return [];
}

/** Whether we can run search in-app for this entry (so "Search with query" shows results in tab). */
export function canSearchInApp(entry: PublicApiEntry): boolean {
  const name = entry.API.toLowerCase();
  return name.includes('wikipedia') || name.includes('duckduckgo');
}
