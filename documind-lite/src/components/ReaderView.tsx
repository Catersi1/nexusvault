import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ollamaChat, type ServerMode } from '../lib/ollama'
import { parserStatusName } from '../lib/providers'
import { looksTagalog, translateText } from '../lib/translate'
import { extractionGroups } from '../lib/extractionGroups'
import type {
  DocTimelineEvent,
  Extraction,
  InformationBit,
  InvestigationPriority,
  ManualSignal,
  PoliticalLean,
  VerdictSlant,
} from '../types'

interface ReaderDoc {
  id: string
  file: File
  text?: string
  pages?: string[]
  ocr?: boolean
  translatedText?: string
  translatedAt?: string
  translationError?: string
  extraction?: Extraction
  notes?: string[]
  signals?: ManualSignal[]
  infoBits?: InformationBit[]
  facts?: string[]
  timeline?: DocTimelineEvent[]
  priority?: InvestigationPriority
  verdict?: VerdictSlant
  bias?: PoliticalLean
  significance?: string
}

interface ReaderSettings {
  baseUrl: string
  model: string
  useAI: boolean
  mode: ServerMode
}

const uid = () => Math.random().toString(36).slice(2, 10)

export function ReaderView({
  doc,
  onClose,
  onUpdateNotes,
  onUpdateDoc,
  settings,
}: {
  doc: ReaderDoc
  onClose: () => void
  onUpdateNotes: (id: string, notes: string[]) => void
  onUpdateDoc: (id: string, patch: Partial<ReaderDoc>) => void
  settings: ReaderSettings
}) {
  const [mode, setMode] = useState<'transcript' | 'source'>(() => {
    const pdf = doc.file.type === 'application/pdf' || /\.pdf$/i.test(doc.file.name)
    const image = doc.file.type.startsWith('image/')
    const text = /\.(txt|md|csv|tsv|json)$/i.test(doc.file.name) || doc.file.type.startsWith('text/')
    // Open on the document itself whenever the source pane can show it.
    return pdf || image || text ? 'source' : 'transcript'
  })
  const [zoom, setZoom] = useState(100)
  const [selected, setSelected] = useState('')
  const [signalDraft, setSignalDraft] = useState({
    category: 'Entity' as ManualSignal['category'],
    value: '',
    note: '',
    politicalBias: 'None' as PoliticalLean,
    trustScore: 50,
    priorConvictions: 'Unknown' as ManualSignal['priorConvictions'],
  })
  const [editingSignal, setEditingSignal] = useState<ManualSignal | null>(null)
  const [bitDraft, setBitDraft] = useState({ text: '', type: 'Insight' as InformationBit['type'] })
  const [editingBit, setEditingBit] = useState<InformationBit | null>(null)
  const [eventDraft, setEventDraft] = useState({ date: '', event: '', location: '', userNotes: '' })
  const [editingEvent, setEditingEvent] = useState<DocTimelineEvent | null>(null)
  const [factDraft, setFactDraft] = useState('')
  const [noteDraft, setNoteDraft] = useState('')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [asking, setAsking] = useState(false)
  const [translating, setTranslating] = useState(false)
  const [translationProgress, setTranslationProgress] = useState<{ done: number; total: number } | null>(null)
  const [showTranslation, setShowTranslation] = useState(true)
  const pageRefs = useRef<Array<HTMLDivElement | null>>([])
  const pages = doc.pages?.length ? doc.pages : doc.text ? [doc.text] : []
  const signals = doc.signals ?? []
  const bits = doc.infoBits ?? []
  const facts = doc.facts ?? []
  const events = doc.timeline ?? []
  const notes = doc.notes ?? []
  const isPdf = doc.file.type === 'application/pdf' || /\.pdf$/i.test(doc.file.name)
  const isImage = doc.file.type.startsWith('image/')
  const isText = /\.(txt|md|csv|tsv|json)$/i.test(doc.file.name) || doc.file.type.startsWith('text/')
  const [fileUrl, setFileUrl] = useState('')

  // One object URL for every file so the source pane can always open the original document,
  // whatever the type.
  useEffect(() => {
    const url = URL.createObjectURL(doc.file)
    setFileUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [doc.file])

  /** Whatever original text we have: the extracted pages, else the read text. */
  const sourceText = (pages.filter((page) => page?.trim()).join('\n\n') || doc.text || '').trim()

  const patch = (next: Partial<ReaderDoc>) => onUpdateDoc(doc.id, next)

  const scrollToPage = (index: number) => {
    pageRefs.current[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const addSignal = (e: FormEvent) => {
    e.preventDefault()
    const value = signalDraft.value.trim()
    if (!value) return
    if (editingSignal) {
      patch({
        signals: signals.map((s) =>
          s.id === editingSignal.id ? { ...editingSignal, ...signalDraft, value } : s,
        ),
      })
      setEditingSignal(null)
    } else {
      patch({
        signals: [
          ...signals,
          {
            id: uid(),
            category: signalDraft.category,
            value,
            note: signalDraft.note.trim() || undefined,
            politicalBias: signalDraft.politicalBias,
            trustScore: signalDraft.trustScore,
            priorConvictions: signalDraft.priorConvictions,
            createdAt: new Date().toISOString(),
          },
        ],
      })
    }
    setSignalDraft((d) => ({ ...d, value: '', note: '' }))
  }

  const saveBit = (e: FormEvent) => {
    e.preventDefault()
    const text = bitDraft.text.trim()
    if (!text) return
    if (editingBit) {
      patch({ infoBits: bits.map((b) => (b.id === editingBit.id ? { ...editingBit, ...bitDraft, text } : b)) })
      setEditingBit(null)
    } else {
      patch({
        infoBits: [
          ...bits,
          { id: uid(), text, type: bitDraft.type, createdAt: new Date().toISOString() },
        ],
      })
    }
    setBitDraft((d) => ({ ...d, text: '' }))
  }

  const addFact = (e: FormEvent) => {
    e.preventDefault()
    const value = factDraft.trim()
    if (!value) return
    patch({ facts: [...facts, value] })
    setFactDraft('')
  }

  const addEvent = (e: FormEvent) => {
    e.preventDefault()
    if (!eventDraft.date.trim() || !eventDraft.event.trim()) return
    if (editingEvent) {
      patch({
        timeline: events.map((ev) =>
          ev.id === editingEvent.id ? { ...editingEvent, ...eventDraft } : ev,
        ),
      })
      setEditingEvent(null)
    } else {
      patch({
        timeline: [
          ...events,
          {
            id: uid(),
            date: eventDraft.date.trim(),
            event: eventDraft.event.trim(),
            location: eventDraft.location.trim() || undefined,
            userNotes: eventDraft.userNotes.trim() || undefined,
          },
        ],
      })
    }
    setEventDraft({ date: '', event: '', location: '', userNotes: '' })
  }

  const addNote = (e: FormEvent) => {
    e.preventDefault()
    const value = noteDraft.trim()
    if (!value) return
    onUpdateNotes(doc.id, [...notes, value])
    setNoteDraft('')
  }

  const removeSignal = (id: string) => patch({ signals: signals.filter((s) => s.id !== id) })
  const removeBit = (id: string) => patch({ infoBits: bits.filter((b) => b.id !== id) })
  const removeFact = (value: string) => patch({ facts: facts.filter((f) => f !== value) })

  /** Facts the document itself states — offered for review, kept only when a person says so. */
  const suggestedFacts = (doc.extraction?.facts ?? []).filter((fact) => !facts.includes(fact))

  const keepFact = (value: string) => {
    const clean = value.trim()
    if (!clean || facts.includes(clean)) return
    patch({ facts: [...facts, clean] })
  }
  const removeEvent = (id: string) => patch({ timeline: events.filter((ev) => ev.id !== id) })

  const promoteBit = (bit: InformationBit) => {
    patch({
      facts: [...facts, bit.text],
      infoBits: bits.filter((b) => b.id !== bit.id),
    })
  }

  const localAnswer = () => {
    const text = doc.text ?? ''
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)
    const keywords = question.toLowerCase().split(/\W+/).filter((w) => w.length > 3)
    const hits = sentences.filter((s) => {
      const lower = s.toLowerCase()
      return keywords.some((w) => lower.includes(w))
    })
    if (hits.length > 0) return hits.slice(0, 3).join('\n\n')
    return sentences.slice(0, 2).join('\n\n') || 'This document has no readable text to search.'
  }

  const ask = async (e: FormEvent) => {
    e.preventDefault()
    if (!question.trim()) return
    if (settings.useAI && settings.model) {
      setAsking(true)
      setAnswer('')
      try {
        const context = [
          `File: ${doc.file.name}`,
          `Pages: ${pages.length}`,
          'Key data:',
          (doc.extraction?.keyValues ?? []).map((kv) => `${kv.key}: ${kv.value}`).join('\n'),
          'Facts:',
          facts.join('\n'),
          'Signals:',
          signals.map((s) => `${s.category}: ${s.value}${s.note ? ` — ${s.note}` : ''}`).join('\n'),
          'Document text:',
          (doc.text ?? '').slice(0, 16000),
        ].join('\n\n')
        const text = await ollamaChat(
          settings.baseUrl,
          settings.model,
          'You are a careful document analyst. Answer only from the context. Cite the relevant label or quote. If the context does not answer, say so plainly.',
          `Question: ${question}\n\n${context}`,
          { mode: settings.mode },
        )
        setAnswer(text.trim() || 'The model returned an empty answer.')
      } catch (err) {
        setAnswer(`${parserStatusName(settings.mode, settings.model)} could not answer: ${err instanceof Error ? err.message : 'unknown error'}`)
      } finally {
        setAsking(false)
      }
    } else {
      setAnswer(localAnswer())
    }
  }

  const translateDocument = async () => {
    if (!doc.text?.trim() || translating) return
    if (!settings.useAI || !settings.model) {
      patch({ translationError: 'Turn on AI and choose a model first.' })
      return
    }
    setTranslating(true)
    setTranslationProgress({ done: 0, total: 1 })
    patch({ translationError: undefined })
    try {
      const translated = await translateText(doc.text, settings, (done, total) =>
        setTranslationProgress({ done, total }),
      )
      patch({
        translatedText: translated,
        translatedAt: new Date().toISOString(),
        translationError: undefined,
      })
    } catch (err) {
      patch({ translationError: err instanceof Error ? err.message : 'Translation failed' })
    } finally {
      setTranslating(false)
      setTranslationProgress(null)
    }
  }

  const captureSelection = () => {
    const value = window.getSelection()?.toString().trim() ?? ''
    if (value) setSelected(value.slice(0, 500))
  }

  const addSelectedAsSignal = () => {
    if (!selected.trim()) return
    patch({
      signals: [
        ...signals,
        {
          id: uid(),
          category: 'Entity',
          value: selected.trim(),
          trustScore: 50,
          priorConvictions: 'Unknown',
          createdAt: new Date().toISOString(),
        },
      ],
    })
    setSelected('')
  }

  const groups = extractionGroups(doc)

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={`Reader: ${doc.file.name}`} onClick={onClose}>
      <div className="reader nexus-reader" onClick={(e) => e.stopPropagation()}>
        <header className="reader-head">
          <div>
            <h3>{doc.file.name}</h3>
            <p className="muted tiny">
              {doc.file.size.toLocaleString()} bytes · {pages.length} page{pages.length === 1 ? '' : 's'} ·{' '}
              {doc.text ? `${doc.text.length.toLocaleString()} chars` : 'no text'}
              {doc.ocr ? ' · OCR' : ''}
              {doc.extraction
                ? ` · ${
                    doc.extraction.mode === 'ai'
                      ? doc.extraction.model?.trim() || parserStatusName(settings.mode, settings.model)
                      : 'local scan'
                  }`
                : ''}
              {doc.significance ? ` · ${doc.significance}` : ''}
            </p>
          </div>
          <div className="reader-head-actions">
            <button className="btn small ghost" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        <div className="reader-body">
          <aside className="reader-side">
            {groups.some(([, items]) => items.length > 0) && (
              <details className="reader-block" open>
                <summary>What was pulled out</summary>
                <div className="reader-groups">
                  {groups
                    .filter(([, items]) => items.length > 0)
                    .map(([label, items]) => (
                      <div key={label} className="reader-group">
                        <b>{label}</b>
                        <div className="chip-list">
                          {items.slice(0, 24).map((item) => (
                            <span className="chip" key={`${label}-${item}`}>
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              </details>
            )}
            <details className="reader-block" open>
              <summary>Pages</summary>
              <div className="reader-page-index">
                {pages.map((_, i) => (
                  <button key={i} className="btn tiny" onClick={() => scrollToPage(i)}>
                    {i + 1}
                  </button>
                ))}
              </div>
              <div className="row">
                <label className="check tiny">
                  Zoom
                  <input
                    type="range"
                    min={50}
                    max={200}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                  />
                  <b>{zoom}%</b>
                </label>
              </div>
            </details>

            <details className="reader-block" open>
              <summary>Case fields</summary>
              <label className="field tiny-field">
                <span>Priority</span>
                <select
                  value={doc.priority ?? 'Medium'}
                  onChange={(e) => patch({ priority: e.target.value as InvestigationPriority })}
                >
                  <option>Routine</option>
                  <option>Low</option>
                  <option>Medium</option>
                  <option>High</option>
                  <option>Critical</option>
                </select>
              </label>
              <label className="field tiny-field">
                <span>Verdict</span>
                <select
                  value={doc.verdict ?? 'Neutral'}
                  onChange={(e) => patch({ verdict: e.target.value as VerdictSlant })}
                >
                  <option>Innocent</option>
                  <option>Neutral</option>
                  <option>Guilty</option>
                </select>
              </label>
              <label className="field tiny-field">
                <span>Political lean</span>
                <select
                  value={doc.bias ?? 'None'}
                  onChange={(e) => patch({ bias: e.target.value as PoliticalLean })}
                >
                  <option>None</option>
                  <option>Left</option>
                  <option>Right</option>
                  <option>Center</option>
                </select>
              </label>
              <label className="field tiny-field">
                <span>Significance</span>
                <input
                  value={doc.significance ?? ''}
                  onChange={(e) => patch({ significance: e.target.value })}
                  placeholder="One-line case note"
                />
              </label>
            </details>

            <details className="reader-block" open>
              <summary>Key facts ({facts.length})</summary>
              {suggestedFacts.length > 0 && (
                <div className="fact-group">
                  <b>From this document ({suggestedFacts.length})</b>
                  <ul className="fact-list">
                    {suggestedFacts.slice(0, 12).map((fact) => (
                      <li key={`suggested-${fact}`}>
                        <span>{fact}</span>
                        <button
                          className="btn tiny"
                          onClick={() => keepFact(fact)}
                          title="Keep this fact on the document"
                        >
                          Keep
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <ul className="fact-list">
                {facts.length === 0 && <li className="muted tiny">No facts kept yet.</li>}
                {facts.map((fact) => (
                  <li key={fact}>
                    <span>{fact}</span>
                    <button className="btn tiny ghost" onClick={() => removeFact(fact)}>
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <form className="inline-form" onSubmit={addFact}>
                <input
                  value={factDraft}
                  onChange={(e) => setFactDraft(e.target.value)}
                  placeholder="Add a fact"
                />
                <button className="btn tiny">Add</button>
              </form>
            </details>

            <details className="reader-block" open>
              <summary>Signals ({signals.length})</summary>
              <ul className="signal-list">
                {signals.length === 0 && <li className="muted tiny">No signals yet.</li>}
                {signals.map((signal) => (
                  <li key={signal.id}>
                    <div className="signal-line">
                      <span className="chip">{signal.category}</span>
                      <strong>{signal.value}</strong>
                      <span className="muted tiny">
                        {signal.trustScore ?? 50} trust · {signal.politicalBias ?? 'None'} ·{' '}
                        {signal.priorConvictions ?? 'Unknown'}
                      </span>
                    </div>
                    {signal.note && <p className="muted tiny">{signal.note}</p>}
                    <div className="row">
                      <button
                        className="btn tiny ghost"
                        onClick={() => {
                          setEditingSignal(signal)
                          setSignalDraft({
                            category: signal.category,
                            value: signal.value,
                            note: signal.note ?? '',
                            politicalBias: signal.politicalBias ?? 'None',
                            trustScore: signal.trustScore ?? 50,
                            priorConvictions: signal.priorConvictions ?? 'Unknown',
                          })
                        }}
                      >
                        Edit
                      </button>
                      <button className="btn tiny ghost" onClick={() => removeSignal(signal.id)}>
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <form className="stack-form" onSubmit={addSignal}>
                <div className="grid two">
                  <label className="field tiny-field">
                    <span>Category</span>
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
                  </label>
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
                  <label className="field tiny-field">
                    <span>Political bias</span>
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
                  </label>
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
                  <label className="field tiny-field">
                    <span>Prior convictions</span>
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
                  </label>
                </div>
                <button className="btn tiny">{editingSignal ? 'Save signal' : 'Add signal'}</button>
              </form>
            </details>

            <details className="reader-block" open>
              <summary>Intel / info bits ({bits.length})</summary>
              <ul className="bit-list">
                {bits.length === 0 && <li className="muted tiny">No info bits yet.</li>}
                {bits.map((bit) => (
                  <li key={bit.id}>
                    <div className="bit-line">
                      <span className={`bit ${bit.type.toLowerCase()}`}>{bit.type}</span>
                      <span>{bit.text}</span>
                    </div>
                    <div className="row">
                      <button className="btn tiny ghost" onClick={() => promoteBit(bit)}>
                        Promote to fact
                      </button>
                      <button
                        className="btn tiny ghost"
                        onClick={() => {
                          setEditingBit(bit)
                          setBitDraft({ text: bit.text, type: bit.type })
                        }}
                      >
                        Edit
                      </button>
                      <button className="btn tiny ghost" onClick={() => removeBit(bit.id)}>
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <form className="stack-form" onSubmit={saveBit}>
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
                <button className="btn tiny">{editingBit ? 'Save bit' : 'Add bit'}</button>
              </form>
            </details>

            <details className="reader-block" open>
              <summary>Events ({events.length})</summary>
              <ul className="event-list">
                {events.length === 0 && <li className="muted tiny">No manual events yet.</li>}
                {events.map((event) => (
                  <li key={event.id}>
                    <div className="event-line">
                      <b>{event.date}</b>
                      <span>{event.event}</span>
                    </div>
                    {(event.location || event.userNotes) && (
                      <p className="muted tiny">
                        {[event.location, event.userNotes].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <div className="row">
                      <button
                        className="btn tiny ghost"
                        onClick={() => {
                          setEditingEvent(event)
                          setEventDraft({
                            date: event.date,
                            event: event.event,
                            location: event.location ?? '',
                            userNotes: event.userNotes ?? '',
                          })
                        }}
                      >
                        Edit
                      </button>
                      <button className="btn tiny ghost" onClick={() => removeEvent(event.id)}>
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
              <form className="stack-form" onSubmit={addEvent}>
                <div className="grid two">
                  <input
                    value={eventDraft.date}
                    onChange={(e) => setEventDraft((d) => ({ ...d, date: e.target.value }))}
                    placeholder="Date (YYYY-MM-DD)"
                  />
                  <input
                    value={eventDraft.event}
                    onChange={(e) => setEventDraft((d) => ({ ...d, event: e.target.value }))}
                    placeholder="Event"
                  />
                  <input
                    value={eventDraft.location}
                    onChange={(e) => setEventDraft((d) => ({ ...d, location: e.target.value }))}
                    placeholder="Location"
                  />
                  <input
                    value={eventDraft.userNotes}
                    onChange={(e) => setEventDraft((d) => ({ ...d, userNotes: e.target.value }))}
                    placeholder="Your notes"
                  />
                </div>
                <button className="btn tiny">{editingEvent ? 'Save event' : 'Add event'}</button>
              </form>
            </details>

            <details className="reader-block">
              <summary>Notes ({notes.length})</summary>
              <ul className="note-list">
                {notes.length === 0 && <li className="muted tiny">No notes yet.</li>}
                {notes.map((note, i) => (
                  <li key={i}>
                    <span>{note}</span>
                    <button
                      className="btn tiny ghost"
                      onClick={() => onUpdateNotes(doc.id, notes.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
              <form className="note-form" onSubmit={addNote}>
                <textarea
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Add a note…"
                  rows={2}
                />
                <button className="btn tiny">Add note</button>
              </form>
            </details>
          </aside>

          <div className="reader-main">
            <div className="reader-toolbar">
              <div className="segmented" role="group" aria-label="Reader view">
                <button className={mode === 'transcript' ? 'active' : ''} onClick={() => setMode('transcript')}>
                  Transcript
                </button>
                <button className={mode === 'source' ? 'active' : ''} onClick={() => setMode('source')}>
                  Source
                </button>
              </div>
              <div className="row">
                <button className="btn tiny" onClick={captureSelection}>
                  Capture selection
                </button>
                <span className="muted tiny">Zoom {zoom}%</span>
              </div>
            </div>

            <div className="reader-stage" style={{ zoom: zoom / 100 }}>
              {mode === 'transcript' ? (
                <div className="reader-transcript" onMouseUp={captureSelection}>
                  {pages.length === 0 && <p className="muted">No extracted text.</p>}
                  {pages.map((page, i) => (
                    <div
                      key={i}
                      className="reader-page"
                      ref={(el) => {
                        pageRefs.current[i] = el
                      }}
                      data-page={i + 1}
                    >
                      {pages.length > 1 && (
                        <div className="reader-page-head">
                          Page {i + 1} of {pages.length}
                        </div>
                      )}
                      <pre>{page}</pre>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="reader-source">
                  {isPdf && fileUrl ? (
                    <div className="pdf-source-wrap">
                      <iframe className="pdf-source-frame" src={fileUrl} title={doc.file.name} />
                      <div className="row">
                        <a className="pdf-source-link muted tiny" href={fileUrl} target="_blank" rel="noreferrer">
                          Open original PDF in a new tab
                        </a>
                        <a className="pdf-source-link muted tiny" href={fileUrl} download={doc.file.name}>
                          Download
                        </a>
                      </div>
                      {sourceText && (
                        <div className="source-text pdf-text-fallback">
                          <p className="muted tiny">
                            If the viewer above is blank or blocked, this is the text read from the PDF:
                          </p>
                          {pages.map((page, i) => (
                            <div key={i}>
                              {pages.length > 1 && <div className="source-page-label">Page {i + 1}</div>}
                              <pre>{page}</pre>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : isImage && fileUrl ? (
                    <div className="source-image-wrap">
                      <img className="source-image" src={fileUrl} alt={doc.file.name} />
                      <a className="pdf-source-link muted tiny" href={fileUrl} target="_blank" rel="noreferrer">
                        Open original image in a new tab
                      </a>
                      {sourceText && <pre className="source-plain">{sourceText}</pre>}
                    </div>
                  ) : (
                    <div className="source-file">
                      <div className="source-file-head">
                        <strong>{doc.file.name}</strong>
                        <span className="muted tiny">
                          {doc.file.type || 'unknown type'} · {doc.file.size.toLocaleString()} bytes
                          {isText ? ' · text file' : ''}
                        </span>
                      </div>
                      <div className="row">
                        <a className="btn tiny ghost" href={fileUrl} target="_blank" rel="noreferrer">
                          Open original in a new tab
                        </a>
                        <a className="btn tiny ghost" href={fileUrl} download={doc.file.name}>
                          Download original
                        </a>
                      </div>
                      {sourceText ? (
                        <pre className="source-plain">{sourceText}</pre>
                      ) : (
                        <p className="muted">
                          This file has no readable text yet. Use the buttons above to open or download the original.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {selected && (
              <div className="selection-pop">
                <span className="muted tiny">Selection captured</span>
                <button className="btn tiny" onClick={addSelectedAsSignal}>
                  Add as signal
                </button>
                <button className="btn tiny ghost" onClick={() => setSelected('')}>
                  Cancel
                </button>
              </div>
            )}

            <section className="ai-panel">
              <h4>Ask this document</h4>
              <form className="stack-form" onSubmit={ask}>
                <textarea
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask about people, dates, amounts, contradictions, or what happens next…"
                  rows={3}
                />
                <div className="row">
                  <button className="btn tiny" disabled={asking}>
                    {asking ? 'Asking…' : settings.useAI && settings.model ? `Ask ${parserStatusName(settings.mode, settings.model)}` : 'Answer locally'}
                  </button>
                  {settings.useAI && !settings.model && (
                    <span className="muted tiny">Pick a model in the sidebar to use AI.</span>
                  )}
                </div>
              </form>
              {answer && <pre className="answer">{answer}</pre>}
            </section>

            <section className="ai-panel translation-panel">
              <h4>Translation</h4>
              {doc.translatedText ? (
                <>
                  <div className="row">
                    <button className="btn tiny" onClick={() => setShowTranslation((value) => !value)}>
                      {showTranslation ? 'Show original' : 'Show translation'}
                    </button>
                    <span className="muted tiny">
                      {doc.translatedAt ? new Date(doc.translatedAt).toLocaleString() : parserStatusName(settings.mode, settings.model)}
                    </span>
                  </div>
                  <div className="translation-grid">
                    <div>
                      <h5>Original</h5>
                      <pre>{doc.text ?? 'No text'}</pre>
                    </div>
                    {showTranslation && (
                      <div>
                        <h5>English</h5>
                        <pre>{doc.translatedText}</pre>
                      </div>
                    )}
                  </div>
                  <div className="row">
                    <button className="btn tiny ghost" onClick={translateDocument} disabled={translating}>
                      {translating
                        ? `Translating… ${translationProgress?.done ?? 0}/${translationProgress?.total ?? 1}`
                        : 'Re-translate'}
                    </button>
                  </div>
                  {doc.translationError && <p className="error tiny">{doc.translationError}</p>}
                </>
              ) : (
                <>
                  <p className="muted tiny">
                    {looksTagalog(doc.text ?? '')
                      ? `Tagalog detected. Translate to English with ${parserStatusName(settings.mode, settings.model)}.`
                      : `Translate this document to English with ${parserStatusName(settings.mode, settings.model)}.`}
                  </p>
                  <button className="btn tiny" onClick={translateDocument} disabled={translating}>
                    {translating
                      ? `Translating… ${translationProgress?.done ?? 0}/${translationProgress?.total ?? 1}`
                      : 'Translate this doc'}
                  </button>
                  {doc.translationError && <p className="error tiny">{doc.translationError}</p>}
                </>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  )
}