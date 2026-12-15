import { dotRadii, landPaths, MIN_DOT_RADIUS, WORLD_HEIGHT, WORLD_WIDTH, graticule, axes, project, type WeightedPoint } from '../lib/worldMap'

interface Props {
  points: WeightedPoint[]
  /** The place currently selected in the list below, so its dot stands out. */
  selected?: string
  onSelect?: (name: string) => void
}

const LAND = landPaths()
const GRATICULE = graticule()
const AXES = axes()

/**
 * The offline world map: bundled coastlines drawn as SVG, with one red dot per located place whose
 * radius grows with how often that place appears in the app's own data. No tiles, no network.
 */
export function WorldMap({ points, selected, onSelect }: Props) {
  const radii = dotRadii(points)
  // Only the biggest few are labelled; on a phone-width map a name per dot is unreadable, and the
  // tooltip plus the selected-place line below the map carry the detail.
  const labelled = new Set(points.slice(0, 3).map((point) => point.name))
  const radiusOf = (index: number) => radii[index] ?? MIN_DOT_RADIUS

  return (
    <div className="world-map-wrap">
      <svg
        className="world-map"
        viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`Offline world map with ${points.length} located place${points.length === 1 ? '' : 's'}`}
      >
        <rect className="world-ocean" x={0} y={0} width={WORLD_WIDTH} height={WORLD_HEIGHT} />
        <g className="world-land">
          {LAND.map((d, index) => (
            <path key={index} d={d} />
          ))}
        </g>
        <g className="world-graticule">
          {GRATICULE.map((d, index) => (
            <path key={index} d={d} />
          ))}
        </g>
        <g className="world-axes">
          {AXES.map((d, index) => (
            <path key={index} d={d} />
          ))}
        </g>
        <g className="world-dots">
          {points.map((point, index) => {
            const { x, y } = project(point)
            const radius = radiusOf(index)
            const isSelected = Boolean(selected) && selected?.toLowerCase() === point.name.toLowerCase()
            return (
              <circle
                key={`${point.name}-${point.lat}-${point.lng}`}
                className={`world-dot${isSelected ? ' selected' : ''}`}
                cx={x}
                cy={y}
                r={radius}
                onClick={() => onSelect?.(point.name)}
                role={onSelect ? 'button' : undefined}
                tabIndex={onSelect ? 0 : undefined}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') onSelect?.(point.name)
                }}
                aria-label={`${point.name}: ${point.weight} mention${point.weight === 1 ? '' : 's'}`}
              >
                <title>{`${point.name} — ${point.weight} mention${point.weight === 1 ? '' : 's'} in this system`}</title>
              </circle>
            )
          })}
          {points.map((point, index) => {
            if (!labelled.has(point.name)) return null
            const { x, y } = project(point)
            return (
              <text
                key={`label-${point.name}`}
                className="world-dot-label"
                x={x}
                y={y - radiusOf(index) - 3}
                textAnchor="middle"
              >
                {point.name}
              </text>
            )
          })}
        </g>
      </svg>
      <p className="muted tiny world-map-note">
        Offline map — coastlines are bundled with the app, so it works with no connection. Dot size grows with how
        often a place appears in your documents; the largest is {points[0]?.name ?? '—'}.
      </p>
    </div>
  )
}
