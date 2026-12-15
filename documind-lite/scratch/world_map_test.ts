import { readFileSync } from 'node:fs'
import {
  dotRadii,
  dotRadius,
  graticule,
  landPaths,
  landRingCount,
  mapSummary,
  MAX_DOT_RADIUS,
  MIN_DOT_RADIUS,
  project,
  ringPath,
  unproject,
  weightedPoints,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../src/lib/worldMap.ts'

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
const near = (a: number, b: number, tolerance = 0.51) => Math.abs(a - b) <= tolerance

// 1. The projection puts the world where it should be, and never off the canvas.
check('0,0 is the middle of the canvas', project({ lat: 0, lng: 0 }), { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2 })
check('the north pole is the top edge', project({ lat: 90, lng: 0 }).y, 0)
check('the south pole is the bottom edge', project({ lat: -90, lng: 0 }).y, WORLD_HEIGHT)
check('the antimeridian is the right edge', project({ lat: 0, lng: 180 }).x, WORLD_WIDTH)
check('Shawnee, OK lands in the left half', near(project({ lat: 35.33, lng: -96.92 }).x, 230, 8), true)
checkTrue('a nonsense latitude is clamped, not drawn off-canvas', project({ lat: 999, lng: 0 }).y === 0)
checkTrue('a nonsense longitude is clamped', project({ lat: 0, lng: -500 }).x === 0)
checkTrue('NaN does not produce NaN coordinates', project({ lat: Number.NaN, lng: Number.NaN }).x === WORLD_WIDTH / 2)
checkTrue('the projection round-trips', near(unproject(project({ lat: 35.33, lng: -96.92 })).lat, 35.33) && near(unproject(project({ lat: 35.33, lng: -96.92 })).lng, -96.92))

// 2. Paths.
const square = ringPath([[0, 0], [10, 0], [10, 10], [0, 10]])
checkTrue('a ring becomes a closed path', square.startsWith('M') && square.trim().endsWith('Z'))
check('too few points make no path', ringPath([[0, 0], [1, 1]]), '')
check('an empty ring makes no path', ringPath([]), '')
const crossing = ringPath([[-179, 0], [179, 0], [179, 10], [-179, 10]])
const strokes = crossing.match(/M[^M]*/g) ?? []
check('a ring crossing the antimeridian is split, not smeared', strokes.length, 3)
checkTrue(
  'no stroke crosses the map',
  strokes.every((stroke) => {
    const xs = [...stroke.matchAll(/[ML]([-\d.]+) /g)].map((match) => Number(match[1]))
    return xs.every((x, index) => index === 0 || Math.abs(x - xs[index - 1]) <= WORLD_WIDTH / 2)
  }),
)
checkTrue('every land path is closed', landPaths().every((path) => path.trim().endsWith('Z')))
checkTrue(`the bundled map has real land (${landRingCount()} rings)`, landRingCount() > 100)
checkTrue('the graticule draws lines', graticule().length >= 5 && graticule().every((line) => line.startsWith('M')))

// 3. Weights decide the dot size.
check('the smallest weight gets the floor', dotRadius(1, 100), MIN_DOT_RADIUS + (MAX_DOT_RADIUS - MIN_DOT_RADIUS) * 0.1)
check('the largest weight gets the ceiling', dotRadius(100, 100), MAX_DOT_RADIUS)
checkTrue('a heavier place is drawn bigger', dotRadius(50, 100) > dotRadius(10, 100))
checkTrue('the floor keeps a single mention visible', dotRadius(1, 100) >= MIN_DOT_RADIUS)
checkTrue('a zero weight is treated as one', dotRadius(0, 100) === dotRadius(1, 100))
checkTrue('a nonsense weight does not break the scale', Number.isFinite(dotRadius(Number.NaN, 100)))
checkTrue('a uniform set gets modest dots, not ceilings', dotRadii([{ weight: 3 }, { weight: 3 }]).every((radius) => radius < MAX_DOT_RADIUS))
checkTrue('a varied set still scales by weight', dotRadii([{ weight: 9 }, { weight: 1 }])[0] > dotRadii([{ weight: 9 }, { weight: 1 }])[1])
checkTrue('an empty set has no radii', dotRadii([]).length === 0)
checkTrue('a single place gets a modest dot, not a screen full of maximum blobs', dotRadius(5, 1) < MAX_DOT_RADIUS)
checkTrue('the largest in a varied set still reaches the ceiling', dotRadius(9, 9) === MAX_DOT_RADIUS)
checkTrue('the growth is sub-linear (concave: each unit of weight adds less than the last)', dotRadius(2, 100) - dotRadius(1, 100) > dotRadius(100, 100) - dotRadius(99, 100))

// 4. Places are matched to how often they appear, by the same identity the extraction uses.
const points = weightedPoints(
  [
    { name: 'Tulsa', lat: 36.15, lng: -95.99 },
    { name: 'tulsa', lat: 36.15, lng: -95.99 },
    { name: 'Shawnee, OK', lat: 35.33, lng: -96.92 },
    { name: 'Nowhere', lat: Number.NaN, lng: 0 },
  ],
  [
    { name: 'Tulsa', count: 7 },
    { name: 'TULSA', count: 3 },
    { name: 'Oklahoma City', count: 20 },
  ],
)
check('a case-duplicated place is one dot', points.filter((point) => /tulsa/i.test(point.name)).length, 1)
check('counts for the same place are added up', points.find((point) => /tulsa/i.test(point.name))?.weight, 10)
check('a place with no matches still gets a dot of weight one', points.find((point) => point.name === 'Shawnee, OK')?.weight, 1)
check('a point without coordinates is dropped', points.some((point) => point.name === 'Nowhere'), false)
check('the heaviest place is first', points[0].name, 'Tulsa')
check('an unlocated place never appears on the map', points.length, 2)

// The corpus names a place with its state; the pin does not. They are the same place.
const matched = weightedPoints(
  [{ name: 'Tulsa', lat: 36.15, lng: -95.99 }],
  [{ name: 'Tulsa, Oklahoma', count: 2 }],
)
check('a pin matches the corpus name that contains it', matched[0].weight, 2)
const matchedLong = weightedPoints(
  [{ name: 'Tulsa, Oklahoma, USA', lat: 36.15, lng: -95.99 }],
  [{ name: 'Tulsa', count: 5 }],
)
check('a pin for a longer name matches the shorter corpus name', matchedLong[0].weight, 5)
const unmatched = weightedPoints([{ name: 'Margate', lat: 51.39, lng: 1.38 }], [{ name: 'Tulsa', count: 5 }])
check('a genuinely different place is not matched', unmatched[0].weight, 1)
checkTrue('the weight drives the size', dotRadii([{ weight: matched[0].weight }, { weight: unmatched[0].weight }])[0] > dotRadii([{ weight: matched[0].weight }, { weight: unmatched[0].weight }])[1])
// A manual pin carries its own count of one; the documents that name the place must win.
const shadowed = weightedPoints(
  [{ name: 'Tulsa', lat: 36.15, lng: -95.99 }],
  [
    { name: 'Tulsa', count: 1 },
    { name: 'Tulsa, Oklahoma', count: 6 },
  ],
)
check('a placeholder count never shadows the real mentions', shadowed[0].weight, 6)

// 5. The summary describes the dots.
checkTrue('the summary counts places and mentions', /2 located places · 11 mentions in all/.test(mapSummary(points)))
checkTrue('the summary names the largest', /largest: Tulsa \(10\)/.test(mapSummary(points)))
check('an empty map says so', mapSummary([]), 'No located places yet')

// 6. The bundled geometry file is what the app ships: real coordinates, no placeholders.
const world = JSON.parse(readFileSync('src/assets/world.json', 'utf8'))
checkTrue('the file declares its source', /Natural Earth/.test(world.source))
checkTrue(
  'every coordinate is a real lat/lng pair',
  (world.rings as number[][][]).every((ring) =>
    ring.every((point) => point.length === 2 && point[0] >= -180.1 && point[0] <= 180.1 && point[1] >= -90.1 && point[1] <= 90.1),
  ),
)
checkTrue('every ring has enough points to draw', (world.rings as number[][][]).every((ring) => ring.length >= 4))
checkTrue('the file is small enough to bundle', readFileSync('src/assets/world.json', 'utf8').length < 200_000)

console.log(failures === 0 ? '\nPASS: offline world map (projection, geometry, weighted dots)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
