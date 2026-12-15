import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { entityIndex, uid } from '../lib/workspace'
import {
  columnLayout,
  edgeGeometry,
  fitViewport,
  graphBounds,
  invertViewport,
  neighbourhood,
  nodeCenter,
  zoomAt,
  type Viewport,
} from '../lib/canvasGraph'
import type { CanvasLink, CanvasNode, ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
}

const NODE_TYPES: CanvasNode['type'][] = ['doc', 'actor', 'entity-bubble', 'note', 'info-bit']

/** The drawing area is at least this big, so edges away from the origin are never clipped away. */
const MIN_WORLD_WIDTH = 1800
const MIN_WORLD_HEIGHT = 1200
const MARGIN = 240

export function CanvasView({ docs, project, setProject, settings: _settings }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [view, setView] = useState<Viewport>({ x: 24, y: 24, scale: 1 })
  const [newLabel, setNewLabel] = useState('')
  const [newType, setNewType] = useState<CanvasNode['type']>('entity-bubble')
  const [newDocId, setNewDocId] = useState(docs[0]?.id ?? '')
  const [linkSource, setLinkSource] = useState('')
  const [linkTarget, setLinkTarget] = useState('')
  const [linkLabel, setLinkLabel] = useState('')
  const boardRef = useRef<HTMLDivElement | null>(null)
  /** Dragging a node keeps the grabbed point under the finger. */
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null)
  /** Dragging the background moves the whole board. */
  const panRef = useRef<{ startX: number; startY: number; viewX: number; viewY: number } | null>(null)
  /** Every pointer currently down, so two fingers can pinch. */
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchRef = useRef<{ distance: number; scale: number } | null>(null)
  const fittedRef = useRef(false)

  const entities = useMemo(() => entityIndex(docs), [docs])

  const nodes = project.canvasNodes
  const links = project.canvasLinks
  const selected = nodes.find((node) => node.id === selectedId) ?? null

  /** With a node chosen (or hovered), only its own connections stay bright. */
  const focusId = selectedId ?? hoveredId
  const focus = useMemo(() => neighbourhood(links, focusId), [links, focusId])

  const world = useMemo(() => {
    const bounds = graphBounds(nodes)
    return {
      width: Math.max(MIN_WORLD_WIDTH, bounds.maxX + MARGIN),
      height: Math.max(MIN_WORLD_HEIGHT, bounds.maxY + MARGIN),
    }
  }, [nodes])

  const boardSize = () => {
    const rect = boardRef.current?.getBoundingClientRect()
    return { width: rect?.width ?? 800, height: rect?.height ?? 520 }
  }

  const fitToGraph = (list: CanvasNode[] = nodes) => {
    if (list.length === 0) return
    setView(fitViewport(list, boardSize(), 40))
  }

  // The first time a graph exists, show all of it rather than one corner of it.
  useEffect(() => {
    if (fittedRef.current || nodes.length === 0) return
    fittedRef.current = true
    fitToGraph(nodes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes.length])

  // Wheel zoom needs a non-passive listener, or the page scrolls instead of the board zooming.
  useEffect(() => {
    const board = boardRef.current
    if (!board) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = board.getBoundingClientRect()
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
      setView((prev) => zoomAt(prev, factor, point))
    }
    board.addEventListener('wheel', onWheel, { passive: false })
    return () => board.removeEventListener('wheel', onWheel)
  }, [nodes.length])

  const persist = (nextNodes: CanvasNode[], nextLinks: CanvasLink[]) => {
    setProject((prev) => ({
      ...prev,
      canvasNodes: nextNodes,
      canvasLinks: nextLinks,
      updatedAt: new Date().toISOString(),
    }))
  }

  const buildGraph = () => {
    const nextNodes: CanvasNode[] = []
    const nextLinks: CanvasLink[] = []
    docs.slice(0, 24).forEach((doc, i) => {
      nextNodes.push({
        id: `doc-${doc.id}`,
        type: 'doc',
        x: 40 + (i % 3) * 240,
        y: 40 + Math.floor(i / 3) * 210,
        label: doc.file.name,
        refId: doc.id,
        size: 170,
      })
    })
    entities.slice(0, 48).forEach((entity, i) => {
      nextNodes.push({
        id: `entity-${entity.name}`,
        type: 'entity-bubble',
        x: 760 + (i % 4) * 240,
        y: 60 + Math.floor(i / 4) * 190,
        label: entity.name,
        size: 140,
      })
    })
    const entityByName = new Map(entities.map((entity) => [entity.name.toLowerCase(), entity]))
    for (const doc of docs) {
      const docNode = nextNodes.find((node) => node.id === `doc-${doc.id}`)
      if (!docNode) continue
      const names = new Set([
        ...(doc.extraction?.people ?? []),
        ...(doc.extraction?.organizations ?? []),
        ...(doc.extraction?.places ?? []),
        ...(doc.signals ?? []).map((signal) => signal.value),
      ])
      for (const name of names) {
        const entity = entityByName.get(name.toLowerCase())
        if (!entity) continue
        const entityNode = nextNodes.find((node) => node.id === `entity-${entity.name}`)
        if (!entityNode) continue
        nextLinks.push({ id: uid(), sourceId: docNode.id, targetId: entityNode.id, label: 'mentions' })
      }
    }
    // Lay it out straight away: a random pile is what makes a board unreadable.
    const arranged = columnLayout(nextNodes, nextLinks)
    persist(arranged, nextLinks)
    setSelectedId(null)
    window.setTimeout(() => fitToGraph(arranged), 0)
  }

  const arrange = () => {
    const arranged = columnLayout(nodes, links)
    persist(arranged, links)
    window.setTimeout(() => fitToGraph(arranged), 0)
  }

  const addNode = (event: FormEvent) => {
    event.preventDefault()
    const label = newLabel.trim() || (newType === 'doc' ? docs.find((doc) => doc.id === newDocId)?.file.name : '')
    if (!label) return
    const node: CanvasNode = {
      id: uid(),
      type: newType,
      x: 40 + nodes.length * 18,
      y: 420 + (nodes.length % 5) * 24,
      label: label.slice(0, 180),
      refId: newType === 'doc' ? newDocId || undefined : undefined,
      size: 150,
    }
    persist([...nodes, node], links)
    setNewLabel('')
  }

  const addLink = (event: FormEvent) => {
    event.preventDefault()
    if (!linkSource || !linkTarget || linkSource === linkTarget) return
    persist(nodes, [
      ...links,
      { id: uid(), sourceId: linkSource, targetId: linkTarget, label: linkLabel.trim() || 'related' },
    ])
    setLinkLabel('')
  }

  const deleteNode = (id: string) => {
    persist(
      nodes.filter((node) => node.id !== id),
      links.filter((link) => link.sourceId !== id && link.targetId !== id),
    )
    setSelectedId((current) => (current === id ? null : current))
  }

  const deleteLink = (id: string) => persist(nodes, links.filter((link) => link.id !== id))

  const startDrag = (node: CanvasNode, event: React.PointerEvent) => {
    event.stopPropagation()
    const board = boardRef.current
    if (!board) return
    const rect = board.getBoundingClientRect()
    const worldPoint = invertViewport({ x: event.clientX - rect.left, y: event.clientY - rect.top }, view)
    // Record where inside the node the grab happened, so it does not jump under the finger.
    dragRef.current = { id: node.id, offsetX: worldPoint.x - node.x, offsetY: worldPoint.y - node.y }
    board.setPointerCapture?.(event.pointerId)
    setSelectedId(node.id)
  }

  const startPan = (event: React.PointerEvent) => {
    const board = boardRef.current
    if (!board) return
    const rect = board.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    pointersRef.current.set(event.pointerId, point)
    panRef.current = { startX: point.x, startY: point.y, viewX: view.x, viewY: view.y }
    board.setPointerCapture?.(event.pointerId)
  }

  const moveDrag = (event: React.PointerEvent) => {
    const board = boardRef.current
    if (!board) return
    const rect = board.getBoundingClientRect()
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    pointersRef.current.set(event.pointerId, point)

    // Two fingers: pinch to zoom around their midpoint.
    if (pointersRef.current.size === 2) {
      const [first, second] = [...pointersRef.current.values()]
      const distance = Math.hypot(second.x - first.x, second.y - first.y) || 1
      const middle = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
      if (!pinchRef.current) {
        pinchRef.current = { distance, scale: view.scale }
      } else {
        const target = (pinchRef.current.scale * distance) / pinchRef.current.distance
        setView((prev) => zoomAt(prev, target / prev.scale, middle))
      }
      return
    }

    if (dragRef.current) {
      const { id, offsetX, offsetY } = dragRef.current
      const worldPoint = invertViewport(point, view)
      const next = nodes.map((node) =>
        node.id === id ? { ...node, x: Math.round(worldPoint.x - offsetX), y: Math.round(worldPoint.y - offsetY) } : node,
      )
      // Live update: the node follows the pointer and the edges redraw around it.
      setProject((prev) => ({ ...prev, canvasNodes: next }))
      return
    }

    if (panRef.current) {
      const { startX, startY, viewX, viewY } = panRef.current
      setView((prev) => ({ ...prev, x: viewX + (point.x - startX), y: viewY + (point.y - startY) }))
    }
  }

  const endDrag = (event: React.PointerEvent) => {
    pointersRef.current.delete(event.pointerId)
    if (pointersRef.current.size < 2) pinchRef.current = null
    if (dragRef.current) {
      // The node positions are already in state; this writes them through to the vault once.
      dragRef.current = null
      persist(nodes, links)
    }
    panRef.current = null
  }

  const selectedDoc = selected?.refId ? docs.find((doc) => doc.id === selected.refId) : null
  const selectedEntity = selected
    ? entities.find((entity) => entity.name.toLowerCase() === selected.label.toLowerCase())
    : null

  return (
    <div className="workspace-page">
      <div className="card canvas-card">
        <div className="card-head">
          <div>
            <h4>Forensic Canvas</h4>
            <span className="muted tiny">
              {nodes.length} nodes · {links.length} links · drag the background to move · pinch or scroll to zoom · drag a
              node to place it
            </span>
          </div>
          <div className="row">
            <button className="btn small" onClick={buildGraph}>
              Build / refresh graph
            </button>
            <button className="btn small ghost" onClick={arrange} disabled={nodes.length === 0}>
              Straighten
            </button>
          </div>
        </div>

        <div className="canvas-toolbar">
          <form className="inline-form" onSubmit={addNode}>
            <input value={newLabel} onChange={(event) => setNewLabel(event.target.value)} placeholder="New node label" />
            <select value={newType} onChange={(event) => setNewType(event.target.value as CanvasNode['type'])}>
              {NODE_TYPES.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
            {newType === 'doc' && (
              <select value={newDocId} onChange={(event) => setNewDocId(event.target.value)}>
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.file.name}
                  </option>
                ))}
              </select>
            )}
            <button className="btn tiny">Add node</button>
          </form>
          <form className="inline-form" onSubmit={addLink}>
            <select value={linkSource} onChange={(event) => setLinkSource(event.target.value)}>
              <option value="">From…</option>
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </select>
            <select value={linkTarget} onChange={(event) => setLinkTarget(event.target.value)}>
              <option value="">To…</option>
              {nodes.map((node) => (
                <option key={node.id} value={node.id}>
                  {node.label}
                </option>
              ))}
            </select>
            <input value={linkLabel} onChange={(event) => setLinkLabel(event.target.value)} placeholder="Link label" />
            <button className="btn tiny">Add link</button>
          </form>
          <div className="row">
            <button
              className="btn tiny ghost"
              aria-label="Zoom out"
              onClick={() =>
                setView((prev) => zoomAt(prev, 1 / 1.2, { x: boardSize().width / 2, y: boardSize().height / 2 }))
              }
            >
              −
            </button>
            <span className="muted tiny">{Math.round(view.scale * 100)}%</span>
            <button
              className="btn tiny ghost"
              aria-label="Zoom in"
              onClick={() =>
                setView((prev) => zoomAt(prev, 1.2, { x: boardSize().width / 2, y: boardSize().height / 2 }))
              }
            >
              +
            </button>
            <button className="btn tiny ghost" onClick={() => fitToGraph()} disabled={nodes.length === 0}>
              Fit
            </button>
            <button
              className="btn tiny ghost"
              onClick={() => {
                setSelectedId(null)
                setView({ x: 24, y: 24, scale: 1 })
              }}
            >
              Reset view
            </button>
          </div>
        </div>

        {nodes.length === 0 ? (
          <div className="empty-inline">
            <h5>The canvas is empty</h5>
            <p className="muted tiny">Build a graph from the vault, or add nodes and links manually.</p>
            <button className="btn small" onClick={buildGraph}>
              Build graph
            </button>
          </div>
        ) : (
          <div className="canvas-layout">
            <div
              className="canvas-board"
              ref={boardRef}
              onPointerDown={startPan}
              onPointerMove={moveDrag}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              <div
                className="canvas-world"
                style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
              >
                <svg className="canvas-links" width={world.width} height={world.height}>
                  <defs>
                    <marker
                      id="canvas-arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M0,0 L10,5 L0,10 z" className="canvas-arrow-head" />
                    </marker>
                  </defs>
                  {links.map((link) => {
                    const source = nodes.find((node) => node.id === link.sourceId)
                    const target = nodes.find((node) => node.id === link.targetId)
                    if (!source || !target) return null
                    const geometry = edgeGeometry(source, target)
                    const isActive = focus.links.has(link.id)
                    const isDim = Boolean(focusId) && !isActive
                    return (
                      <g key={link.id} className={`canvas-edge${isActive ? ' is-active' : ''}${isDim ? ' is-dim' : ''}`}>
                        <line
                          x1={geometry.x1}
                          y1={geometry.y1}
                          x2={geometry.x2}
                          y2={geometry.y2}
                          className="canvas-line"
                          markerEnd="url(#canvas-arrow)"
                        />
                        {/* Labels only on the bright links, so a busy board stays readable. */}
                        {isActive && link.label && (
                          <text x={geometry.midX} y={geometry.midY - 4} className="canvas-link-label">
                            {link.label}
                          </text>
                        )}
                      </g>
                    )
                  })}
                </svg>
                {nodes.map((node) => {
                  const isSelected = selectedId === node.id
                  const isDim = Boolean(focusId) && !focus.nodes.has(node.id)
                  return (
                    <div
                      key={node.id}
                      className={`canvas-node ${node.type}${isSelected ? ' selected' : ''}${isDim ? ' is-dim' : ''}`}
                      style={{ left: node.x, top: node.y, width: node.size ?? 150 }}
                      onPointerDown={(event) => startDrag(node, event)}
                      onPointerEnter={() => setHoveredId(node.id)}
                      onPointerLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                      onClick={(event) => {
                        event.stopPropagation()
                        setSelectedId(node.id)
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`${node.type}: ${node.label}`}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') setSelectedId(node.id)
                      }}
                    >
                      <span className="canvas-node-type">{node.type}</span>
                      <span className="canvas-node-label">{node.label}</span>
                      <button
                        className="canvas-node-delete"
                        title="Delete node"
                        onClick={(event) => {
                          event.stopPropagation()
                          deleteNode(node.id)
                        }}
                      >
                        ×
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>

            <aside className="canvas-inspector">
              <h5>Inspector</h5>
              <div className="canvas-legend">
                <span className="canvas-node-type doc">doc</span> a document
                <span className="canvas-node-type entity-bubble">entity</span> a person, organization or place
                <span className="canvas-node-type note">note</span> your own note
                <span className="canvas-edge-sample" aria-hidden="true" /> an arrow is a link — its label appears when
                the node is selected
              </div>
              {selected ? (
                <>
                  <span className={`canvas-node-type ${selected.type}`}>{selected.type}</span>
                  <h6>{selected.label}</h6>
                  <p className="muted tiny">
                    {focus.links.size} connection{focus.links.size === 1 ? '' : 's'} · at{' '}
                    {nodeCenter(selected).x.toFixed(0)}, {nodeCenter(selected).y.toFixed(0)} on the board
                  </p>
                  {selectedDoc ? (
                    <div className="canvas-doc-detail">
                      <p className="muted tiny">{selectedDoc.file.name}</p>
                      {(selectedDoc.extraction?.keyValues ?? []).slice(0, 12).map((kv) => (
                        <div key={kv.key} className="kv-row">
                          <b>{kv.key}</b>
                          <span>{kv.value}</span>
                        </div>
                      ))}
                      <p>
                        <b>Facts</b>
                        <ul>
                          {(selectedDoc.facts ?? []).length ? (
                            selectedDoc.facts!.map((fact) => <li key={fact}>{fact}</li>)
                          ) : (
                            <li className="muted">None</li>
                          )}
                        </ul>
                      </p>
                      <p>
                        <b>Signals</b>
                        <ul>
                          {(selectedDoc.signals ?? []).length ? (
                            selectedDoc.signals!.map((signal) => (
                              <li key={signal.id}>
                                {signal.category}: {signal.value}
                              </li>
                            ))
                          ) : (
                            <li className="muted">None</li>
                          )}
                        </ul>
                      </p>
                      <details>
                        <summary>Text excerpt</summary>
                        <pre>{(selectedDoc.text ?? '').slice(0, 4000)}</pre>
                      </details>
                    </div>
                  ) : selectedEntity ? (
                    <div className="canvas-doc-detail">
                      <p className="muted tiny">
                        {selectedEntity.docs.size} document{selectedEntity.docs.size === 1 ? '' : 's'}
                      </p>
                      <ul>
                        {[...selectedEntity.docs].map((name) => (
                          <li key={name}>{name}</li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="muted tiny">No document or entity metadata for this node.</p>
                  )}
                  <div className="row">
                    <button className="btn tiny ghost" onClick={() => deleteNode(selected.id)}>
                      Delete node
                    </button>
                    <button className="btn tiny ghost" onClick={() => fitToGraph()}>
                      Show whole graph
                    </button>
                  </div>
                </>
              ) : (
                <p className="muted tiny">
                  Select a node to see its document, its connections — and to brighten just its links.
                </p>
              )}
              <div className="canvas-link-list">
                <b>Links ({focusId ? focus.links.size : links.length})</b>
                <ul>
                  {links.length === 0 && <li className="muted">No links.</li>}
                  {links
                    .filter((link) => !focusId || focus.links.has(link.id))
                    .slice(0, 40)
                    .map((link) => {
                      const source = nodes.find((node) => node.id === link.sourceId)
                      const target = nodes.find((node) => node.id === link.targetId)
                      return (
                        <li key={link.id}>
                          <span>
                            {source?.label ?? '?'} → {target?.label ?? '?'} {link.label ? `· ${link.label}` : ''}
                          </span>
                          <button className="btn tiny ghost" onClick={() => deleteLink(link.id)}>
                            Remove
                          </button>
                        </li>
                      )
                    })}
                </ul>
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  )
}
