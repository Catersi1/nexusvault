import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { downloadJson, projectLocations } from '../lib/workspace'
import { entityKey } from '../lib/entityClean'
import { lookupPlaces } from '../lib/gazetteer'
import { mapSummary, weightedPoints } from '../lib/worldMap'
import { WorldMap } from './WorldMap'
import type { LocationPoint, ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
}

interface ExtractedPlace {
  name: string
  docs: Set<string>
}

/**
 * Places from the documents, merged so "Tulsa" and "Tulsa, Oklahoma" are one place, plus the manual
 * locations the user pinned. The containment merge is why this is shared rather than re-derived here.
 */
function extractPlaces(docs: WorkspaceDoc[], project: ProjectState): ExtractedPlace[] {
  const manual: ExtractedPlace[] = project.locations.map((location) => ({
    name: location.name,
    docs: new Set(['(manual)']),
  }))
  const manualKeys = new Set(project.locations.map((location) => entityKey(location.name)))
  const derived: ExtractedPlace[] = projectLocations(docs)
    .filter((place) => !manualKeys.has(entityKey(place.name)))
    .map((place) => ({ name: place.name, docs: place.docs }))
  return [...derived, ...manual].sort((a, b) => b.docs.size - a.docs.size || a.name.localeCompare(b.name))
}

const SOURCE_LABEL: Record<NonNullable<LocationPoint['source']>, string> = {
  gazetteer: 'offline',
  online: 'online',
  manual: 'manual',
}

