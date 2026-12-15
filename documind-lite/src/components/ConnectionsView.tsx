import { useMemo, useState } from 'react'
import { documentActors, documentFacts, evidenceFor } from '../lib/caseGraph'
import {
  connectionPath,
  cooccurrence,
  entityProfiles,
  namedLinks,
  selectProfiles,
  sharedDocuments,
  sharedSentences,
  significanceTiers,
  tierLabel,
  whoLine,
  whyLines,
  type ProfileKindFilter,
  type ProfileScope,
  type ProfileSort,
} from '../lib/connections'
import { entityKey } from '../lib/entityClean'
import {
  addMember,
  addTier,
  defaultTierLabel,
  membersFromProfiles,
  moveMember,
  removeMember,
  removeTier,
  retitleTiers,
} from '../lib/pyramidEdit'
import type { PyramidBasis, PyramidKind, PyramidMember, ProjectState, UserPyramid, WorkspaceDoc, WorkspaceSettings } from '../types'
import { uid } from '../lib/workspace'

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
}

/** Heat for a matrix cell: more shared documents means a stronger shade. */
const heatClass = (value: number, max: number): string => {
  if (value === 0) return 'heat-0'
  if (max <= 1) return 'heat-2'
  const ratio = value / max
  if (ratio >= 0.75) return 'heat-4'
  if (ratio >= 0.5) return 'heat-3'
  if (ratio >= 0.25) return 'heat-2'
  return 'heat-1'
}

const basisLabel = (basis: PyramidBasis) => (basis === 'known' ? 'What I know' : 'A guess')

/**
 * The master connections view: a pyramid that says who is who and how much they matter, and a matrix
 * that shows exactly which entities appear together and how often. The document ranking stays
 * computed. A pyramid the user creates can be dragged, because they may know more than the documents
 * or may be laying out a guess.
 */
