import world from '../assets/world.json'
import { containsEntityKey, entityKey } from './entityClean'

/**
 * An offline world map. The land is bundled with the app (Natural Earth 110m, public domain, lightly
 * simplified) so the map needs no tile server, no network and no account — the whole point of this
 * app. Projection is equirectangular: undistorted in longitude, which is what a reference map of
 * dots at lat/lng wants.
 */
export const WORLD_WIDTH = 1000
export const WORLD_HEIGHT = 500

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export interface LatLng {
  lat: number
  lng: number
}

/** Latitude/longitude → pixel position on the world canvas. */
export function project({ lat, lng }: LatLng): { x: number; y: number } {
  const safeLng = Number.isFinite(lng) ? clamp(lng, -180, 180) : 0
  const safeLat = Number.isFinite(lat) ? clamp(lat, -90, 90) : 0
  return {
    x: ((safeLng + 180) / 360) * WORLD_WIDTH,
    y: ((90 - safeLat) / 180) * WORLD_HEIGHT,
  }
}

export const unproject = ({ x, y }: { x: number; y: number }): LatLng => ({
  lng: (clamp(x, 0, WORLD_WIDTH) / WORLD_WIDTH) * 360 - 180,
  lat: 90 - (clamp(y, 0, WORLD_HEIGHT) / WORLD_HEIGHT) * 180,
})

/**
 * One ring as an SVG path. A ring that jumps more than half the world between two points crosses the
 * antimeridian, so the line is broken there instead of smearing a bar across the whole map.
 */
export function ringPath(ring: number[][]): string {
  if (!Array.isArray(ring) || ring.length < 3) return ''
  let path = ''
  let previousX: number | null = null
  ring.forEach(([lng, lat], index) => {
    const { x, y } = project({ lng, lat })
    const jump = previousX !== null && Math.abs(x - previousX) > WORLD_WIDTH / 2
    path += `${index === 0 || jump ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)} `
    previousX = x
  })
  return `${path}Z`
}

let cachedLand: string[] | null = null

/** Every land ring as one path string per ring, built once and reused. */
export function landPaths(): string[] {
  if (cachedLand) return cachedLand
  cachedLand = (world.rings as number[][][])
    .map((ring) => ringPath(ring))
    .filter((path) => path.length > 0)
  return cachedLand
}

/** Latitude/longitude reference lines, so a dot can be read against something. */
export function graticule(step = 30): string[] {
  const lines: string[] = []
  for (let lat = -60; lat <= 60; lat += step) {
    const left = project({ lat, lng: -180 })
    const right = project({ lat, lng: 180 })
    lines.push(`M${left.x.toFixed(1)} ${left.y.toFixed(1)} L${right.x.toFixed(1)} ${right.y.toFixed(1)}`)
  }
  lines.push(`M${WORLD_WIDTH / 2} 0 L${WORLD_WIDTH / 2} ${WORLD_HEIGHT}`)
  return lines
}

/** The equator and the prime meridian, drawn a shade stronger. */
export function axes(): string[] {
  const equatorLeft = project({ lat: 0, lng: -180 })
  const equatorRight = project({ lat: 0, lng: 180 })
  return [`M${equatorLeft.x} ${equatorLeft.y} L${equatorRight.x} ${equatorRight.y}`, `M${WORLD_WIDTH / 2} 0 L${WORLD_WIDTH / 2} ${WORLD_HEIGHT}`]
}

export interface WeightedPoint extends LatLng {
  name: string
  /** How many times the place appears in the app's own data. */
  weight: number
  /** How many documents mention it. */
  docs: number
}

/**
 * Match located places to how often they appear, so the dot size means something. Identity comes
 * from entityClean, the same key the extraction uses, so "Tulsa" and "tulsa" are one place.
 */
export function weightedPoints(
  located: { name: string; lat: number; lng: number }[],
  counts: { name: string; count: number }[],
): WeightedPoint[] {
  const byKey = new Map<string, { count: number; name: string }>()
  for (const entry of counts) {
    const key = entityKey(entry.name)
    if (!key) continue
    const existing = byKey.get(key)
    byKey.set(key, { count: (existing?.count ?? 0) + entry.count, name: existing?.name ?? entry.name })
  }

  /**
   * The corpus says "Tulsa, Oklahoma" while a pin may say "Tulsa" — the same place, so the app's own
   * containment rule decides the match instead of exact text. The **largest** count among all matches
   * wins: a manual pin carries its own placeholder count of one, and letting that shadow the two
   * documents that actually name the place is how every dot came out the same size.
   */
  const matchFor = (key: string) => {
    let best: { count: number; name: string } | undefined
    for (const [candidate, value] of byKey) {
      const same =
        candidate === key || containsEntityKey(candidate, key) || containsEntityKey(key, candidate)
      if (!same) continue
      if (!best || value.count > best.count) best = value
    }
    return best
  }

  const seen = new Set<string>()
  const points: WeightedPoint[] = []
  for (const place of located) {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) continue
    const key = entityKey(place.name)
    if (!key || seen.has(key)) continue
    seen.add(key)
    const match = matchFor(key)
    points.push({
      name: place.name.trim(),
      lat: place.lat,
      lng: place.lng,
      weight: match?.count ?? 1,
      docs: match?.count ?? 1,
    })
  }
  return points.sort((a, b) => b.weight - a.weight)
}

/** Radii are in map units, not screen pixels: the map is drawn in a 1000×500 box and scaled to the
 * panel, so these are sized to stay visible — and tappable — on a phone-width screen. */
export const MIN_DOT_RADIUS = 6
export const MAX_DOT_RADIUS = 26

/**
 * Radius from weight. The square root keeps a place that appears a hundred times from swallowing the
 * map, and the floor keeps a place seen once from disappearing.
 */
export function dotRadius(weight: number, maxWeight: number): number {
  const safeWeight = Number.isFinite(weight) && weight > 0 ? weight : 1
  const safeMax = Number.isFinite(maxWeight) && maxWeight > 0 ? maxWeight : safeWeight
  // Nothing to compare against means nothing is "the big one": a modest dot, not a maximum blob.
  if (safeMax <= 1) return Number((MIN_DOT_RADIUS + (MAX_DOT_RADIUS - MIN_DOT_RADIUS) * 0.25).toFixed(2))
  const share = Math.sqrt(Math.min(safeWeight, safeMax) / safeMax)
  return Number((MIN_DOT_RADIUS + (MAX_DOT_RADIUS - MIN_DOT_RADIUS) * share).toFixed(2))
}

/**
 * Radii for a whole set of dots. When every place appears the same number of times there is no
 * largest, so they all get the modest size instead of every dot being drawn at the ceiling.
 */
export function dotRadii(points: { weight: number }[]): number[] {
  if (points.length === 0) return []
  const max = points.reduce((highest, point) => Math.max(highest, Number.isFinite(point.weight) ? point.weight : 1), 1)
  const uniform = points.every((point) => point.weight === points[0].weight)
  return points.map((point) => dotRadius(point.weight, uniform ? 1 : max))
}

/** The line above the map: what the dots are and how big the data is. */
export function mapSummary(points: WeightedPoint[]): string {
  if (points.length === 0) return 'No located places yet'
  const total = points.reduce((sum, point) => sum + point.weight, 0)
  const top = points[0]
  return `${points.length} located place${points.length === 1 ? '' : 's'} · ${total} mention${
    total === 1 ? '' : 's'
  } in all · largest: ${top.name} (${top.weight})`
}

/** How many rings the bundled map has, for a sanity check in the UI and the tests. */
export function landRingCount(): number {
  return (world.rings as number[][][]).length
}