const mapsSearch = (query: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
const mapsPoint = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`

export function LocationsView({ docs, project, setProject, settings: _settings }: Props) {
  const [name, setName] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [selectedPlace, setSelectedPlace] = useState('')

  const places = extractPlaces(docs, project)
  const manual = project.locations
  const locatedKeys = new Set(manual.map((l) => entityKey(l.name)))
  const unlocated = places.filter((p) => !locatedKeys.has(entityKey(p.name)))

  const saveLocation = (next: LocationPoint[]) => {
    setProject((prev) => ({ ...prev, locations: next, updatedAt: new Date().toISOString() }))
  }

  /**
   * Locate everything the bundled gazetteer knows, with no network at all, so the map is populated
   * the moment the tab opens. Only the places it misses are left for the online geocoder.
   */
  const autoSignature = unlocated.map((place) => place.name).join('|')
  const lastAutoSignature = useRef('')
  useEffect(() => {
    if (!autoSignature || autoSignature === lastAutoSignature.current) return
    const { resolved } = lookupPlaces(unlocated.map((place) => place.name))
    const known = new Set(manual.map((l) => entityKey(l.name)))
    const fresh = resolved.filter((hit) => !known.has(entityKey(hit.name)))
    if (fresh.length === 0) {
      lastAutoSignature.current = autoSignature
      return
    }
    lastAutoSignature.current = autoSignature
    saveLocation([
      ...manual,
      ...fresh.map((hit) => ({ name: hit.name, lat: hit.lat, lng: hit.lng, source: 'gazetteer' as const })),
    ])
    setMessage(
      `Located ${fresh.length} place${fresh.length === 1 ? '' : 's'} offline from the bundled gazetteer — no network used.`,
    )
    // saveLocation/setMessage are stable enough for this one-shot pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSignature])

  const addManual = (e: FormEvent) => {
    e.preventDefault()
    const latitude = Number(lat)
    const longitude = Number(lng)
    if (!name.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      setMessage('Enter a name and valid latitude/longitude.')
      return
    }
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      setMessage('Latitude must be −90 to 90 and longitude −180 to 180.')
      return
    }
    saveLocation([...manual, { name: name.trim(), lat: latitude, lng: longitude, source: 'manual' }])
    setName('')
    setLat('')
    setLng('')
    setMessage('Manual location added.')
  }

  const geocodeOne = async (place: string) => {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(place)}`
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`Nominatim returned ${res.status}`)
    const data = (await res.json()) as { lat?: string; lon?: string; display_name?: string }[]
    const hit = data[0]
    if (!hit?.lat || !hit.lon) throw new Error('No match found')
    return { lat: Number(hit.lat), lng: Number(hit.lon), displayName: hit.display_name ?? place }
  }

  const locateOne = async (place: string) => {
    setBusy(true)
    setMessage('')
    try {
      const hit = await geocodeOne(place)
      const key = entityKey(place)
      const existing = manual.find((l) => entityKey(l.name) === key)
      const next = existing
        ? manual.map((l) => (entityKey(l.name) === key ? { ...l, lat: hit.lat, lng: hit.lng, source: 'online' as const } : l))
        : [...manual, { name: place, lat: hit.lat, lng: hit.lng, source: 'online' as const }]
      saveLocation(next)
      setMessage(`Located “${place}” at ${hit.lat.toFixed(4)}, ${hit.lng.toFixed(4)}.`)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not locate this place.')
    } finally {
      setBusy(false)
    }
  }

  /** The online pass is now only for what the offline gazetteer could not answer. */
  const locateAll = async () => {
    const missed = unlocated.filter((place) => !lookupPlaces([place.name]).resolved.length)
    if (missed.length === 0) {
      setMessage('Every place is already on the map from the offline gazetteer.')
      return
    }
    setBusy(true)
    setMessage('Asking the online geocoder for the places the offline list does not know…')
    const done: LocationPoint[] = [...manual]
    const found: string[] = []
    for (const [index, place] of missed.slice(0, 12).entries()) {
      try {
        const hit = await geocodeOne(place.name)
        if (!done.some((l) => entityKey(l.name) === entityKey(place.name))) {
          done.push({ name: place.name, lat: hit.lat, lng: hit.lng, source: 'online' })
        }
        found.push(place.name)
      } catch {
        // Skip misses; continue with the next place.
      }
      await new Promise((resolve) => setTimeout(resolve, 1100))
      if (index % 3 === 2) setMessage(`Located ${found.length}/${Math.min(missed.length, 12)}…`)
    }
    saveLocation(done)
    setBusy(false)
    setMessage(
      found.length > 0
        ? `Located ${found.length} place${found.length === 1 ? '' : 's'} online. Some may still need a manual coordinate.`
        : 'The online geocoder found none of the remaining places — add a manual coordinate.',
    )
  }

  const removeLocation = (place: string) => {
    saveLocation(manual.filter((l) => entityKey(l.name) !== entityKey(place)))
  }

  const points = manual.filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng))
  /**
   * Dot weight = how often the place comes up in the app's own data: every document that mentions it
   * counts once. A manually added place with no mentions still gets a dot of weight one.
   */
  const weighted = useMemo(
    () =>
      weightedPoints(
        points.map((point) => ({ name: point.name, lat: point.lat, lng: point.lng })),
        places.map((place) => ({ name: place.name, count: place.docs.size })),
      ),
    // points/places are rebuilt each render from the same inputs; the joined keys keep this stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points.map((p) => `${p.name}@${p.lat},${p.lng}`).join('|'), places.map((p) => `${p.name}:${p.docs.size}`).join('|')],
  )

  const exportLocations = () => downloadJson('documind-locations.json', { places, manual })

  return (
    <div className="workspace-page">
      <div className="card locations-card">
        <div className="card-head">
          <div>
            <h4>Locations</h4>
            <span className="muted tiny">
              {places.length} place{places.length === 1 ? '' : 's'} · {points.length} on the map ·{' '}
              {unlocated.length} awaiting a coordinate
            </span>
          </div>
          <div className="row">
            <button className="btn small ghost" onClick={locateAll} disabled={busy || unlocated.length === 0}>
              {busy ? 'Locating…' : 'Locate rest online'}
            </button>
            <button className="btn small ghost" onClick={exportLocations}>
              Export locations
            </button>
          </div>
        </div>

        <div className="online-note">
          <b>Coordinates come from the bundled offline gazetteer first.</b> The map uses Natural Earth's public-domain
          list of 1,251 notable places, so places are put on the map with no network at all. Only the names that list does
          not know are sent to OpenStreetMap Nominatim, and you can always type a coordinate yourself. Map links open
          Google Maps in a new tab.
        </div>

        <div className="locations-grid">
          <section className="locations-panel">
            <h5>Place index</h5>
            {places.length === 0 ? (
              <p className="muted tiny">No places found yet. Extract documents or add a manual location.</p>
            ) : (
              <ul className="place-list">
                {places.map((place) => {
                  const located = manual.find((l) => entityKey(l.name) === entityKey(place.name))
                  return (
                    <li key={place.name}>
                      <div className="place-line">
                        <span>{place.name}</span>
                        <span className="muted tiny">
                          {place.docs.size} doc{place.docs.size === 1 ? '' : 's'} ·{' '}
                          {located ? `located (${SOURCE_LABEL[located.source ?? 'manual']})` : 'unlocated'}
                        </span>
                      </div>
                      <div className="row">
                        {!located && (
                          <button className="btn tiny ghost" onClick={() => void locateOne(place.name)} disabled={busy}>
                            Locate online
                          </button>
                        )}
                        <a
                          className="btn tiny ghost"
                          href={located ? mapsPoint(located.lat, located.lng) : mapsSearch(place.name)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Maps
                        </a>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="locations-panel">
            <h5>
              World map <span className="muted tiny">{mapSummary(weighted)}</span>
            </h5>
            {/* The map is always drawn: it is a bundled picture, so an empty map still shows the tab works. */}
            <WorldMap points={weighted} selected={selectedPlace} onSelect={setSelectedPlace} />
            {weighted.length === 0 ? (
              <p className="muted tiny">
                No dots yet — the {unlocated.length} place{unlocated.length === 1 ? '' : 's'} above have no coordinate. They
                are located against the offline gazetteer as soon as they appear, or add one below.
              </p>
            ) : (
              selectedPlace && (
                <p className="muted tiny">
                  Selected <b>{selectedPlace}</b> — {weighted.find((point) => point.name === selectedPlace)?.weight ?? 0}{' '}
                  mention(s) in the system.
                </p>
              )
            )}
          </section>
        </div>

        <div className="locations-grid">
          <section className="locations-panel">
            <h5>Manual location</h5>
            <form className="stack-form" onSubmit={addManual}>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Place name" />
              <div className="grid two">
                <input value={lat} onChange={(e) => setLat(e.target.value)} placeholder="Latitude" inputMode="decimal" />
                <input value={lng} onChange={(e) => setLng(e.target.value)} placeholder="Longitude" inputMode="decimal" />
              </div>
              <button className="btn tiny">Add location</button>
            </form>
            {message && <p className="note">{message}</p>}
          </section>

          <section className="locations-panel">
            <h5>On the map ({points.length})</h5>
            {points.length === 0 ? (
              <p className="muted tiny">No coordinates yet.</p>
            ) : (
              <ul className="place-list">
                {points.map((location) => (
                  <li key={location.name}>
                    <div className="place-line">
                      <span>{location.name}</span>
                      <span className="muted tiny">
                        {location.lat.toFixed(4)}, {location.lng.toFixed(4)} ·{' '}
                        {SOURCE_LABEL[location.source ?? 'manual']}
                      </span>
                    </div>
                    <div className="row">
                      <a
                        className="btn tiny ghost"
                        href={mapsPoint(location.lat, location.lng)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Maps
                      </a>
                      <button className="btn tiny ghost" onClick={() => removeLocation(location.name)}>
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