export function ConnectionsView({ docs, project, setProject }: Props) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [pair, setPair] = useState<{ a: string; b: string } | null>(null)
  const [singleEvidence, setSingleEvidence] = useState<string | null>(null)
  const [composing, setComposing] = useState<'new' | 'copy' | null>(null)
  const [draftName, setDraftName] = useState('My ranking')
  const [draftBasis, setDraftBasis] = useState<PyramidBasis>('speculation')
  const [addName, setAddName] = useState('')
  const [addKind, setAddKind] = useState<PyramidKind>('person')
  const [rungIndex, setRungIndex] = useState(0)
  const [addNote, setAddNote] = useState('')
  const [formNote, setFormNote] = useState('')
  const [dragKey, setDragKey] = useState<string | null>(null)
  const [overTier, setOverTier] = useState<number | null>(null)
  const [kindFilter, setKindFilter] = useState<ProfileKindFilter>('all')
  const [scope, setScope] = useState<ProfileScope>('all')
  const [sortBy, setSortBy] = useState<ProfileSort>('score')
  const [nameQuery, setNameQuery] = useState('')
  const [matrixLimit, setMatrixLimit] = useState(12)
  const [pathFrom, setPathFrom] = useState('')
  const [pathTo, setPathTo] = useState('')

  const caseFacts = useMemo(() => {
    const kept = project.caseLogic?.facts ?? []
    return kept.length > 0 ? kept : documentFacts(docs).map((fact) => fact.text)
  }, [docs, project.caseLogic])

  const caseActors = useMemo(() => {
    const kept = project.caseLogic?.actors ?? []
    return kept.length > 0 ? kept : documentActors(docs).map((actor) => actor.name)
  }, [docs, project.caseLogic])

  const profiles = useMemo(
    () =>
      entityProfiles(docs, {
        findings: project.titleFindings ?? [],
        caseFacts,
        caseActors,
      }),
    [docs, project.titleFindings, caseFacts, caseActors],
  )

  const shown = useMemo(
    () => selectProfiles(profiles, { kind: kindFilter, scope, query: nameQuery, sort: sortBy }),
    [profiles, kindFilter, scope, nameQuery, sortBy],
  )
  const links = useMemo(() => namedLinks(docs, project.wikis ?? []), [docs, project.wikis])
  const visibleLinks = useMemo(() => {
    const allowed = new Set(shown.map((profile) => profile.key))
    const query = nameQuery.trim().toLowerCase()
    return links.filter((link) => {
      const text = `${link.from} ${link.verb} ${link.to}`.toLowerCase()
      if (query && !text.includes(query)) return false
      if (kindFilter === 'all' && scope === 'all' && !query) return true
      return allowed.has(entityKey(link.from)) || allowed.has(entityKey(link.to))
    })
  }, [links, shown, nameQuery, kindFilter, scope])
  const path = useMemo(
    () => (pathFrom.trim() && pathTo.trim() ? connectionPath(profiles, links, pathFrom, pathTo) : null),
    [profiles, links, pathFrom, pathTo],
  )
  const tiers = useMemo(() => significanceTiers(shown), [shown])
  const matrix = useMemo(() => cooccurrence(docs, shown, matrixLimit), [docs, shown, matrixLimit])
  const pyramids = project.pyramids ?? []
  const active = pyramids.find((pyramid) => pyramid.id === project.activePyramidId) ?? null
  const selected = profiles.find((profile) => profile.key === selectedKey) ?? null
  const selectedMember = active?.tiers.flat().find((member) => member.key === selectedKey) ?? null
  const selectedTier = active?.tiers.findIndex((tier) => tier.some((member) => member.key === selectedKey)) ?? -1

  const stamp = () => new Date().toISOString()

  const updateActive = (next: UserPyramid) => {
    setProject((prev) => ({
      ...prev,
      pyramids: (prev.pyramids ?? []).map((pyramid) => (pyramid.id === next.id ? next : pyramid)),
      updatedAt: stamp(),
    }))
  }

  const createPyramid = (fromDocuments: boolean) => {
    const copied = fromDocuments ? membersFromProfiles(profiles) : [[], []]
    if (fromDocuments && copied.length === 0) {
      setFormNote('Parse a document before copying its ranking.')
      return
    }
    const id = uid()
    const pyramid: UserPyramid = {
      id,
      name: draftName.trim() || (draftBasis === 'speculation' ? 'A guess' : 'What I know'),
      basis: draftBasis,
      tiers: copied,
      tierLabels: copied.map((_, index) => defaultTierLabel(index, copied.length)),
      updatedAt: stamp(),
    }
    setProject((prev) => ({
      ...prev,
      pyramids: [...(prev.pyramids ?? []), pyramid],
      activePyramidId: id,
      updatedAt: stamp(),
    }))
    setComposing(null)
    setFormNote('')
    setSelectedKey(null)
  }

  const showComposer = composing !== null || (profiles.length === 0 && !active)

  const pairEvidence = pair ? sharedSentences(docs, pair.a, pair.b) : []
  const pairDocs = pair ? sharedDocuments(docs, pair.a, pair.b) : []
  const singleHits = singleEvidence ? evidenceFor(docs, singleEvidence, 12) : []

  const placeMember = (member: PyramidMember, tierIndex: number) => {
    if (!active) return
    const tiersNext = addMember(active.tiers, member, tierIndex)
    if (!tiersNext) {
      setFormNote(`${member.name} is already on this pyramid.`)
      return
    }
    updateActive({ ...active, tiers: tiersNext, updatedAt: stamp() })
    setAddName('')
    setAddNote('')
    setFormNote('')
    setSelectedKey(member.key)
  }

  const onAddName = (event: React.FormEvent) => {
    event.preventDefault()
    const name = addName.trim()
    if (!name || !active) return
    const known = profiles.find((profile) => profile.key === entityKey(name))
    placeMember(
      {
        key: known?.key ?? entityKey(name),
        name: known?.name ?? name,
        kind: known?.kind ?? addKind,
        note: addNote.trim() || undefined,
      },
      rungIndex,
    )
  }

  const dropOn = (key: string, tierIndex: number, beforeKey?: string) => {
    if (!active || !key) return
    const before = beforeKey ? active.tiers[tierIndex]?.findIndex((member) => member.key === beforeKey) : -1
    updateActive({
      ...active,
      tiers: moveMember(active.tiers, key, tierIndex, before >= 0 ? before : undefined),
      updatedAt: stamp(),
    })
    setDragKey(null)
    setOverTier(null)
  }

  const shiftSelected = (toTier: number) => {
    if (!active || !selectedKey || selectedTier < 0) return
    updateActive({
      ...active,
      tiers: moveMember(active.tiers, selectedKey, toTier),
      updatedAt: stamp(),
    })
  }

  const moveControls = active && selectedMember ? (
    <div className="pyramid-move">
      <div className="row">
        <button type="button" className="btn tiny" disabled={selectedTier <= 0} onClick={() => shiftSelected(selectedTier - 1)}>
          Move up a rung
        </button>
        <button type="button" className="btn tiny" onClick={() => shiftSelected(selectedTier + 1)}>
          Move down a rung
        </button>
        <button
          type="button"
          className="btn tiny ghost"
          onClick={() => {
            updateActive({
              ...active,
              tiers: removeMember(active.tiers, selectedMember.key),
              updatedAt: stamp(),
            })
            setSelectedKey(null)
          }}
        >
          Remove from pyramid
        </button>
      </div>
      <label className="field">
        <span>Why they are here</span>
        <input
          aria-label="Why this name is here"
          value={selectedMember.note ?? ''}
          onChange={(event) => {
            const note = event.target.value
            updateActive({
              ...active,
              tiers: active.tiers.map((tier) =>
                tier.map((member) => (member.key === selectedMember.key ? { ...member, note } : member)),
              ),
              updatedAt: stamp(),
            })
          }}
        />
      </label>
    </div>
  ) : null

  const shownTiers: PyramidMember[][] = active
    ? active.tiers
    : tiers.map((tier) => tier.map((profile) => ({ key: profile.key, name: profile.name, kind: profile.kind })))

  return (
    <div className="workspace-page">
      <div className="card connections-card">
        <div className="card-head">
          <div>
            <h4>Master connections</h4>
            <span className="muted tiny">
              {active
                ? `${active.name} · ${basisLabel(active.basis).toLowerCase()} · drag a name onto another rung`
                : profiles.length === 0
                  ? 'No documents yet — start a pyramid from what you know or what you are guessing'
                  : `${profiles.length} entities · ${docs.length} documents · this ranking is counted from the documents`}
            </span>
          </div>
        </div>

        {profiles.length > 0 && (
          <div className="pyramid-toolbar">
            <label className="field">
              <span>Find</span>
              <input
                aria-label="Find a name"
                value={nameQuery}
                onChange={(event) => setNameQuery(event.target.value)}
                placeholder="Name or title"
              />
            </label>
            <label className="field">
              <span>Kind</span>
              <select aria-label="Kind of entity" value={kindFilter} onChange={(event) => setKindFilter(event.target.value as ProfileKindFilter)}>
                <option value="all">Everyone</option>
                <option value="person">People</option>
                <option value="organization">Organizations</option>
                <option value="place">Places</option>
              </select>
            </label>
            <label className="field">
              <span>Show</span>
              <select aria-label="Show" value={scope} onChange={(event) => setScope(event.target.value as ProfileScope)}>
                <option value="all">All of them</option>
                <option value="case">On the case</option>
                <option value="linked">Linked to someone</option>
                <option value="alone">Named alone</option>
              </select>
            </label>
            <label className="field">
              <span>Order</span>
              <select aria-label="Order" value={sortBy} onChange={(event) => setSortBy(event.target.value as ProfileSort)}>
                <option value="score">Significance</option>
                <option value="documents">Documents</option>
                <option value="connections">Connections</option>
                <option value="name">Name</option>
              </select>
            </label>
            <label className="field">
              <span>Matrix</span>
              <select aria-label="Matrix size" value={matrixLimit} onChange={(event) => setMatrixLimit(Number(event.target.value))}>
                <option value={8}>8 names</option>
                <option value={12}>12 names</option>
                <option value={24}>24 names</option>
              </select>
            </label>
            <span className="muted tiny">
              {shown.length} of {profiles.length} · {visibleLinks.length} named link{visibleLinks.length === 1 ? '' : 's'}
            </span>
          </div>
        )}

        <div className="pyramid-toolbar">
          {(pyramids.length > 0 || profiles.length > 0) && (
            <label className="field">
              <span>Pyramid</span>
              <select
                aria-label="Pyramid"
                value={active?.id ?? 'documents'}
                onChange={(event) => {
                  const value = event.target.value
                  setProject((prev) => ({
                    ...prev,
                    activePyramidId: value === 'documents' ? undefined : value,
                    updatedAt: stamp(),
                  }))
                  setSelectedKey(null)
                  setComposing(null)
                }}
              >
                <option value="documents">From the documents</option>
                {pyramids.map((pyramid) => (
                  <option key={pyramid.id} value={pyramid.id}>
                    {pyramid.name} · {basisLabel(pyramid.basis)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="btn small"
            onClick={() => {
              setComposing('new')
              setDraftName('My ranking')
              setDraftBasis('speculation')
            }}
          >
            New pyramid
          </button>
          <button
            type="button"
            className="btn small ghost"
            disabled={profiles.length === 0}
            title={profiles.length === 0 ? 'Parse a document before copying its ranking' : 'Copy the document ranking into a pyramid you can drag'}
            onClick={() => {
              setComposing('copy')
              setDraftName('Document ranking')
              setDraftBasis('known')
            }}
          >
            Copy the document ranking
          </button>
          {active && (
            <button
              type="button"
              className="btn small ghost"
              onClick={() => {
                setProject((prev) => ({
                  ...prev,
                  pyramids: (prev.pyramids ?? []).filter((pyramid) => pyramid.id !== active.id),
                  activePyramidId: undefined,
                  updatedAt: stamp(),
                }))
                setSelectedKey(null)
              }}
            >
              Delete this pyramid
            </button>
          )}
        </div>

        {showComposer && (
          <form
            className="pyramid-compose"
            onSubmit={(event) => {
              event.preventDefault()
              createPyramid(composing === 'copy')
            }}
          >
            <label className="field">
              <span>Pyramid name</span>
              <input
                aria-label="Pyramid name"
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                required
              />
            </label>
            <label className="field">
              <span>This ranking is</span>
              <select
                aria-label="This ranking is"
                value={draftBasis}
                onChange={(event) => setDraftBasis(event.target.value as PyramidBasis)}
              >
                <option value="known">What I know</option>
                <option value="speculation">A guess</option>
              </select>
            </label>
            <button className="btn small" type="submit">
              {composing === 'copy' ? 'Save my copy' : 'Create pyramid'}
            </button>
            {profiles.length > 0 && (
              <button className="btn small ghost" type="button" onClick={() => setComposing(null)}>
                Cancel
              </button>
            )}
          </form>
        )}

        {formNote && <p className="muted tiny">{formNote}</p>}

        {active && (
          <div className="pyramid-toolbar">
            <label className="field">
              <span>Name</span>
              <input
                aria-label="Rename this pyramid"
                value={active.name}
                onChange={(event) => updateActive({ ...active, name: event.target.value, updatedAt: stamp() })}
              />
            </label>
            <label className="field">
              <span>Based on</span>
              <select
                aria-label="Based on"
                value={active.basis}
                onChange={(event) =>
                  updateActive({ ...active, basis: event.target.value as PyramidBasis, updatedAt: stamp() })
                }
              >
                <option value="known">What I know</option>
                <option value="speculation">A guess</option>
              </select>
            </label>
          </div>
        )}

        {!active && profiles.length > 0 && (
          <p className="muted tiny connections-note">
            Significance is the sum of four counted parts: <b>40</b> for the documents that name someone, <b>30</b> for how
            many other entities share a document with them, <b>15</b> for relationships the extractor found, and <b>15</b>{' '}
            for being kept on the case panel or carrying a title. Tap anyone to see the arithmetic. Copy this ranking
            when you want to drag names to where you think they belong.
          </p>
        )}

        {active && (
          <p className="muted tiny connections-note">
            {active.basis === 'known'
              ? 'This ranking is what you know. Drag a name onto another rung. The documents stay as they were.'
              : 'This ranking is a guess. Drag a name onto another rung. The documents stay as they were.'}
          </p>
        )}

        {profiles.length === 0 && !active && (
          <p className="muted tiny connections-note">
            Parse documents and the people, organizations and places inside them become a ranked picture here. Or create
            a pyramid now from what you know or what you are guessing.
          </p>
        )}

        {shownTiers.length > 0 && (
        <section className="pyramid" aria-label={active ? 'Your pyramid' : 'Significance pyramid'}>
          {shownTiers.map((tier, index) => {
            const label = active
              ? (active.tierLabels?.[index] ?? defaultTierLabel(index, shownTiers.length))
              : tierLabel(index, shownTiers.length)
            return (
            <div
              className={`pyramid-tier${overTier === index ? ' drop-target' : ''}`}
              key={`${active?.id ?? 'documents'}-${index}`}
              data-tier={index}
            >
              {active ? (
                <input
                  className="pyramid-tier-label-input"
                  aria-label={`Rung ${index + 1} name`}
                  value={label}
                  onChange={(event) =>
                    updateActive({
                      ...active,
                      tierLabels: retitleTiers(active.tierLabels, active.tiers, index, event.target.value),
                      updatedAt: stamp(),
                    })
                  }
                />
              ) : (
                <span className="pyramid-tier-label">{label}</span>
              )}
              <div
                className="pyramid-tier-people"
                onDragOver={(event) => {
                  if (!active) return
                  event.preventDefault()
                  setOverTier(index)
                }}
                onDrop={(event) => {
                  if (!active) return
                  event.preventDefault()
                  dropOn(event.dataTransfer.getData('text/plain') || dragKey || '', index)
                }}
              >
                {tier.length === 0 && <span className="muted tiny">Drop a name here</span>}
                {tier.map((member) => {
                  const profile = profiles.find((item) => item.key === member.key)
                  return (
                  <button
                    key={member.key}
                    type="button"
                    draggable={Boolean(active)}
                    className={`pyramid-person${member.key === selectedKey ? ' selected' : ''}${member.key === dragKey ? ' dragging' : ''}`}
                    onClick={() => {
                      setSelectedKey(member.key === selectedKey ? null : member.key)
                      setPair(null)
                      setSingleEvidence(null)
                    }}
                    title={profile ? whoLine(profile) : member.note || 'Added by you'}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', member.key)
                      event.dataTransfer.effectAllowed = 'move'
                      setDragKey(member.key)
                    }}
                    onDragEnd={() => {
                      setDragKey(null)
                      setOverTier(null)
                    }}
                    onDragOver={(event) => {
                      if (!active) return
                      event.preventDefault()
                      event.stopPropagation()
                      setOverTier(index)
                    }}
                    onDrop={(event) => {
                      if (!active) return
                      event.preventDefault()
                      event.stopPropagation()
                      dropOn(event.dataTransfer.getData('text/plain') || dragKey || '', index, member.key)
                    }}
                  >
                    <span className={`pyramid-kind ${member.kind}`}>{member.kind[0].toUpperCase()}</span>
                    <span className="pyramid-name">{member.name}</span>
                    <span className="pyramid-score">{profile ? profile.score : 'yours'}</span>
                  </button>
                  )
                })}
                {active && tier.length === 0 && shownTiers.length > 1 && (
                  <button
                    type="button"
                    className="btn tiny ghost"
                    onClick={() => {
                      const labels = active.tierLabels ? [...active.tierLabels] : undefined
                      labels?.splice(index, 1)
                      updateActive({
                        ...active,
                        tiers: removeTier(active.tiers, index),
                        tierLabels: labels,
                        updatedAt: stamp(),
                      })
                    }}
                  >
                    Remove rung
                  </button>
                )}
              </div>
            </div>
            )
          })}
        </section>
        )}

        {active && (
          <div className="pyramid-add">
            <form className="pyramid-compose" onSubmit={onAddName}>
              <label className="field">
                <span>Add a name</span>
                <input
                  aria-label="Add a name"
                  list="pyramid-known-names"
                  value={addName}
                  onChange={(event) => setAddName(event.target.value)}
                  placeholder="Someone you know, or a guess"
                  required
                />
              </label>
              <datalist id="pyramid-known-names">
                {profiles.map((profile) => (
                  <option key={profile.key} value={profile.name} />
                ))}
              </datalist>
              <label className="field">
                <span>Kind</span>
                <select aria-label="Kind" value={addKind} onChange={(event) => setAddKind(event.target.value as PyramidKind)}>
                  <option value="person">Person</option>
                  <option value="organization">Organization</option>
                  <option value="place">Place</option>
                </select>
              </label>
              <label className="field">
                <span>Rung</span>
                <select
                  aria-label="Rung"
                  value={rungIndex}
                  onChange={(event) => setRungIndex(Number(event.target.value))}
                >
                  {active.tiers.map((_, index) => (
                    <option key={index} value={index}>
                      {active.tierLabels?.[index] || defaultTierLabel(index, active.tiers.length)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Why they are here</span>
                <input
                  aria-label="Why they are here"
                  value={addNote}
                  onChange={(event) => setAddNote(event.target.value)}
                  placeholder="What you know, or the guess"
                />
              </label>
              <button className="btn small" type="submit">
                Add to pyramid
              </button>
            </form>
            <button
              type="button"
              className="btn small ghost"
              onClick={() => {
                const tiersNext = addTier(active.tiers)
                updateActive({
                  ...active,
                  tiers: tiersNext,
                  tierLabels: [
                    ...(active.tierLabels ?? active.tiers.map((_, index) => defaultTierLabel(index, active.tiers.length))),
                    defaultTierLabel(tiersNext.length - 1, tiersNext.length),
                  ],
                  updatedAt: stamp(),
                })
              }}
            >
              Add a rung
            </button>
          </div>
        )}

        {selectedMember && !selected && (
          <section className="connections-detail" aria-live="polite">
            <div className="card-head">
              <div>
                <h5>{selectedMember.name}</h5>
                <span className="muted tiny">Not named in the documents. This place is yours.</span>
              </div>
              <button className="btn tiny ghost" onClick={() => setSelectedKey(null)}>
                Close
              </button>
            </div>
            {moveControls}
          </section>
        )}

        {selected && (
          <section className="connections-detail" aria-live="polite">
            <div className="card-head">
              <div>
                <h5>{selected.name}</h5>
                <span className="muted tiny">{whoLine(selected)}</span>
              </div>
              <div className="row">
                {selected.onCase && <span className="chip verified">on the case</span>}
                <button className="btn tiny ghost" onClick={() => setSelectedKey(null)}>
                  Close
                </button>
              </div>
            </div>
            {moveControls}
            <div className="score-parts">
              {whyLines(selected).map((line) => (
                <span key={line} className="chip">
                  {line}
                </span>
              ))}
            </div>
            {selected.titles.length > 0 && (
              <p className="muted tiny">
                Titles: {selected.titles.join(' · ')}
              </p>
            )}
            <div className="connections-list">
              <b>Connected to ({selected.connections.length})</b>
              <ul>
                {selected.connections.slice(0, 24).map((other) => {
                  const docsShared = sharedDocuments(docs, selected.name, other)
                  return (
                    <li key={other}>
                      <button
                        className="keyword-hit"
                        onClick={() => {
                          setPair({ a: selected.name, b: other })
                          setSingleEvidence(null)
                        }}
                      >
                        {other}
                      </button>
                      <span className="muted tiny">
                        {' '}
                        {docsShared.length} shared document{docsShared.length === 1 ? '' : 's'}
                      </span>
                    </li>
                  )
                })}
                {selected.connections.length === 0 && <li className="muted">No shared documents with anybody yet.</li>}
              </ul>
            </div>
            <button className="btn tiny ghost" onClick={() => setSingleEvidence(selected.name)}>
              Show every mention of {selected.name}
            </button>
            {singleEvidence && (
              <ul className="case-evidence">
                {singleHits.length === 0 && <li className="muted tiny">No mentions found.</li>}
                {singleHits.map((hit, index) => (
                  <li key={`${hit.docName}-${index}`}>
                    <span className="chip">{hit.kind}</span> <b className="break">{hit.text}</b>
                    {hit.excerpt && <p className="muted tiny">{hit.excerpt}</p>}
                    <span className="muted tiny">{hit.docName}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {pair && (
          <section className="connections-detail" aria-live="polite">
            <div className="card-head">
              <div>
                <h5>
                  {pair.a} ↔ {pair.b}
                </h5>
                <span className="muted tiny">
                  {pairDocs.length} shared document{pairDocs.length === 1 ? '' : 's'}
                  {pairDocs.length > 0 ? `: ${pairDocs.join(', ')}` : ''}
                </span>
              </div>
              <button className="btn tiny ghost" onClick={() => setPair(null)}>
                Close
              </button>
            </div>
            <ul className="case-evidence">
              {pairEvidence.length === 0 && (
                <li className="muted tiny">
                  They appear in the same documents but not the same sentence — the document list above is the link.
                </li>
              )}
              {pairEvidence.map((hit, index) => (
                <li key={`${hit.docName}-${index}`}>
                  <b className="break">{hit.sentence}</b>
                  <span className="muted tiny">{hit.docName}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {profiles.length > 0 && (
          <section className="connections-detail">
            <h5>Chain between two names</h5>
            <div className="pyramid-toolbar">
              <label className="field">
                <span>From</span>
                <input aria-label="Chain from" list="connection-names" value={pathFrom} onChange={(event) => setPathFrom(event.target.value)} />
              </label>
              <label className="field">
                <span>To</span>
                <input aria-label="Chain to" list="connection-names" value={pathTo} onChange={(event) => setPathTo(event.target.value)} />
              </label>
              <datalist id="connection-names">
                {profiles.map((profile) => (
                  <option key={profile.key} value={profile.name} />
                ))}
              </datalist>
            </div>
            {pathFrom.trim() && pathTo.trim() && entityKey(pathFrom) === entityKey(pathTo) && (
              <p className="muted tiny">That is the same name.</p>
            )}
            {pathFrom.trim() && pathTo.trim() && entityKey(pathFrom) !== entityKey(pathTo) && path && (
              <p>
                {path.map((hop, index) => (
                  <span key={`${hop.from}-${hop.to}-${index}`}>
                    <b>{hop.from}</b> {hop.verb} <b>{hop.to}</b>
                    {index < path.length - 1 ? ' · ' : ''}
                  </span>
                ))}
              </p>
            )}
            {pathFrom.trim() && pathTo.trim() && entityKey(pathFrom) !== entityKey(pathTo) && !path && (
              <p className="muted tiny">No chain of shared documents or named links joins those two.</p>
            )}
          </section>
        )}

        {visibleLinks.length > 0 && (
          <section className="connections-detail">
            <h5>Named links ({visibleLinks.length})</h5>
            <div className="connections-list">
            <ul>
              {visibleLinks.slice(0, 40).map((link) => (
                <li key={`${link.from}|${link.verb}|${link.to}|${link.where}`}>
                  <button
                    className="keyword-hit"
                    type="button"
                    onClick={() => {
                      setPair({ a: link.from, b: link.to })
                      setSelectedKey(null)
                      setSingleEvidence(null)
                    }}
                  >
                    {link.from} {link.verb} {link.to}
                  </button>
                  <span className="muted tiny"> {link.where}</span>
                </li>
              ))}
            </ul>
            </div>
            {visibleLinks.length > 40 && <p className="muted tiny">Showing 40 of {visibleLinks.length}.</p>}
          </section>
        )}

        {profiles.length > 0 && shown.length === 0 && (
          <p className="muted tiny">Nothing matches these options. The full list is still {profiles.length}.</p>
        )}

        {shown.length > 0 && (
        <section className="connections-matrix">
          <div className="card-head">
            <div>
              <h5>Connections matrix</h5>
              <span className="muted tiny">
                Documents naming both entities, for the names these options keep. The diagonal is how many name that
                entity alone. Tap a cell for the sentences.
              </span>
            </div>
          </div>
          <div className="matrix-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Entity</th>
                  {matrix.names.map((name) => (
                    <th key={name} scope="col" title={name}>
                      {name.length > 14 ? `${name.slice(0, 13)}…` : name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.names.map((name, i) => (
                  <tr key={name}>
                    <th scope="row" title={name}>
                      {name.length > 18 ? `${name.slice(0, 17)}…` : name}
                    </th>
                    {matrix.names.map((other, j) => (
                      <td key={other}>
                        {i === j ? (
                          <span className="matrix-diag" title={`${matrix.cells[i][j]} document(s) name ${name}`}>
                            {matrix.cells[i][j] || '—'}
                          </span>
                        ) : (
                          <button
                            className={`matrix-cell ${heatClass(matrix.cells[i][j], matrix.max)}`}
                            onClick={() => {
                              setPair({ a: name, b: other })
                              setSelectedKey(null)
                              setSingleEvidence(null)
                            }}
                            title={`${name} and ${other}: ${matrix.cells[i][j]} shared document(s)`}
                            disabled={matrix.cells[i][j] === 0}
                          >
                            {matrix.cells[i][j] || ''}
                          </button>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shown.length > matrix.names.length && (
            <p className="muted tiny">
              Showing the {matrix.names.length} highest of {shown.length} that match these options.
            </p>
          )}
        </section>
        )}
      </div>
    </div>
  )
}
