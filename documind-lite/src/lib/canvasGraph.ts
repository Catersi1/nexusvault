import type { CanvasLink, CanvasNode } from '../types'

/** The pan/zoom of the board: world → screen is `p * scale + offset`. */
export interface Viewport {
  x: number
  y: number
  scale: number
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
}

export const MIN_SCALE = 0.25
export const MAX_SCALE = 2.5

const clampScale = (scale: number): number =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number.isFinite(scale) ? scale : 1))

/** Default node box, so geometry works even when a node has no explicit size. */
export const nodeWidth = (node: CanvasNode): number => node.size ?? 150
export const NODE_HEIGHT = 64

export const nodeCenter = (node: CanvasNode): { x: number; y: number } => ({
  x: node.x + nodeWidth(node) / 2,
  y: node.y + NODE_HEIGHT / 2,
})

export const applyViewport = (point: { x: number; y: number }, view: Viewport) => ({
  x: point.x * view.scale + view.x,
  y: point.y * view.scale + view.y,
})

export const invertViewport = (point: { x: number; y: number }, view: Viewport) => ({
  x: (point.x - view.x) / view.scale,
  y: (point.y - view.y) / view.scale,
})

/**
 * Zoom while keeping the point under the cursor where it is on screen — otherwise every wheel tick
 * throws the graph sideways and the board feels unmanageable.
 */
export function zoomAt(view: Viewport, factor: number, screenPoint: { x: number; y: number }): Viewport {
  const scale = clampScale(view.scale * factor)
  const world = invertViewport(screenPoint, view)
  return {
    scale,
    x: screenPoint.x - world.x * scale,
    y: screenPoint.y - world.y * scale,
  }
}

/** How much space the graph needs. */
export function graphBounds(nodes: CanvasNode[]): Bounds {
  if (nodes.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of nodes) {
    minX = Math.min(minX, node.x)
    minY = Math.min(minY, node.y)
    maxX = Math.max(maxX, node.x + nodeWidth(node))
    maxY = Math.max(maxY, node.y + NODE_HEIGHT)
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

/** A viewport that shows the whole graph inside the board, with a margin. */
export function fitViewport(
  nodes: CanvasNode[],
  board: { width: number; height: number },
  padding = 40,
): Viewport {
  if (nodes.length === 0) return { x: padding, y: padding, scale: 1 }
  if (board.width <= 0 || board.height <= 0) return { x: padding, y: padding, scale: 1 }
  const bounds = graphBounds(nodes)
  const usableWidth = Math.max(1, board.width - padding * 2)
  const usableHeight = Math.max(1, board.height - padding * 2)
  const scale = clampScale(Math.min(usableWidth / Math.max(1, bounds.width), usableHeight / Math.max(1, bounds.height)))
  return {
    scale,
    x: padding + (usableWidth - bounds.width * scale) / 2 - bounds.minX * scale,
    y: padding + (usableHeight - bounds.height * scale) / 2 - bounds.minY * scale,
  }
}

/**
 * The line between two nodes, trimmed to their edges so it leaves one box and meets the other instead
 * of running underneath them, plus the midpoint for the label.
 */
export function edgeGeometry(source: CanvasNode, target: CanvasNode) {
  const from = nodeCenter(source)
  const to = nodeCenter(target)
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const ux = dx / length
  const uy = dy / length
  // Distance from each centre to its box edge along the line.
  const exitX = Math.abs(ux) > 0.0001 ? nodeWidth(source) / 2 / Math.abs(ux) : Infinity
  const exitY = Math.abs(uy) > 0.0001 ? NODE_HEIGHT / 2 / Math.abs(uy) : Infinity
  const startPad = Math.min(exitX, exitY)
  const enterX = Math.abs(ux) > 0.0001 ? nodeWidth(target) / 2 / Math.abs(ux) : Infinity
  const enterY = Math.abs(uy) > 0.0001 ? NODE_HEIGHT / 2 / Math.abs(uy) : Infinity
  const endPad = Math.min(enterX, enterY)
  const start = { x: from.x + ux * Math.min(startPad, length / 2), y: from.y + uy * Math.min(startPad, length / 2) }
  const end = { x: to.x - ux * Math.min(endPad, length / 2), y: to.y - uy * Math.min(endPad, length / 2) }
  return {
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    midX: (start.x + end.x) / 2,
    midY: (start.y + end.y) / 2,
    length,
  }
}

export interface Neighbourhood {
  nodes: Set<string>
  links: Set<string>
}

/**
 * The node itself, everything it is joined to, and those links. This is what makes a dense board
 * readable: with a node selected, only its own connections stay bright.
 */
export function neighbourhood(links: CanvasLink[], nodeId: string | null): Neighbourhood {
  const nodes = new Set<string>()
  const linkIds = new Set<string>()
  if (!nodeId) return { nodes, links: linkIds }
  nodes.add(nodeId)
  for (const link of links) {
    if (link.sourceId !== nodeId && link.targetId !== nodeId) continue
    linkIds.add(link.id)
    nodes.add(link.sourceId)
    nodes.add(link.targetId)
  }
  return { nodes, links: linkIds }
}

/** How many links touch each node. */
export function degreeOf(links: CanvasLink[]): Map<string, number> {
  const degree = new Map<string, number>()
  for (const link of links) {
    degree.set(link.sourceId, (degree.get(link.sourceId) ?? 0) + 1)
    degree.set(link.targetId, (degree.get(link.targetId) ?? 0) + 1)
  }
  return degree
}

/**
 * A deterministic arrangement: documents in the left column, everything they name in the right, each
 * column ordered by how connected a node is. Auto-layout is what turns a random pile into a map.
 */
export function columnLayout(
  nodes: CanvasNode[],
  links: CanvasLink[],
  options: { leftX?: number; rightX?: number; topY?: number; gapY?: number; columnWidth?: number } = {},
): CanvasNode[] {
  const leftX = options.leftX ?? 60
  const rightX = options.rightX ?? 620
  const topY = options.topY ?? 60
  const gapY = options.gapY ?? 110
  const columnWidth = options.columnWidth ?? 420
  const degree = degreeOf(links)

  const left = nodes.filter((node) => node.type === 'doc')
  const right = nodes.filter((node) => node.type !== 'doc')
  const rank = (node: CanvasNode) => degree.get(node.id) ?? 0
  const order = (list: CanvasNode[]) =>
    [...list].sort((a, b) => rank(b) - rank(a) || a.label.localeCompare(b.label))

  const placed = new Map<string, CanvasNode>()
  order(left).forEach((node, index) => {
    placed.set(node.id, { ...node, x: leftX, y: topY + index * gapY, size: columnWidth })
  })
  const rowsPerColumn = Math.max(1, Math.ceil(Math.max(1, order(right).length) / 2))
  order(right).forEach((node, index) => {
    const column = Math.floor(index / rowsPerColumn)
    placed.set(node.id, {
      ...node,
      x: rightX + column * 480,
      y: topY + (index % rowsPerColumn) * gapY,
      size: columnWidth,
    })
  })
  return nodes.map((node) => placed.get(node.id) ?? node)
}
