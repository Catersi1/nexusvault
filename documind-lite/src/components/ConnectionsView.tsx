import { useMemo, useState } from 'react'
import { documentActors, documentFacts, evidenceFor } from '../lib/caseGraph'
import {
  cooccurrence,
  entityProfiles,
  sharedDocuments,
  sharedSentences,
  significanceTiers,
  tierLabel,
  whoLine,
  whyLines,
} from '../lib/connections'
import type { ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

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

/**
 * The master connections view: a pyramid that says who is who and how much they matter, and a matrix
 * that shows exactly which entities appear together and how often. Both are drawn from one profile
 * list, so the ranking and the grid always agree.
 */
export function ConnectionsView({ docs, project }: Props) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [pair, setPair] = useState<{ a: string; b: string } | null>(null)
  const [singleEvidence, setSingleEvidence] = useState<string | null>(null)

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

  const tiers = useMemo(() => significanceTiers(profiles), [profiles])
  const matrix = useMemo(() => cooccurrence(docs, profiles, 12), [docs, profiles])
  const selected = profiles.find((profile) => profile.key === selectedKey) ?? null

  const pairEvidence = pair ? sharedSentences(docs, pair.a, pair.b) : []
  const pairDocs = pair ? sharedDocuments(docs, pair.a, pair.b) : []
  const singleHits = singleEvidence ? evidenceFor(docs, singleEvidence, 12) : []

  if (profiles.length === 0) {
    return (
      <div className="workspace-page">
        <div className="card empty">
          <h2>No connections yet</h2>
          <p>
            Parse documents and the people, organizations and places inside them become a ranked picture here: who is
            who, who matters most, and which of them appear together.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="workspace-page">
      <div className="card connections-card">
        <div className="card-head">
          <div>
            <h4>Master connections</h4>
            <span className="muted tiny">
              {profiles.length} entities · {docs.length} documents · the pyramid ranks by evidence, not by opinion
            </span>
          </div>
        </div>

        <p className="muted tiny connections-note">
          Significance is the sum of four counted parts: <b>40</b> for the documents that name someone, <b>30</b> for how
          many other entities share a document with them, <b>15</b> for relationships the extractor found, and <b>15</b>{' '}
          for being kept on the case panel or carrying a title. Tap anyone to see the arithmetic.
        </p>

        <section className="pyramid" aria-label="Significance pyramid">
          {tiers.map((tier, index) => (
            <div className="pyramid-tier" key={tierLabel(index, tiers.length)} data-tier={index}>
              <span className="pyramid-tier-label">{tierLabel(index, tiers.length)}</span>
              <div className="pyramid-tier-people">
                {tier.map((profile) => (
                  <button
                    key={profile.key}
                    className={`pyramid-person${profile.key === selectedKey ? ' selected' : ''}`}
                    onClick={() => {
                      setSelectedKey(profile.key === selectedKey ? null : profile.key)
                      setPair(null)
                      setSingleEvidence(null)
                    }}
                    title={whoLine(profile)}
                  >
                    <span className={`pyramid-kind ${profile.kind}`}>{profile.kind[0].toUpperCase()}</span>
                    <span className="pyramid-name">{profile.name}</span>
                    <span className="pyramid-score">{profile.score}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>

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

        <section className="connections-matrix">
          <div className="card-head">
            <div>
              <h5>Connections matrix</h5>
              <span className="muted tiny">
                Documents naming both entities. The diagonal is how many name that entity alone. Tap a cell for the
                sentences.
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
          {profiles.length > matrix.names.length && (
            <p className="muted tiny">
              Showing the {matrix.names.length} most significant of {profiles.length}. The rest are listed in the pyramid.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
