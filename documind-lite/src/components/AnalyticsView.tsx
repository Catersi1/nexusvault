import { useMemo, useState, type FormEvent } from 'react'
import { ollamaChat, type ServerMode } from '../lib/ollama'
import { parserStatusName } from '../lib/providers'
import { topWords } from '../lib/textStats'
import type {
  DocTimelineEvent,
  Extraction,
  InformationBit,
  InvestigationPriority,
  ManualSignal,
  PoliticalLean,
  ProjectState,
  VerdictSlant,
} from '../types'
import { PERSON_TITLE_SUGGESTIONS, titleForPerson } from '../lib/people'

export interface AnalysisDoc {
  id: string
  fileName: string
  text?: string
  chars: number
  ocr: boolean
  extraction?: Extraction
  pages?: string[]
  signals?: ManualSignal[]
  infoBits?: InformationBit[]
  facts?: string[]
  timeline?: DocTimelineEvent[]
  priority?: InvestigationPriority
  verdict?: VerdictSlant
  bias?: PoliticalLean
  significance?: string
  hotWords?: { word: string; count: number }[]
}

interface SettingsLike {
  baseUrl: string
  model: string
  useAI: boolean
  mode: ServerMode
}

const uid = () => Math.random().toString(36).slice(2, 10)

const hueFor = (label: string) => {
  let hash = 0
  for (const char of label) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash % 360
}

const PRIORITIES: InvestigationPriority[] = ['Routine', 'Low', 'Medium', 'High', 'Critical']
const VERDICTS: VerdictSlant[] = ['Innocent', 'Neutral', 'Guilty']

