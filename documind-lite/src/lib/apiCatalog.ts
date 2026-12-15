import { hostOf } from './researchResources'

/**
 * A catalog entry from any source. `cors` and `auth` are the fields that decide whether an API can
 * actually be called from this app's own browser tab, which is what makes the list worth having.
 */
export interface CatalogEntry {
  name: string
  description: string
  url: string
  category: string
  /** Every catalog that supplied this entry, so a merged row can show where it came from. */
  sources: string[]
  /** '', 'No', 'apiKey', 'OAuth', 'User-Agent', … */
  auth?: string
  https?: boolean
  cors?: 'yes' | 'no' | 'unknown'
  /** When the source first recorded the API, when it says so. */
  addedAt?: string
}

export interface SourceStatus {
  source: string
  count: number
}

const cleanCell = (value: string) =>
  value
    .replace(/`/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const truthy = (value: string): boolean | undefined => {
  const v = cleanCell(value).toLowerCase()
  if (v === 'yes' || v === 'true') return true
  if (v === 'no' || v === 'false') return false
  return undefined
}

const corsFlag = (value: string): 'yes' | 'no' | 'unknown' => {
  const parsed = truthy(value)
  if (parsed === true) return 'yes'
  if (parsed === false) return 'no'
  return 'unknown'
}

/**
 * The public-apis list is a markdown document: `### Category` headings followed by
 * `| [Name](url) | Description | Auth | HTTPS | CORS |` rows. Parsing it directly keeps the list as
 * fresh as the repository, instead of waiting on a mirror that may be dead.
 */
export function parsePublicApisMarkdown(markdown: string, source = 'public-apis'): CatalogEntry[] {
  const out: CatalogEntry[] = []
  let category = 'Uncategorised'
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim()
    const heading = line.match(/^#{2,3}\s+(.+?)\s*$/)
    if (heading) {
      category = cleanCell(heading[1]).replace(/^Public APIs?\s*/i, '') || 'Uncategorised'
      continue
    }
    if (!line.startsWith('|')) continue
    const row = line.match(/^\|\s*\[([^\]]+)\]\(([^)\s]+)[^)]*\)\s*\|([^|]*)\|([^|]*)\|([^|]*)\|([^|]*)\|?/)
    if (!row) continue
    const name = cleanCell(row[1])
    const url = row[2].trim()
    const description = cleanCell(row[3])
    if (!name || !url) continue
    out.push({
      name,
      url,
      description,
      category,
      sources: [source],
      auth: cleanCell(row[4]) || undefined,
      https: truthy(row[5]),
      cors: corsFlag(row[6]),
    })
  }
  return out
}

/** apis.guru returns `{ "<domain>": { preferred, added, versions: { "<v>": { info } } } }`. */
export function parseApisGuru(data: unknown, source = 'apis.guru'): CatalogEntry[] {
  if (!data || typeof data !== 'object') return []
  const out: CatalogEntry[] = []
  for (const [key, raw] of Object.entries(data as Record<string, unknown>)) {
    const entry = raw as {
      preferred?: string
      added?: string
      versions?: Record<string, { added?: string; info?: { title?: string; description?: string } }>
    }
    const version = entry.versions?.[entry.preferred ?? ''] ?? Object.values(entry.versions ?? {})[0]
    const name = (version?.info?.title ?? key).trim()
    if (!name) continue
    out.push({
      name,
      description: (version?.info?.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
      url: /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(key) ? `https://${key}` : '',
      category: 'OpenAPI',
      sources: [source],
      addedAt: entry.added ?? version?.added,
    })
  }
  return out
}

/** Best first: callable straight from the browser, then documented, then corroborated by more lists. */
export function catalogQuality(entry: CatalogEntry): number {
  let score = 0
  if (entry.cors === 'yes') score += 3
  if (entry.auth === 'No') score += 2
  if (entry.https) score += 1
  if (entry.description) score += 1
  score += Math.max(0, entry.sources.length - 1)
  if (entry.cors === 'no') score -= 1
  return score
}

/** An API this app's browser tab could actually call: sends CORS headers and needs no account. */
export function isBrowserReady(entry: CatalogEntry): boolean {
  return entry.cors === 'yes' && entry.auth === 'No'
}

/** Merge every source into one list, keyed by host, keeping the richest field from each. */
export function mergeCatalog(entries: CatalogEntry[]): CatalogEntry[] {
  const byHost = new Map<string, CatalogEntry>()
  for (const entry of entries) {
    const key = hostOf(entry.url) || entry.name.toLowerCase()
    const existing = byHost.get(key)
    if (!existing) {
      byHost.set(key, { ...entry, sources: [...new Set(entry.sources)] })
      continue
    }
    const preferIncoming = !existing.description && entry.description
    byHost.set(key, {
      ...existing,
      name: preferIncoming && entry.name ? entry.name : existing.name,
      description: existing.description || entry.description,
      url: existing.url || entry.url,
      category: existing.category === 'OpenAPI' && entry.category !== 'OpenAPI' ? entry.category : existing.category,
      sources: [...new Set([...existing.sources, ...entry.sources])],
      auth: existing.auth ?? entry.auth,
      https: existing.https ?? entry.https,
      cors: existing.cors && existing.cors !== 'unknown' ? existing.cors : entry.cors,
      addedAt: existing.addedAt ?? entry.addedAt,
    })
  }
  return [...byHost.values()].sort(
    (a, b) => catalogQuality(b) - catalogQuality(a) || a.name.localeCompare(b.name),
  )
}

/** Per-source counts, for the line that says where the data came from. */
export function sourceCounts(entries: CatalogEntry[]): SourceStatus[] {
  const counts = new Map<string, number>()
  for (const entry of entries) {
    for (const source of entry.sources) counts.set(source, (counts.get(source) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count)
}

/** How many entries in a list are usable straight from a browser tab. */
export function browserReadyCount(entries: CatalogEntry[]): number {
  return entries.filter(isBrowserReady).length
}

/** "2 days ago"-style age, from a timestamp. Kept plain rather than relative for small ages. */
export function freshnessLabel(iso: string | undefined, now = Date.now()): string {
  if (!iso) return 'freshness unknown'
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return 'freshness unknown'
  const days = Math.floor((now - then) / 86_400_000)
  if (days <= 0) return 'updated today'
  if (days === 1) return 'updated yesterday'
  if (days < 45) return `updated ${days} days ago`
  const months = Math.round(days / 30)
  return months <= 1 ? 'updated about a month ago' : `updated about ${months} months ago`
}
