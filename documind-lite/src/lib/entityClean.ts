// Shared entity cleanup for the heuristic and AI extraction paths.
// Keeps people/orgs/places free of street-line fragments and near-duplicate variants
// so the extracted card and the Intelligence Wiki don't show both "Shawnee" and
// "Shawnee, OK 74864", or "St, Shawnee" as a place.

export const cleanEntityValue = (value: string): string =>
  value.replace(/\u2019/g, "'").replace(/\s+/g, ' ').trim()

export const entityKey = (value: string): string =>
  cleanEntityValue(value).replace(/[.,;:]+$/g, '').toLowerCase()

const STREET_TYPES =
  'st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|hwy|highway|ste|suite|apt|apartment|ct|court|pl|plaza|way|ter|terrace|cir|circle|pkwy|parkway|sq|square|trl|trail|loop|pike|cres|crescent|mews|quay|wharf|yard'
const STREET_TYPE_RE = new RegExp(`^(?:${STREET_TYPES})\\b\\.?`, 'i')
const STREET_TYPE_LAST_RE = new RegExp(`\\b(?:${STREET_TYPES})\\b\\.?$`, 'i')

/**
 * True for values that are just a street-line fragment, e.g. "St, Shawnee", "Blvd, Oklahoma",
 * "Industrial Blvd" or a directional street line with no city — but not a numbered address
 * ("1400 N NE 36th St") or a street with a locality ("123 Industrial Blvd, Oklahoma City").
 */
export const isStreetFragment = (value: string): boolean => {
  const key = entityKey(value)
  const first = key.split(/[\s,]+/)[0] ?? ''
  if (STREET_TYPE_RE.test(first)) return true
  if (STREET_TYPE_LAST_RE.test(key) && !/^\d/.test(key) && !key.includes(',')) return true
  return false
}

/** A bare numbered street address with no locality, e.g. "123 Industrial Blvd". */
export const isBareStreetAddress = (value: string): boolean => {
  const key = entityKey(value)
  return /^\d/.test(key) && STREET_TYPE_LAST_RE.test(key) && !value.includes(',')
}

/** True when shortKey appears in longKey on a word boundary (so "Shawnee" is inside "Shawnee, OK"). */
export function containsEntityKey(longKey: string, shortKey: string): boolean {
  if (!longKey || !shortKey || longKey === shortKey) return false
  let index = longKey.indexOf(shortKey)
  while (index !== -1) {
    const before = index === 0 ? ' ' : longKey[index - 1]
    const afterIndex = index + shortKey.length
    const after = afterIndex >= longKey.length ? ' ' : longKey[afterIndex]
    if (!/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)) return true
    index = longKey.indexOf(shortKey, index + 1)
  }
  return false
}

/**
 * Clean one entity category: drop blanks/case-duplicates, drop street-line fragments
 * from places, and collapse a value that is a word-boundary subset of a longer value
 * (keeping the longer, more specific one in its original position).
 */
export function refineEntityList(
  values: Array<string | undefined | null>,
  kind: 'person' | 'org' | 'place',
): string[] {
  const seen = new Set<string>()
  const deduped: string[] = []
  for (const raw of values) {
    if (typeof raw !== 'string') continue
    const value = cleanEntityValue(raw)
    if (!value) continue
    const key = entityKey(value)
    if (!key || seen.has(key)) continue
    seen.add(key)
    deduped.push(value)
  }

  let cleaned = deduped
  if (kind === 'place') {
    const nonFragments = deduped.filter((value) => !isStreetFragment(value))
    const hasLocality = nonFragments.some((value) => value.includes(','))
    // Prefer named localities; only fall back to bare street addresses when the list has none.
    cleaned = hasLocality ? nonFragments.filter((value) => !isBareStreetAddress(value)) : nonFragments
  }

  const byLength = [...cleaned].sort((a, b) => entityKey(b).length - entityKey(a).length)
  const kept: string[] = []
  for (const value of byLength) {
    const key = entityKey(value)
    if (kept.some((longer) => containsEntityKey(entityKey(longer), key))) continue
    kept.push(value)
  }
  const keepSet = new Set(kept)
  return cleaned.filter((value) => keepSet.has(value))
}
