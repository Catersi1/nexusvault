import {
  applyViewport,
  columnLayout,
  degreeOf,
  edgeGeometry,
  fitViewport,
  graphBounds,
  invertViewport,
  MAX_SCALE,
  MIN_SCALE,
  neighbourhood,
  nodeCenter,
  zoomAt,
} from '../src/lib/canvasGraph.ts'
import type { CanvasLink, CanvasNode } from '../src/types.ts'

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
const near = (a: number, b: number, tolerance = 0.001) => Math.abs(a - b) <= tolerance

const node = (id: string, x: number, y: number, type: CanvasNode['type'] = 'entity-bubble', label = id): CanvasNode =>
  ({ id, type, x, y, label, size: 100 })

const link = (id: string, sourceId: string, targetId: string, label = 'mentions'): CanvasLink =>
  ({ id, sourceId, targetId, label })

// 1. The transform round-trips, so screen↔world conversions cannot drift.
const view = { x: 30, y: -12, scale: 1.4 }
const world = { x: 210, y: 96 }
checkTrue('world → screen → world comes back', (() => {
  const back = invertViewport(applyViewport(world, view), view)
  return near(back.x, world.x) && near(back.y, world.y)
})())

// 2. Zooming keeps the point under the cursor still — the thing that makes a board usable.
const cursor = { x: 400, y: 300 }
const before = applyViewport(world, view)
const zoomed = zoomAt(view, 1.2, before)
const after = applyViewport(world, zoomed)
checkTrue('the point under the cursor does not move', near(after.x, before.x, 0.01) && near(after.y, before.y, 0.01))
checkTrue('zooming in raises the scale', zoomed.scale > view.scale)
checkTrue('zooming out lowers the scale', zoomAt(view, 0.5, cursor).scale < view.scale)
check('the scale is capped at the maximum', zoomAt({ x: 0, y: 0, scale: MAX_SCALE }, 3, cursor).scale, MAX_SCALE)
check('the scale is floored at the minimum', zoomAt({ x: 0, y: 0, scale: MIN_SCALE }, 0.1, cursor).scale, MIN_SCALE)

// 3. Bounds and fit-to-graph.
check('an empty graph has no size', graphBounds([]), { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 })
const nodes = [node('a', 0, 0), node('b', 400, 200), node('c', 120, 300)]
const bounds = graphBounds(nodes)
check('bounds cover every node', [bounds.minX, bounds.minY], [0, 0])
checkTrue('bounds include the node box, not just its corner', bounds.maxX === 500 && bounds.maxY === 364)

const board = { width: 800, height: 500 }
const fitted = fitViewport(nodes, board, 40)
const onScreen = nodes.map((n) => applyViewport(n, fitted))
checkTrue('every node is inside the board after fitting', onScreen.every((p) => p.x >= 0 && p.y >= 0))
checkTrue('fitted nodes leave the right margin', onScreen.every((p) => p.x + 100 * fitted.scale <= board.width + 0.5))
const corner = applyViewport({ x: bounds.maxX, y: bounds.maxY }, fitted)
checkTrue('the far corner is inside the board too', corner.x <= board.width + 0.5 && corner.y <= board.height + 0.5)
checkTrue('fitting a small graph does not shrink it absurdly', fitViewport([node('tiny', 0, 0)], board).scale > 1)
checkTrue('a board with no size falls back to a sane viewport', fitViewport(nodes, { width: 0, height: 0 }).scale === 1)
check('fitting an empty graph is safe', fitViewport([], board), { x: 40, y: 40, scale: 1 })

// 4. Edge geometry: the line leaves one box and meets the other, instead of running under them.
const geometry = edgeGeometry(node('left', 0, 0), node('right', 400, 0))
checkTrue('the line starts at the source box edge, not its centre', geometry.x1 > nodeCenter(node('left', 0, 0)).x)
checkTrue('the line ends at the target box edge', geometry.x2 < nodeCenter(node('right', 400, 0)).x)
checkTrue('the line is horizontal between two aligned nodes', near(geometry.y1, geometry.y2))
checkTrue('the label midpoint sits between them', geometry.midX > geometry.x1 && geometry.midX < geometry.x2)
check('a zero-length line does not divide by zero', Number.isFinite(edgeGeometry(node('a', 10, 10), node('b', 10, 10)).length), true)

// 5. Neighbours: the highlight that makes connections obvious.
const links = [link('l1', 'a', 'b'), link('l2', 'a', 'c'), link('l3', 'b', 'd')]
const near1 = neighbourhood(links, 'a')
check('the selected node is included', [...near1.nodes].sort(), ['a', 'b', 'c'])
check('only its own links are included', [...near1.links].sort(), ['l1', 'l2'])
check('nothing selected means nothing highlighted', [...neighbourhood(links, null).nodes], [])
checkTrue('every node is highlighted when everything is connected', neighbourhood([link('l4', 'x', 'y')], 'x').nodes.has('y'))
const degrees = degreeOf(links)
check('degree counts each end', degrees.get('a'), 2)
check('a leaf has degree one', degrees.get('c'), 1)
check('a node with no links has no degree', degrees.get('zzz'), undefined)

// 6. Auto-layout arranges docs left and the named things right, deterministically.
const messy = [
  node('doc-1', 900, 900, 'doc', 'invoice.txt'),
  node('doc-2', 20, 700, 'doc', 'memo.txt'),
  node('ent-1', 640, 10, 'entity-bubble', 'Marcus Webb'),
  node('ent-2', 12, 12, 'entity-bubble', 'Dana Reed'),
  node('ent-3', 500, 500, 'note', 'Note'),
]
const layoutLinks = [link('a', 'doc-1', 'ent-1'), link('b', 'doc-1', 'ent-2'), link('c', 'doc-2', 'ent-2')]
const placed = columnLayout(messy, layoutLinks, { leftX: 60, rightX: 620, topY: 60, gapY: 110 })
const placedById = new Map(placed.map((n) => [n.id, n]))
checkTrue('documents sit in the left column', placed.filter((n) => n.type === 'doc').every((n) => n.x === 60))
checkTrue('everything else sits to the right of the documents', placed.filter((n) => n.type !== 'doc').every((n) => n.x >= 620))
checkTrue('the most connected document is first', placedById.get('doc-1')!.y < placedById.get('doc-2')!.y)
checkTrue('the most connected entity is first', placedById.get('ent-2')!.y < placedById.get('ent-1')!.y)
checkTrue('no two nodes are stacked on the same spot', new Set(placed.map((n) => `${n.x},${n.y}`)).size === placed.length)
check('labels and types are untouched', placedById.get('doc-1')!.label, 'invoice.txt')
checkTrue('layout is deterministic', JSON.stringify(columnLayout(messy, layoutLinks)) === JSON.stringify(columnLayout(messy, layoutLinks)))
check('an empty board lays out to nothing', columnLayout([], []), [])

console.log(failures === 0 ? '\nPASS: canvas graph (pan, zoom, fit, edges, neighbourhood, layout)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