export function AnalysisView({
  docs,
  settings,
  onUpdateDoc,
  project,
  onTagPerson,
}: {
  docs: AnalysisDoc[]
  settings: SettingsLike
  onUpdateDoc: (id: string, patch: Partial<AnalysisDoc>) => void
  project: ProjectState
  onTagPerson: (name: string, title: string) => void
}) {
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({})
  const [activeId, setActiveId] = useState<string>('')
  const [biasFilter, setBiasFilter] = useState<'All' | PoliticalLean>('All')
  const [bitFilter, setBitFilter] = useState<'All' | InformationBit['type']>('All')
  const [signalDraft, setSignalDraft] = useState({
    category: 'Entity' as ManualSignal['category'],
    value: '',
    note: '',
    politicalBias: 'None' as PoliticalLean,
    trustScore: 50,
    priorConvictions: 'Unknown' as ManualSignal['priorConvictions'],
  })
  const [bitDraft, setBitDraft] = useState({ text: '', type: 'Insight' as InformationBit['type'] })
  const [factDraft, setFactDraft] = useState('')
  const [deepAnswer, setDeepAnswer] = useState('')
  const [deepLoading, setDeepLoading] = useState(false)

  const selected = useMemo(() => docs.find((d) => d.id === activeId) ?? docs[0], [docs, activeId])

  const filtered = useMemo(() => {
    if (biasFilter === 'All') return docs
    return docs.filter((d) => d.bias === biasFilter)
  }, [docs, biasFilter])

  const counts = useMemo(() => {
    const signals = docs.reduce((n, d) => n + (d.signals?.length ?? 0), 0)
    const bits = docs.reduce((n, d) => n + (d.infoBits?.length ?? 0), 0)
    const facts = docs.reduce((n, d) => n + (d.facts?.length ?? 0) + (d.extraction?.facts?.length ?? 0), 0)
    return { signals, bits, facts }
  }, [docs])

  if (docs.length === 0) {
    return (
      <div className="card empty">
        <h2>Nothing to analyze yet</h2>
        <p>
          Extract a document first. Analysis reads its key data, entities, signals, info bits, and facts, then
          shows a verdict matrix, signal density, and hot words across the whole vault.
        </p>
      </div>
    )
  }

  if (!selected) return null

  const selectedSignals = selected.signals ?? []
  const selectedBits = selected.infoBits ?? []
  const selectedFacts = selected.facts ?? []
  /** Facts the document itself states, taken from its extraction (local scan or AI). */
  const extractedFacts = selected.extraction?.facts ?? []
  const hotWords = selected.hotWords?.length ? selected.hotWords : topWords(selected.text ?? '', 25)
  const filteredBits =
    bitFilter === 'All' ? selectedBits : selectedBits.filter((b) => b.type === bitFilter)

  const categoryCounts = new Map<string, number>()
  for (const s of selectedSignals) {
    categoryCounts.set(s.category, (categoryCounts.get(s.category) ?? 0) + 1)
  }
  const categories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1])

  const globalSignalCounts = new Map<string, number>()
  for (const doc of filtered) {
    for (const signal of doc.signals ?? []) {
      globalSignalCounts.set(signal.category, (globalSignalCounts.get(signal.category) ?? 0) + 1)
    }
  }
  const signalCategories = [...globalSignalCounts.entries()].sort((a, b) => b[1] - a[1])
  const signalTotal = signalCategories.reduce((n, [, count]) => n + count, 0)
  let pieAngle = -Math.PI / 2
  const pieSlices = signalCategories.map(([name, count]) => {
    const sweep = (count / Math.max(1, signalTotal)) * Math.PI * 2
    const start = pieAngle
    pieAngle += sweep
    const x1 = 60 + 48 * Math.cos(start)
    const y1 = 60 + 48 * Math.sin(start)
    const x2 = 60 + 48 * Math.cos(start + sweep)
    const y2 = 60 + 48 * Math.sin(start + sweep)
    return {
      name,
      count,
      color: `hsl(${hueFor(name)} 65% 52%)`,
      path: `M60 60 L${x1.toFixed(2)} ${y1.toFixed(2)} A48 48 0 ${sweep > Math.PI ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`,
    }
  })

  const people = new Map<string, { name: string; docs: Set<string> }>()
  const addPerson = (raw: string, docId: string) => {
    const name = raw.trim()
    if (!name) return
    const key = name.toLowerCase()
    const existing = people.get(key)
    if (existing) existing.docs.add(docId)
    else people.set(key, { name, docs: new Set([docId]) })
  }
  for (const doc of filtered) {
    for (const person of doc.extraction?.people ?? []) addPerson(person, doc.id)
    for (const signal of doc.signals ?? []) {
      if (signal.category === 'Person') addPerson(signal.value, doc.id)
    }
  }
  const peopleList = [...people.values()]
    .map((person) => ({ name: person.name, count: person.docs.size }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 30)

  // Title tagging: the roster also lists people who already carry a title, so it stays
  // usable in any filter and can always be corrected or cleared.
  const roleList = [
    ...peopleList,
    ...project.wikis
      .filter((profile) => profile.title)
      .filter((profile) => !peopleList.some((person) => person.name.toLowerCase() === profile.name.toLowerCase()))
      .map((profile) => ({ name: profile.name, count: 0 })),
  ]

  const titleValue = (name: string) =>
    titleDrafts[name.toLowerCase()] ?? titleForPerson(project, name) ?? ''

  const setTitleDraft = (name: string, value: string) =>
    setTitleDrafts((prev) => ({ ...prev, [name.toLowerCase()]: value }))

  const commitTitle = (name: string) => {
    const key = name.toLowerCase()
    if (!(key in titleDrafts)) return
    onTagPerson(name, titleDrafts[key])
    setTitleDrafts((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

  const addSignal = (e: FormEvent) => {
    e.preventDefault()
    if (!signalDraft.value.trim()) return
    onUpdateDoc(selected.id, {
      signals: [
        ...(selected.signals ?? []),
        {
          id: uid(),
          category: signalDraft.category,
          value: signalDraft.value.trim(),
          note: signalDraft.note.trim() || undefined,
          politicalBias: signalDraft.politicalBias,
          trustScore: signalDraft.trustScore,
          priorConvictions: signalDraft.priorConvictions,
          createdAt: new Date().toISOString(),
        },
      ],
    })
    setSignalDraft((d) => ({ ...d, value: '', note: '' }))
  }

  const addBit = (e: FormEvent) => {
    e.preventDefault()
    if (!bitDraft.text.trim()) return
    onUpdateDoc(selected.id, {
      infoBits: [
        ...(selected.infoBits ?? []),
        { id: uid(), text: bitDraft.text.trim(), type: bitDraft.type, createdAt: new Date().toISOString() },
      ],
    })
    setBitDraft((d) => ({ ...d, text: '' }))
  }

  const addFact = (e: FormEvent) => {
    e.preventDefault()
    if (!factDraft.trim()) return
    onUpdateDoc(selected.id, { facts: [...selectedFacts, factDraft.trim()] })
    setFactDraft('')
  }

  const updateSignal = (id: string, patch: Partial<ManualSignal>) => {
    onUpdateDoc(selected.id, {
      signals: (selected.signals ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    })
  }

  const removeSignal = (id: string) =>
    onUpdateDoc(selected.id, { signals: (selected.signals ?? []).filter((s) => s.id !== id) })

  const removeBit = (id: string) =>
    onUpdateDoc(selected.id, { infoBits: (selected.infoBits ?? []).filter((b) => b.id !== id) })

  const promoteBit = (bit: InformationBit) =>
    onUpdateDoc(selected.id, {
      facts: [...selectedFacts, bit.text],
      infoBits: (selected.infoBits ?? []).filter((b) => b.id !== bit.id),
    })

  const removeFact = (value: string) =>
    onUpdateDoc(selected.id, { facts: selectedFacts.filter((f) => f !== value) })

  const localDeepScan = () => {
    const text = selected.text ?? ''
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
    const flags = sentences.filter((s) =>
      /\b(however|although|but |contradict|inconsistent|not |only |never|always|allegedly|reportedly)\b/i.test(s),
    )
    return (
      flags.slice(0, 6).join('\n\n') ||
      sentences.slice(0, 3).join('\n\n') ||
      'No detailed sentences were found in this document.'
    )
  }

  const deepScan = async () => {
    if (settings.useAI && settings.model) {
      setDeepLoading(true)
      setDeepAnswer('')
      try {
        const context = [
          `File: ${selected.fileName}`,
          'Priority:', selected.priority ?? 'Medium',
          'Verdict:', selected.verdict ?? 'Neutral',
          'Bias:', selected.bias ?? 'None',
          'Significance:', selected.significance ?? '(none)',
          'Facts:', selectedFacts.join('\n'),
          'Signals:',
          (selected.signals ?? [])
            .map(
              (s) =>
                `${s.category}: ${s.value} (${s.trustScore ?? 50} trust, ${s.politicalBias ?? 'None'}, ${s.priorConvictions ?? 'Unknown'})`,
            )
            .join('\n'),
          'Info bits:',
          (selected.infoBits ?? []).map((b) => `${b.type}: ${b.text}`).join('\n'),
          'Text:',
          (selected.text ?? '').slice(0, 16000),
        ].join('\n\n')
        const answer = await ollamaChat(
          settings.baseUrl,
          settings.model,
          'You are a document analyst. Write a concise investigative rationale: what this document supports, what it contradicts or leaves unresolved, and what to check next. Use only the provided context.',
          `Deep scan request.\n\n${context}`,
          { mode: settings.mode },
        )
        setDeepAnswer(answer.trim() || 'The model returned an empty answer.')
      } catch (e) {
        setDeepAnswer(
          `${parserStatusName(settings.mode, settings.model)} could not scan this document: ${e instanceof Error ? e.message : 'unknown error'}`,
        )
      } finally {
        setDeepLoading(false)
      }
    } else {
      setDeepAnswer(localDeepScan())
    }
  }

  const relatedDocs = docs.filter(
    (d) =>
      d.id !== selected.id &&
      ((selected.extraction?.people ?? []).some((p) =>
        (d.extraction?.people ?? []).some((q) => q.toLowerCase() === p.toLowerCase()),
      ) ||
        (selected.extraction?.organizations ?? []).some((p) =>
          (d.extraction?.organizations ?? []).some((q) => q.toLowerCase() === p.toLowerCase()),
        )),
  )

  return (
    <div className="analytics-page">
      <div className="card">
        <div className="card-head">
          <div>
            <h4>Analysis · {filtered.length} document{filtered.length === 1 ? '' : 's'}</h4>
            <span className="muted tiny">
              {counts.signals} signals · {counts.bits} info bits · {counts.facts} facts ·{' '}
              {docs.filter((d) => d.ocr).length} OCR · {docs.filter((d) => d.extraction?.mode === 'ai').length} AI
            </span>
          </div>
          <div className="row">
            <label className="field tiny-field">
              <span>Bias filter</span>
              <select value={biasFilter} onChange={(e) => setBiasFilter(e.target.value as 'All' | PoliticalLean)}>
                <option value="All">All</option>
                <option>None</option>
                <option>Left</option>
                <option>Right</option>
                <option>Center</option>
              </select>
            </label>
            <select
              className="sort"
              aria-label="Selected document"
              value={selected.id}
              onChange={(e) => setActiveId(e.target.value)}
            >
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fileName}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="stat-grid">
          <div className="stat">
            <span className="stat-value">{filtered.length}</span>
            <span className="stat-label">Documents</span>
          </div>
          <div className="stat">
            <span className="stat-value">{counts.signals}</span>
            <span className="stat-label">Signals</span>
          </div>
          <div className="stat">
            <span className="stat-value">{counts.bits}</span>
            <span className="stat-label">Info bits</span>
          </div>
          <div className="stat">
            <span className="stat-value">{counts.facts}</span>
            <span className="stat-label">Facts</span>
          </div>
          <div className="stat">
            <span className="stat-value">
              {docs.reduce((n, d) => n + (d.text?.length ?? d.chars ?? 0), 0).toLocaleString()}
            </span>
            <span className="stat-label">Characters</span>
          </div>
        </div>

        <div className="analytics-grid">
          <section className="analytics-panel">
            <h4>Verdict matrix</h4>
            <span className="section-sub">Priority against verdict, from the vault’s document fields.</span>
            <div className="matrix-wrap">
              <table className="matrix">
                <thead>
                  <tr>
                    <th scope="col">Verdict / Priority</th>
                    {PRIORITIES.map((p) => (
                      <th key={p} scope="col">
                        {p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {VERDICTS.map((verdict) => {
                    const rowDocs = filtered.filter((d) => (d.verdict ?? 'Neutral') === verdict)
                    return (
                      <tr key={verdict}>
                        <th scope="row">{verdict}</th>
                        {PRIORITIES.map((priority) => {
                          const matches = rowDocs.filter((d) => (d.priority ?? 'Medium') === priority)
                          return (
                            <td
                              key={priority}
                              className={matches.length ? 'matrix-cell has-items' : 'matrix-cell'}
                            >
                              {matches.length}
                              {matches.length > 0 && (
                                <span className="matrix-names">
                                  {matches.slice(0, 2).map((d) => d.fileName).join(', ')}
                                  {matches.length > 2 ? ` +${matches.length - 2}` : ''}
                                </span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="analytics-panel">
            <h4>Signal categories ({signalTotal})</h4>
            <span className="section-sub">Documents in view, by manual signal category.</span>
            {signalCategories.length === 0 ? (
              <p className="muted tiny">
                No manual signals yet. Add one in the Reader or the Workspace to see the breakdown.
              </p>
            ) : (
              <div className="signal-pie-row">
                <svg
                  className="signal-pie"
                  viewBox="0 0 120 120"
                  role="img"
                  aria-label={`Signal categories: ${signalCategories
                    .map(([name, count]) => `${name} ${count}`)
                    .join(', ')}`}
                >
                  {signalCategories.length === 1 ? (
                    <circle cx="60" cy="60" r="48" fill={pieSlices[0].color} />
                  ) : (
                    pieSlices.map((slice) => (
                      <path key={slice.name} d={slice.path} fill={slice.color} />
                    ))
                  )}
                  <circle cx="60" cy="60" r="19" fill="#fff" />
                </svg>
                <ul className="entity-list">
                  {signalCategories.map(([name, count]) => (
                    <li key={name} className="entity-line">
                      <span className="entity-type">{name}</span>
                      <strong>{count}</strong>
                      <span className="muted tiny">
                        {Math.round((count / signalTotal) * 100)}%
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="analytics-panel">
            <h4>People ({peopleList.length})</h4>
            <span className="section-sub">
              Union of extracted people and manual Person signals. Tag a title (author, president, owner…) — it is
              saved to that person’s wiki profile and reused for new documents.
            </span>
            {peopleList.length === 0 ? (
              <p className="muted tiny">No people detected yet.</p>
            ) : (
              <>
                <ul className="entity-list">
                  {roleList.slice(0, 20).map((person) => {
                    const title = titleValue(person.name)
                    return (
                      <li key={person.name} className="entity-line role-line">
                        <span className="entity-type person">Person</span>
                        <strong>{person.name}</strong>
                        {title && <span className="chip verified">{title}</span>}
                        <span className="muted tiny">
                          {person.count > 0
                            ? `${person.count} doc${person.count === 1 ? '' : 's'}`
                            : 'no docs in this filter'}
                        </span>
                        <input
                          className="role-input"
                          list="person-title-suggestions"
                          value={titleDrafts[person.name.toLowerCase()] ?? title ?? ''}
                          placeholder="Tag title…"
                          aria-label={`Title for ${person.name}`}
                          onChange={(e) => setTitleDraft(person.name, e.target.value)}
                          onBlur={() => commitTitle(person.name)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              commitTitle(person.name)
                            }
                          }}
                        />
                      </li>
                    )
                  })}
                </ul>
                <datalist id="person-title-suggestions">
                  {PERSON_TITLE_SUGGESTIONS.map((suggestion) => (
                    <option key={suggestion} value={suggestion} />
                  ))}
                </datalist>
              </>
            )}
          </section>

          <section className="analytics-panel">
            <h4>Rationale · {selected.fileName}</h4>
            <span className="section-sub">
              {selected.priority ?? 'Medium'} priority · {selected.verdict ?? 'Neutral'} verdict ·{' '}
              {selected.bias ?? 'None'} lean
            </span>
            {selected.significance && (
              <p>
                <strong>Significance:</strong> {selected.significance}
              </p>
            )}
            {selected.extraction?.summary && <p>{selected.extraction.summary}</p>}
            {selected.extraction && selected.extraction.keyValues.length > 0 && (
              <table className="kv compact">
                <tbody>
                  {selected.extraction.keyValues.slice(0, 18).map((kv) => (
                    <tr key={kv.key}>
                      <th scope="row">{kv.key}</th>
                      <td>{kv.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {selected.extraction?.warnings.length ? (
              <ul className="warnings">
                {selected.extraction.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            ) : null}
            <div className="row">
              <button className="btn small" onClick={() => void deepScan()} disabled={deepLoading}>
                {deepLoading ? 'Scanning…' : 'Deep scan'}
              </button>
              <span className="muted tiny">
                {settings.useAI && settings.model
                  ? `${parserStatusName(settings.mode, settings.model)} scan`
                  : 'Pattern scan'}
              </span>
            </div>
            {deepAnswer && <pre className="answer">{deepAnswer}</pre>}
          </section>

          <section className="analytics-panel">
            <h4>Signals ({selectedSignals.length})</h4>
            <span className="section-sub">Edit trust, bias, and prior convictions directly.</span>
            <form className="stack-form" onSubmit={addSignal}>
              <div className="grid two">
                <select
                  value={signalDraft.category}
                  onChange={(e) =>
                    setSignalDraft((d) => ({ ...d, category: e.target.value as ManualSignal['category'] }))
                  }
                >
                  <option>Person</option>
                  <option>Entity</option>
                  <option>Location</option>
                  <option>Publisher</option>
                  <option>Author</option>
                  <option>Event</option>
                </select>
                <input
                  className="span-two"
                  value={signalDraft.value}
                  onChange={(e) => setSignalDraft((d) => ({ ...d, value: e.target.value }))}
                  placeholder="Signal value"
                />
                <input
                  className="span-two"
                  value={signalDraft.note}
                  onChange={(e) => setSignalDraft((d) => ({ ...d, note: e.target.value }))}
                  placeholder="Note / why it matters"
                />
                <select
                  value={signalDraft.politicalBias}
                  onChange={(e) =>
                    setSignalDraft((d) => ({ ...d, politicalBias: e.target.value as PoliticalLean }))
                  }
                >
                  <option>None</option>
                  <option>Left</option>
                  <option>Right</option>
                  <option>Center</option>
                </select>
                <label className="field tiny-field">
                  <span>Trust {signalDraft.trustScore}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={signalDraft.trustScore}
                    onChange={(e) =>
                      setSignalDraft((d) => ({ ...d, trustScore: Number(e.target.value) }))
                    }
                  />
                </label>
                <select
                  value={signalDraft.priorConvictions}
                  onChange={(e) =>
                    setSignalDraft((d) => ({
                      ...d,
                      priorConvictions: e.target.value as ManualSignal['priorConvictions'],
                    }))
                  }
                >
                  <option>Unknown</option>
                  <option>Yes</option>
                  <option>No</option>
                </select>
              </div>
              <button className="btn small">Add signal</button>
            </form>

            {selectedSignals.length === 0 ? (
              <p className="muted tiny">No manual signals for this document yet.</p>
            ) : (
              <div className="signal-edit-list">
                {selectedSignals.map((signal) => (
                  <div className="signal-row" key={signal.id}>
                    <div className="signal-row-head">
                      <span className="chip">{signal.category}</span>
                      <strong>{signal.value}</strong>
                      <button className="btn tiny ghost" onClick={() => removeSignal(signal.id)}>
                        Remove
                      </button>
                    </div>
                    {signal.note && <p className="muted tiny">{signal.note}</p>}
                    <div className="signal-edit-grid">
                      <label className="field tiny-field">
                        <span>Political bias</span>
                        <select
                          value={signal.politicalBias ?? 'None'}
                          onChange={(e) =>
                            updateSignal(signal.id, { politicalBias: e.target.value as PoliticalLean })
                          }
                        >
                          <option>None</option>
                          <option>Left</option>
                          <option>Right</option>
                          <option>Center</option>
                        </select>
                      </label>
                      <label className="field tiny-field">
                        <span>Prior convictions</span>
                        <select
                          value={signal.priorConvictions ?? 'Unknown'}
                          onChange={(e) =>
                            updateSignal(signal.id, {
                              priorConvictions: e.target.value as ManualSignal['priorConvictions'],
                            })
                          }
                        >
                          <option>Unknown</option>
                          <option>Yes</option>
                          <option>No</option>
                        </select>
                      </label>
                      <label className="field tiny-field">
                        <span>Trust {signal.trustScore ?? 50}</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={signal.trustScore ?? 50}
                          onChange={(e) =>
                            updateSignal(signal.id, { trustScore: Number(e.target.value) })
                          }
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="analytics-panel">
            <h4>Info bits ({selectedBits.length})</h4>
            <span className="section-sub">Promote a bit to a shared fact, or filter by type.</span>
            <div className="row">
              <select
                className="sort"
                aria-label="Filter info bits"
                value={bitFilter}
                onChange={(e) => setBitFilter(e.target.value as 'All' | InformationBit['type'])}
              >
                <option value="All">All types</option>
                <option>Insight</option>
                <option>Development</option>
                <option>Crucial</option>
                <option>Correction</option>
                <option>Quote</option>
              </select>
            </div>
            <form className="stack-form" onSubmit={addBit}>
              <div className="grid two">
                <select
                  value={bitDraft.type}
                  onChange={(e) => setBitDraft((d) => ({ ...d, type: e.target.value as InformationBit['type'] }))}
                >
                  <option>Insight</option>
                  <option>Development</option>
                  <option>Crucial</option>
                  <option>Correction</option>
                  <option>Quote</option>
                </select>
                <input
                  className="span-two"
                  value={bitDraft.text}
                  onChange={(e) => setBitDraft((d) => ({ ...d, text: e.target.value }))}
                  placeholder="Info bit text"
                />
              </div>
              <button className="btn small">Add bit</button>
            </form>
            {filteredBits.length === 0 ? (
              <p className="muted tiny">No info bits match this filter.</p>
            ) : (
              <ul className="bit-list">
                {filteredBits.map((bit) => (
                  <li key={bit.id}>
                    <div className="bit-line">
                      <span className={`bit ${bit.type.toLowerCase()}`}>{bit.type}</span>
                      <span>{bit.text}</span>
                    </div>
                    <div className="row">
                      <button className="btn tiny ghost" onClick={() => promoteBit(bit)}>
                        Promote to fact
                      </button>
                      <button className="btn tiny ghost" onClick={() => removeBit(bit.id)}>
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="analytics-panel">
            <h4>Facts ({selectedFacts.length + extractedFacts.length})</h4>
            <form className="inline-form" onSubmit={addFact}>
              <input
                value={factDraft}
                onChange={(e) => setFactDraft(e.target.value)}
                placeholder="Add a fact"
              />
              <button className="btn small">Add</button>
            </form>
            {extractedFacts.length === 0 && selectedFacts.length === 0 && (
              <p className="muted tiny">
                Nothing captured from this document yet. Parse it, or add a fact yourself.
              </p>
            )}
            {extractedFacts.length > 0 && (
              <div className="fact-group">
                <b>From the document ({extractedFacts.length})</b>
                <ul className="fact-list">
                  {extractedFacts.map((fact) => (
                    <li key={`extracted-${fact}`}>
                      <span>{fact}</span>
                      {selectedFacts.includes(fact) ? (
                        <span className="chip">kept</span>
                      ) : (
                        <button
                          className="btn tiny"
                          onClick={() => onUpdateDoc(selected.id, { facts: [...selectedFacts, fact] })}
                          title="Keep this fact on the document"
                        >
                          Keep
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {selectedFacts.length > 0 && (
              <div className="fact-group">
                <b>Kept by you ({selectedFacts.length})</b>
                <ul className="fact-list">
                  {selectedFacts.map((fact) => (
                    <li key={fact}>
                      <span>{fact}</span>
                      <button className="btn tiny ghost" onClick={() => removeFact(fact)}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="analytics-panel">
            <h4>Signal density</h4>
            <span className="section-sub">Manual signals by category for this document.</span>
            {categories.length === 0 ? (
              <p className="muted tiny">No signal categories yet.</p>
            ) : (
              <div className="bar-list">
                {categories.map(([category, count]) => (
                  <div className="bar-row" key={category}>
                    <span className="bar-label">{category}</span>
                    <span className="bar-track">
                      <span
                        className="bar-fill"
                        style={{
                          width: `${Math.max(
                            8,
                            (count / Math.max(1, ...categories.map((c) => c[1]))) * 100,
                          )}%`,
                        }}
                      />
                    </span>
                    <span className="bar-value">{count}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="analytics-panel">
            <h4>Hot words</h4>
            <span className="section-sub">Top recurring terms after common-word filtering.</span>
            <div className="bar-list">
              {hotWords.slice(0, 18).map((item) => (
                <div className="bar-row" key={item.word}>
                  <span className="bar-label">{item.word}</span>
                  <span className="bar-track">
                    <span
                      className="bar-fill"
                      style={{
                        width: `${Math.max(6, (item.count / Math.max(1, ...hotWords.map((h) => h.count))) * 100)}%`,
                      }}
                    />
                  </span>
                  <span className="bar-value">{item.count}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="analytics-panel">
            <h4>Entities &amp; neural link</h4>
            <span className="section-sub">People, organizations, places, and shared links to other documents.</span>
            <div className="grid two">
              <div className="section">
                <h5>People</h5>
                <ul>
                  {(selected.extraction?.people ?? []).map((p) => {
                    const title = titleForPerson(project, p)
                    return (
                      <li key={p}>
                        {p}
                        {title && <span className="chip verified">{title}</span>}
                      </li>
                    )
                  })}
                </ul>
              </div>
              <div className="section">
                <h5>Organizations</h5>
                <ul>{(selected.extraction?.organizations ?? []).map((o) => <li key={o}>{o}</li>)}</ul>
              </div>
              <div className="section">
                <h5>Places</h5>
                <ul>{(selected.extraction?.places ?? []).map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
              <div className="section">
                <h5>Related documents</h5>
                <ul>
                  {relatedDocs.length === 0 ? (
                    <li className="muted">No shared entities found yet.</li>
                  ) : (
                    relatedDocs.map((d) => <li key={d.id}>{d.fileName}</li>)
                  )}
                </ul>
              </div>
            </div>
            {(selected.extraction?.relationships ?? []).length > 0 && (
              <details className="doc-details">
                <summary>Relationships ({selected.extraction?.relationships.length ?? 0})</summary>
                <ul>
                  {(selected.extraction?.relationships ?? []).map((r, i) => (
                    <li key={i}>
                      {r.subject} → <strong>{r.predicate}</strong> → {r.object}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}