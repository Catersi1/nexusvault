import { useEffect, useMemo, useState } from 'react'
import type { Extraction } from '../types'
import { buildLibraryCsv } from '../lib/libraryCsv'
import { findKv, invoiceNumber } from '../lib/libraryFields'
import { fmtBytes } from '../lib/util'

type LibraryDoc = {
  id: string
  file: File
  createdAt: number
  text?: string
  ocr?: boolean
  status: 'reading' | 'analyzing' | 'done' | 'error'
  error?: string
  extraction?: Extraction
  pendingAi?: boolean
  aiProgress?: number
}

type Filter = 'all' | 'reviewed' | 'ocr' | 'ai' | 'needs-ai' | 'errors'

const fmtDate = (value: number): string =>
  new Date(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

const fileIcon = (name: string): string => {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'pdf') return 'PDF'
  if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff'].includes(ext)) return 'IMG'
  if (['txt', 'md', 'csv', 'tsv', 'json', 'docx'].includes(ext)) return 'TXT'
  return 'DOC'
}

const hasOcr = (doc: LibraryDoc): boolean => Boolean(doc.ocr || doc.extraction?.ocr)

const snapshot = (doc: LibraryDoc): [string, string][] => {
  const ex = doc.extraction
  const items: [string, string][] = []
  const add = (label: string, value?: string) => {
    const clean = value?.trim()
    if (clean && !items.some(([key]) => key === label)) items.push([label, clean])
  }

  add('Invoice', invoiceNumber(doc))
  add('PO', findKv(ex, /^(?:po|purchase order)(?:\s*(?:number|no\.?|#|id))?$/i))
  add('Total', findKv(ex, /^(?:total(?:\s*due)?|amount due|balance due)$/i))
  add('Date', findKv(ex, /^(?:date|invoice date)$/i))

  if (items.length === 0) {
    for (const kv of ex?.keyValues.slice(0, 2) ?? []) add(kv.key, kv.value)
  }
  return items.slice(0, 4)
}

const statusInfo = (doc: LibraryDoc, parserName: string): { label: string; tone: string } => {
  if (doc.status === 'reading') return { label: 'Reading…', tone: 'reading' }
  if (doc.status === 'analyzing')
    return { label: `Running ${parserName}… ${Math.round(doc.aiProgress ?? 0)}%`, tone: 'analyzing' }
  if (doc.status === 'error') return { label: 'Could not read', tone: 'error' }
  if (doc.pendingAi) return { label: `Queued for ${parserName}`, tone: 'analyzing' }
  if (doc.extraction?.mode === 'ai')
    return { label: `Done with ${doc.extraction.model?.trim() || parserName}`, tone: 'ai' }
  return { label: 'Local scan only', tone: 'local' }
}

export function LibraryView({
  docs,
  onAnalyze,
  onRead,
  onRemove,
  onDownloadExtraction,
  onDownloadAll,
  onAdd,
  verified,
  onVerifyDoc,
  onUnverifyDoc,
  focusDoc,
  parserName = 'the selected model',
}: {
  docs: LibraryDoc[]
  onAnalyze: (id: string) => void
  onRead: (id: string) => void
  onRemove: (id: string) => void
  onDownloadExtraction: (doc: LibraryDoc) => void
  onDownloadAll: () => void
  onAdd: () => void
  verified: Record<string, { at: string; by?: string }>
  onVerifyDoc: (id: string) => void
  onUnverifyDoc: (id: string) => void
  focusDoc?: string
  /** "Grok · grok-4.7" — the model this library will run, named on every AI status. */
  parserName?: string
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size'>('newest')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // A shared review link (?tab=library&doc=<id>) must land on a visible row.
  useEffect(() => {
    if (!focusDoc) return
    setFilter('all')
    setQuery('')
    setSelectedId(focusDoc)
    const el = document.getElementById(`lib-${focusDoc}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusDoc, docs.length])

  const counts: Record<Filter, number> = {
    all: docs.length,
    reviewed: docs.filter((doc) => verified[doc.id]).length,
    ocr: docs.filter(hasOcr).length,
    ai: docs.filter((doc) => doc.extraction?.mode === 'ai').length,
    'needs-ai': docs.filter((doc) => Boolean(doc.text) && doc.extraction?.mode !== 'ai').length,
    errors: docs.filter((doc) => doc.status === 'error').length,
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = docs.filter((doc) => {
      if (filter === 'reviewed' && !verified[doc.id]) return false
      if (filter === 'ocr' && !hasOcr(doc)) return false
      if (filter === 'ai' && doc.extraction?.mode !== 'ai') return false
      if (filter === 'needs-ai' && !(doc.text && doc.extraction?.mode !== 'ai')) return false
      if (filter === 'errors' && doc.status !== 'error') return false
      if (!q) return true

      const ex = doc.extraction
      const haystack = [
        doc.file.name,
        doc.text ?? '',
        ex?.summary ?? '',
        ...(ex?.people ?? []),
        ...(ex?.organizations ?? []),
        ...(ex?.places ?? []),
        ...(ex?.dates ?? []),
        ...(ex?.amounts ?? []),
        ...(ex?.actionItems ?? []),
        ...(ex?.keyValues ?? []).flatMap((kv) => [kv.key, kv.value]),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })

    const sorted = [...rows]
    if (sortBy === 'name') sorted.sort((a, b) => a.file.name.localeCompare(b.file.name))
    else if (sortBy === 'size') sorted.sort((a, b) => b.file.size - a.file.size)
    else sorted.sort((a, b) => b.createdAt - a.createdAt)
    return sorted
  }, [docs, filter, query, sortBy, verified])

  const selected = filtered.find((doc) => doc.id === selectedId) ?? filtered[0] ?? null
  const totalChars = docs.reduce((sum, doc) => sum + (doc.text?.length ?? 0), 0)

  const removeSelected = (id: string) => {
    onRemove(id)
    if (selectedId === id) setSelectedId(null)
  }

  const downloadCsv = () => {
    if (filtered.length === 0) return
    const csv = buildLibraryCsv(filtered)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `documind-library-${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const detailGroup = (title: string, items: string[]) =>
    items.length > 0 ? (
      <div className="detail-group">
        <h4>{title}</h4>
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    ) : null

  return (
    <section className="library-page">
      <div className="library-head">
        <div className="library-title">
          <p className="muted tiny">Vault</p>
          <h2>
            Library <span className="library-count">{filtered.length}</span>
          </h2>
          <span className="muted tiny">
            {docs.length} document{docs.length === 1 ? '' : 's'} · every item in this browser
          </span>
        </div>
        <div className="library-actions">
          <button className="btn small" onClick={onAdd}>
            Add documents
          </button>
          {docs.length > 0 && (
            <button
              className="btn small ghost"
              onClick={downloadCsv}
              disabled={filtered.length === 0}
              title={
                filtered.length === docs.length
                  ? 'Download all visible documents as CSV'
                  : `Download the ${filtered.length} visible documents as CSV`
              }
            >
              Download CSV
            </button>
          )}
          {docs.some((doc) => doc.extraction) && (
            <button className="btn small ghost" onClick={onDownloadAll}>
              Download all JSON
            </button>
          )}
        </div>
      </div>

      <div className="library-stats">
        <div className="library-stat">
          <strong>{docs.length}</strong>
          <span>documents</span>
        </div>
        <div className="library-stat">
          <strong>{counts.ocr}</strong>
          <span>scanned / OCR</span>
        </div>
        <div className="library-stat">
          <strong>{counts.ai}</strong>
          <span>AI-enriched</span>
        </div>
        <div className="library-stat">
          <strong>{totalChars.toLocaleString()}</strong>
          <span>characters read</span>
        </div>
        <div className="library-stat">
          <strong>{counts.reviewed}</strong>
          <span>human-reviewed</span>
        </div>
      </div>

      <div className="library-toolbar">
        <input
          className="search"
          placeholder="Search name, text, people, amounts…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search documents"
        />
        <select
          className="sort"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'size')}
          aria-label="Sort documents"
        >
          <option value="newest">Newest</option>
          <option value="name">Name</option>
          <option value="size">Size</option>
        </select>
      </div>

      <div className="library-filters" role="group" aria-label="Filter documents">
        {(
          [
            ['all', 'All'],
            ['reviewed', 'Reviewed'],
            ['ocr', 'OCR'],
            ['ai', 'AI'],
            ['needs-ai', 'Needs AI'],
            ['errors', 'Errors'],
          ] as [Filter, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`filter-chip ${filter === value ? 'active' : ''}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
            <span className="filter-count">{counts[value]}</span>
          </button>
        ))}
      </div>

      <div className="library-layout">
        <div className="library-list" role="table" aria-label="All documents">
          <div className="library-list-head" aria-hidden="true">
            <span>Document</span>
            <span>Key data</span>
            <span>Status</span>
            <span>Actions</span>
          </div>

          {filtered.map((doc) => {
            const status = statusInfo(doc, parserName)
            const items = snapshot(doc)
            const ocrPercent =
              doc.extraction?.ocrConfidence != null ? Math.round(doc.extraction.ocrConfidence) : null
            const warnings = doc.extraction?.warnings ?? []
            return (
              <div
                key={doc.id}
                id={`lib-${doc.id}`}
                className={`library-row ${selected?.id === doc.id ? 'is-selected' : ''} ${
                  focusDoc === doc.id ? 'is-focus' : ''
                }`}
                role="row"
                onDoubleClick={() => onRead(doc.id)}
              >
                <button
                  type="button"
                  className="lib-doc"
                  onClick={() => setSelectedId(doc.id)}
                  aria-pressed={selected?.id === doc.id}
                >
                  <span className="lib-icon" aria-hidden="true">
                    {fileIcon(doc.file.name)}
                  </span>
                  <span className="lib-doc-copy">
                    <span className="lib-name">{doc.file.name}</span>
                    <span className="lib-meta">
                      {fmtBytes(doc.file.size)} ·{' '}
                      {doc.text ? `${doc.text.length.toLocaleString()} chars` : 'not read'} ·{' '}
                      {fmtDate(doc.createdAt)}
                    </span>
                  </span>
                </button>

                <div className="lib-kv">
                  {items.length > 0 ? (
                    items.map(([label, value]) => (
                      <span className="lib-kv-item" key={label}>
                        <small>{label}</small>
                        <b title={value}>{value}</b>
                      </span>
                    ))
                  ) : (
                    <span className="muted tiny">No labeled key data</span>
                  )}
                </div>

                <div className="lib-status">
                  <span className={`pill ${status.tone}`}>{status.label}</span>
                  {verified[doc.id] ? (
                    <span className="pill verified" title="A person checked this document against the original">
                      ✓ Level 2 reviewed
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="pill level-auto"
                      onClick={() => onRead(doc.id)}
                      title="Level 1 — extracted automatically. Open the document page to check it against the original."
                    >
                      Level 1 · open
                    </button>
                  )}
                  {hasOcr(doc) && (
                    <span className="pill ocr">
                      OCR {ocrPercent != null ? `${ocrPercent}%` : ''}
                    </span>
                  )}
                  {doc.extraction && warnings.length > 0 && (
                    <span
                      className="pill warn"
                      title={warnings.join(' ')}
                      aria-label={`${warnings.length} extraction warnings`}
                    >
                      {warnings.length} warning{warnings.length === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                <div className="lib-actions">
                  <button className="btn tiny" onClick={() => onRead(doc.id)}>
                    View
                  </button>
                  <button
                    className="btn tiny ghost"
                    onClick={() => onAnalyze(doc.id)}
                    disabled={!doc.text || doc.status === 'reading' || doc.status === 'analyzing'}
                    title={
                      doc.text
                        ? doc.extraction?.mode === 'ai'
                          ? `Re-run with ${parserName}`
                          : `Run with ${parserName}`
                        : 'Read the document first'
                    }
                  >
                    {doc.extraction?.mode === 'ai' ? 'Re-run AI' : 'Analyze'}
                  </button>
                  <button
                    className="btn tiny ghost danger"
                    onClick={() => removeSelected(doc.id)}
                    title="Remove"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <div className="library-empty">
              <h3>No documents match</h3>
              <p>Try a different search or switch back to All.</p>
              <button
                className="btn small"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                }}
              >
                Clear filters
              </button>
            </div>
          )}
        </div>

        <aside className="library-detail" aria-live="polite">
          {selected ? (
            <>
              <div className="detail-head">
                <div>
                  <p className="muted tiny">Selected document</p>
                  <h3>{selected.file.name}</h3>
                  <p className="muted tiny">
                    <span className={`pill ${statusInfo(selected, parserName).tone}`}>{statusInfo(selected, parserName).label}</span>{' '}
                    {fmtBytes(selected.file.size)} · {fmtDate(selected.createdAt)} ·{' '}
                    {selected.text ? `${selected.text.length.toLocaleString()} chars` : 'not read'} ·{' '}
                    {selected.extraction?.mode === 'ai'
                      ? `parsed with ${selected.extraction.model?.trim() || parserName}`
                      : selected.extraction
                        ? 'local scan'
                        : 'not analyzed'}
                  </p>
                </div>
                <div className="detail-actions">
                  <button className="btn small" onClick={() => onRead(selected.id)}>
                    View original
                  </button>
                  <button
                    className="btn small ghost"
                    onClick={() => onDownloadExtraction(selected)}
                    disabled={!selected.extraction}
                  >
                    JSON
                  </button>
                  <button
                    className="btn small ghost danger"
                    onClick={() => removeSelected(selected.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>

              <div className="wiki-verify detail-verify">
                {verified[selected.id] ? (
                  <>
                    <span className="pill verified">
                      ✓ Level 2 · human-reviewed
                      {verified[selected.id].by ? ` · ${verified[selected.id].by}` : ''} ·{' '}
                      {new Date(verified[selected.id].at).toLocaleDateString()}
                    </span>
                    <button className="btn tiny ghost" onClick={() => onUnverifyDoc(selected.id)}>
                      Undo
                    </button>
                  </>
                ) : (
                  <>
                    <span className="pill warn">Level 1 · not human-reviewed</span>
                    <button
                      className="btn tiny"
                      onClick={() => onVerifyDoc(selected.id)}
                      title="A person has read this document and checked the extracted data against the original"
                    >
                      ✓ Mark human-reviewed
                    </button>
                  </>
                )}
                <a
                  className="review-link muted tiny"
                  href={`${window.location.origin}${window.location.pathname}?tab=library&doc=${encodeURIComponent(selected.id)}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Link another person can open to review this document"
                >
                  Review link
                </a>
              </div>

              {selected.error && <p className="error">{selected.error}</p>}
              {selected.status === 'reading' && (
                <p className="muted">Reading this document…</p>
              )}
              {selected.status === 'analyzing' && (
                <p className="muted">Running {parserName}…</p>
              )}
              {selected.status === 'done' && selected.pendingAi && (
                <p className="muted">Queued for {parserName} — it will run automatically.</p>
              )}

              {selected.extraction ? (
                <>
                  {selected.extraction.summary && (
                    <section className="detail-section">
                      <h4>Summary</h4>
                      <p>{selected.extraction.summary}</p>
                    </section>
                  )}

                  {selected.extraction.warnings.length > 0 && (
                    <section className="detail-section">
                      <h4>Warnings</h4>
                      <ul className="warnings">
                        {selected.extraction.warnings.map((warning, i) => (
                          <li key={i}>{warning}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <section className="detail-section">
                    <h4>Key data</h4>
                    <table className="kv">
                      <tbody>
                        {selected.extraction.keyValues.map((kv) => (
                          <tr key={kv.key}>
                            <th scope="row">{kv.key}</th>
                            <td>{kv.value}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>

                  <div className="detail-grid">
                    {detailGroup('People', selected.extraction.people)}
                    {detailGroup('Organizations', selected.extraction.organizations)}
                    {detailGroup('Places', selected.extraction.places)}
                    {detailGroup('Dates', selected.extraction.dates)}
                    {detailGroup('Amounts', selected.extraction.amounts)}
                    {detailGroup('Action items', selected.extraction.actionItems)}
                  </div>

                  {selected.extraction.relationships.length > 0 && (
                    <section className="detail-section">
                      <h4>Relationships</h4>
                      <ul className="detail-relationships">
                        {selected.extraction.relationships.map((rel, i) => (
                          <li key={i}>
                            {rel.subject} → <strong>{rel.predicate}</strong> → {rel.object}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <details className="detail-raw">
                    <summary>Raw extracted text</summary>
                    <pre>{selected.text}</pre>
                  </details>
                </>
              ) : (
                <section className="detail-section">
                  <h4>Not analyzed yet</h4>
                  <p>
                    {selected.text
                      ? `The text is available. Run ${parserName} for a fuller extraction, or use the local scan if it is already there.`
                      : 'This file has not been read yet.'}
                  </p>
                  {selected.text && (
                    <button
                      className="btn small"
                      onClick={() => onAnalyze(selected.id)}
                      disabled={
                        selected.status === 'reading' || selected.status === 'analyzing'
                      }
                    >
                      Run with AI
                    </button>
                  )}
                </section>
              )}
            </>
          ) : (
            <div className="card empty">
              <h3>Select a document</h3>
              <p>Choose any document in the list to see its key data and details.</p>
            </div>
          )}
        </aside>
      </div>

      <div className="library-foot">
        <span className="muted tiny">
          Showing {filtered.length} of {docs.length} documents. Every document is listed; use search
          to narrow.
        </span>
      </div>
    </section>
  )
}