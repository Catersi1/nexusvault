import data from '../assets/places.json'

/**
 * Offline place lookup. The bundled list is Natural Earth's populated places (public domain): the
 * 1,251 most notable cities in the world with their state and country. It means the Locations tab can
 * put a place on the map with no network at all — the online geocoder stays available for the long
 * tail, but it is no longer the only way for the tab to work.
 */
export interface GazetteerPlace {
  /** Name. */
  n: string
  /** First-order administrative name (state, province). */
  a: string
  /** Country name. */
  c: string
  /** Latitude. */
  y: number
  /** Longitude. */
  x: number
  /** Population, used only to break ties deterministically. */
  p: number
}

export interface ResolvedPlace {
  /** The name as the caller wrote it. */
  name: string
  lat: number
  lng: number
  /** What the gazetteer matched — the city plus its state or province. */
  matched: string
  /** The country the match sits in, so a chip can read "Paris, Île-de-France · France". */
  country: string
  /** 1 when the whole name matched, lower when only the city part did. */
  confidence: number
  source: 'offline gazetteer'
}

const PLACES = data.places as GazetteerPlace[]

/** Two-letter US state codes, so "Tulsa, OK 73102" can find Oklahoma. */
const US_STATES: Record<string, string> = {
  al: 'alabama', ak: 'alaska', az: 'arizona', ar: 'arkansas', ca: 'california', co: 'colorado',
  ct: 'connecticut', de: 'delaware', dc: 'district of columbia', fl: 'florida', ga: 'georgia',
  hi: 'hawaii', id: 'idaho', il: 'illinois', in: 'indiana', ia: 'iowa', ks: 'kansas', ky: 'kentucky',
  la: 'louisiana', me: 'maine', md: 'maryland', ma: 'massachusetts', mi: 'michigan', mn: 'minnesota',
  ms: 'mississippi', mo: 'missouri', mt: 'montana', ne: 'nebraska', nv: 'nevada', nh: 'new hampshire',
  nj: 'new jersey', nm: 'new mexico', ny: 'new york', nc: 'north carolina', nd: 'north dakota',
  oh: 'ohio', ok: 'oklahoma', or: 'oregon', pa: 'pennsylvania', ri: 'rhode island',
  sc: 'south carolina', sd: 'south dakota', tn: 'tennessee', tx: 'texas', ut: 'utah', vt: 'vermont',
  va: 'virginia', wa: 'washington', wv: 'west virginia', wi: 'wisconsin', wy: 'wyoming',
}

/** Lower-case, drop a trailing postal code, keep the words that identify the place. */
export function normalizePlaceName(value: string): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/\b\d{5}(?:-\d{4})?\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Split "Oklahoma City, OK" into the city and the region it sits in. Splitting happens before
 * normalising, because normalising removes the comma that separates the two. */
export function placeTokens(value: string): { city: string; region: string } {
  const parts = (value ?? '')
    .split(',')
    .map((part) => normalizePlaceName(part))
    .filter(Boolean)
  if (parts.length === 0) return { city: '', region: '' }
  if (parts.length === 1) return { city: parts[0], region: '' }
  const region = parts.slice(1).join(' ')
  return { city: parts[0], region: US_STATES[region] ?? region }
}

const matchesRegion = (place: GazetteerPlace, region: string): boolean => {
  if (!region) return true
  const admin = place.a.toLowerCase()
  const country = place.c.toLowerCase()
  return admin === region || admin.startsWith(region) || country.startsWith(region)
}

/**
 * Resolve a place name to coordinates. Whole-name matches win; a city match with a matching state or
 * country is next; a bare city name is last and picks the largest such city, so the answer is the
 * same every time rather than whichever row happened to come first.
 */
export function lookupPlace(value: string, list: GazetteerPlace[] = PLACES): ResolvedPlace | null {
  const normalized = normalizePlaceName(value)
  if (!normalized) return null
  const { city, region } = placeTokens(value)
  if (!city) return null

  const exact = list.find((place) => normalizePlaceName(place.n) === normalized)
  if (exact && matchesRegion(exact, region)) {
    return {
      name: value.trim(),
      lat: exact.y,
      lng: exact.x,
      matched: `${exact.n}, ${exact.a || exact.c}`,
      country: exact.c,
      confidence: 1,
      source: 'offline gazetteer',
    }
  }

  const byCity = list.filter((place) => normalizePlaceName(place.n) === city)
  const regional = byCity.filter((place) => matchesRegion(place, region))
  if (regional.length > 0) {
    const best = [...regional].sort((a, b) => b.p - a.p)[0]
    return {
      name: value.trim(),
      lat: best.y,
      lng: best.x,
      matched: `${best.n}, ${best.a || best.c}`,
      country: best.c,
      confidence: region ? 0.9 : 0.7,
      source: 'offline gazetteer',
    }
  }

  // "Tulsa, Oklahoma" where the list holds "Tulsa" and the region only lives in another field.
  if (region) {
    const loose = byCity.find((place) => normalizePlaceName(place.a).includes(region) || normalizePlaceName(place.c).includes(region))
    if (loose) {
      return {
        name: value.trim(),
        lat: loose.y,
        lng: loose.x,
        matched: `${loose.n}, ${loose.a || loose.c}`,
        country: loose.c,
        confidence: 0.8,
        source: 'offline gazetteer',
      }
    }
  }

  return null
}

/** Resolve a whole list, keeping the misses so the UI can offer the online geocoder for them. */
export function lookupPlaces(
  names: string[],
  list: GazetteerPlace[] = PLACES,
): { resolved: ResolvedPlace[]; unresolved: string[] } {
  const resolved: ResolvedPlace[] = []
  const unresolved: string[] = []
  const seen = new Set<string>()
  for (const name of names) {
    const key = normalizePlaceName(name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const hit = lookupPlace(name, list)
    if (hit) resolved.push(hit)
    else unresolved.push(name)
  }
  return { resolved, unresolved }
}

/** How many places the bundle holds — a sanity number for the UI and the tests. */
export function gazetteerSize(list: GazetteerPlace[] = PLACES): number {
  return list.length
}
