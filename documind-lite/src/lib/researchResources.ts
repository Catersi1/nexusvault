import type { ResearchResource } from '../types'

export type ResourceFilter = 'all' | 'bookmarked' | 'green' | 'blocked'

/** The host of a URL, lower-cased, without `www.` — '' when the address is unusable. */
export function hostOf(url: string): string {
  const raw = url.trim()
  if (!raw) return ''
  try {
    const parsed = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`)
    return parsed.hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

/** A resource from the add form. The id is passed in so the caller controls it. */
export function makeResource(
  id: string,
  input: { name?: string; url: string; description?: string; category?: string; addedAt?: string },
): ResearchResource {
  const url = input.url.trim()
  const host = hostOf(url)
  return {
    id,
    name: (input.name ?? '').trim() || host || url,
    url: /^[a-z]+:\/\//i.test(url) ? url : host ? `https://${url}` : url,
    description: input.description?.trim() || undefined,
    category: input.category?.trim() || undefined,
    addedAt: input.addedAt ?? new Date().toISOString(),
    bookmark: true,
  }
}

/** Add a resource, or update the existing one for the same host instead of duplicating it. */
export function upsertResource(list: ResearchResource[], resource: ResearchResource): ResearchResource[] {
  const host = hostOf(resource.url)
  const existing = list.find((item) => item.id === resource.id || (host && hostOf(item.url) === host))
  if (!existing) return [...list, resource]
  // Re-adding by host must not wipe the name the user typed: a name that is only the host's
  // default carries no information, so the existing name wins.
  const incomingName = resource.name && resource.name !== host ? resource.name : existing.name
  return list.map((item) =>
    item.id === existing.id
      ? {
          ...existing,
          name: incomingName || existing.name,
          description: resource.description ?? existing.description,
          category: resource.category ?? existing.category,
          bookmark: true,
        }
      : item,
  )
}

export function removeResource(list: ResearchResource[], id: string): ResearchResource[] {
  return list.filter((item) => item.id !== id)
}

export function toggleBookmark(list: ResearchResource[], id: string): ResearchResource[] {
  return list.map((item) => (item.id === id ? { ...item, bookmark: !item.bookmark } : item))
}

/** Move a resource on to the green (trusted) list, the block list, or neither. */
export function setResourceList(
  list: ResearchResource[],
  id: string,
  target: 'green' | 'block' | null,
): ResearchResource[] {
  return list.map((item) => (item.id === id ? { ...item, list: target ?? undefined } : item))
}

/** The status of a URL: a blocked host always wins over a green one. */
export function statusOf(list: ResearchResource[], url: string): 'green' | 'block' | null {
  const host = hostOf(url)
  if (!host) return null
  const match = list.find((item) => hostOf(item.url) === host)
  if (!match) return null
  if (match.list === 'block') return 'block'
  if (match.list === 'green') return 'green'
  return null
}

export function isBlocked(list: ResearchResource[], url: string): boolean {
  return statusOf(list, url) === 'block'
}

/** Whether a host is already saved, so a catalog row can show "Saved" rather than "Save". */
export function isSaved(list: ResearchResource[], url: string): boolean {
  const host = hostOf(url)
  return Boolean(host) && list.some((item) => hostOf(item.url) === host)
}

/** Bookmarked first, then green, then the newest additions. */
export function resourceOrder(list: ResearchResource[]): ResearchResource[] {
  const rank = (item: ResearchResource) => (item.list === 'block' ? 2 : item.list === 'green' ? 1 : 0)
  return [...list].sort(
    (a, b) =>
      Number(Boolean(b.bookmark)) - Number(Boolean(a.bookmark)) ||
      rank(a) - rank(b) ||
      b.addedAt.localeCompare(a.addedAt),
  )
}

export function filterResources(
  list: ResearchResource[],
  filter: ResourceFilter,
  query = '',
): ResearchResource[] {
  const needle = query.trim().toLowerCase()
  return resourceOrder(list).filter((item) => {
    if (filter === 'bookmarked' && !item.bookmark) return false
    if (filter === 'green' && item.list !== 'green') return false
    if (filter === 'blocked' && item.list !== 'block') return false
    if (!needle) return true
    return `${item.name} ${item.url} ${item.description ?? ''} ${item.category ?? ''}`
      .toLowerCase()
      .includes(needle)
  })
}

/** How many resources are on each list, for the filter chips. */
export function resourceCounts(list: ResearchResource[]): {
  all: number
  bookmarked: number
  green: number
  blocked: number
} {
  return {
    all: list.length,
    bookmarked: list.filter((item) => item.bookmark).length,
    green: list.filter((item) => item.list === 'green').length,
    blocked: list.filter((item) => item.list === 'block').length,
  }
}
