import { useEffect } from 'react'
import type { DocTimelineEvent, Extraction } from '../types'

export interface TimelineInput {
  fileName: string
  extraction?: Extraction
  timeline?: DocTimelineEvent[]
  /** The document's own text, so an event can show the line it came from. */
  text?: string
}

export interface TimelineEvent {
  id: string
  key: string
  time: number
  label: string
  detail: string
  fileName: string
  source: 'manual' | 'key value' | 'date'
  /** The part of the source the date came from, with the date itself separated out. */
  excerpt?: SourceExcerpt
  /** True when the source could not be located in the text, so the UI can say so plainly. */
  excerptMissing?: boolean
}

export interface SourceExcerpt {
  before: string
  match: string
  after: string
}

/**
 * The window of the source text around the value a dated item came from. This is what makes a
 * timeline row checkable: instead of a blank preview, the line that produced the date is shown with
 * the date itself marked, so a person can see where it came from without opening the document.
 */
export function excerptAround(source: string, needle: string, radius = 90): SourceExcerpt | null {
  const text = (source ?? '').replace(/\s+/g, ' ').trim()
  const target = (needle ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return null
  if (!target) return { before: '', match: '', after: text.slice(0, radius * 2) }
  const index = text.toLowerCase().indexOf(target.toLowerCase())
  if (index === -1) return null
  const start = Math.max(0, index - radius)
  const end = Math.min(text.length, index + target.length + radius)
  return {
    before: (start > 0 ? '…' : '') + text.slice(start, index),
    match: text.slice(index, index + target.length),
    after: text.slice(index + target.length, end) + (end < text.length ? '…' : ''),
  }
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
}

const monthIndex = (value: string): number | null => {
  const key = value.slice(0, 3).toLowerCase()
  return Object.prototype.hasOwnProperty.call(MONTHS, key) ? MONTHS[key] : null
}

export function parseDate(input: string): number | null {
  const s = input.trim()
  if (!s || /^\d{4}$/.test(s)) return null

  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime()

  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) return new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2])).getTime()

  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/)
  if (m) {
    const month = monthIndex(m[2])
    if (month !== null) return new Date(Number(m[3]), month, Number(m[1])).getTime()
  }

  m = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/)
  if (m) {
    const month = monthIndex(m[1])
    if (month !== null) return new Date(Number(m[3]), month, Number(m[2])).getTime()
  }

  if (!/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.test(s)) return null
  const parsed = new Date(s)
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime()
}

const norm = (value: string): string => value.replace(/\s+/g, ' ').trim().toLowerCase()

export function buildTimeline(items: TimelineInput[]): TimelineEvent[] {
  const events: TimelineEvent[] = []
  const seen = new Set<string>()
  const seenDates = new Set<string>()
  /** The text of the item being walked, so each event can quote the line it came from. */
  let source = ''

  const add = (
    time: number | null,
    label: string,
    detail: string,
    fileName: string,
    sourceKind: TimelineEvent['source'],
    key: string,
    needle?: string,
  ) => {
    if (time === null) return
    if (seen.has(key)) return
    seen.add(key)
    // Quote the value first (a date is the most specific thing to look for), then the label.
    const excerpt = source
      ? excerptAround(source, needle ?? detail) ?? excerptAround(source, label) ?? undefined
      : undefined
    events.push({
      id: `${fileName}-${label}-${events.length}`,
      key,
      time,
      label,
      detail,
      fileName,
      source: sourceKind,
      excerpt,
      excerptMissing: Boolean(source) && !excerpt,
    })
  }

  for (const item of items) {
    const file = item.fileName
    source = item.text ?? ''
    for (const event of item.timeline ?? []) {
      add(
        parseDate(event.date),
        event.event || 'Manual event',
        [event.location, event.userNotes].filter(Boolean).join(' · '),
        file,
        'manual',
        `manual|${event.id.toLowerCase()}|${file.toLowerCase()}`,
        event.date,
      )
    }

    const ex = item.extraction
    if (!ex) continue

    // Labeled dates (works for both the heuristic baseline and merged AI output).
    for (const kv of ex.keyValues) {
      const time = parseDate(kv.value)
      if (time === null) continue
      seenDates.add(`${file.toLowerCase()}|${norm(kv.value)}`)
      add(time, kv.key, kv.value, file, 'key value', `kv|${norm(kv.key)}|${norm(kv.value)}|${file.toLowerCase()}`)
    }

    // Standalone dates the extractor (and the AI) found outside a labeled field.
    for (const date of ex.dates ?? []) {
      const time = parseDate(date)
      if (time === null) continue
      const normDate = norm(date)
      if (seenDates.has(`${file.toLowerCase()}|${normDate}`)) continue
      seenDates.add(`${file.toLowerCase()}|${normDate}`)
      const label = ex.keyValues.find((kv) => norm(kv.value).includes(normDate))?.key ?? 'Date mentioned'
      add(time, label, date, file, 'date', `date|${normDate}|${label.toLowerCase()}|${file.toLowerCase()}`)
    }
  }

  return events.sort((a, b) => a.time - b.time)
}

export function TimelineView({
  events,
  verified,
  onVerify,
  onUnverify,
  onOpen,
  focusKey,
}: {
  events: TimelineEvent[]
  verified: Record<string, { at: string; by?: string }>
  onVerify: (key: string) => void
  onUnverify: (key: string) => void
  onOpen: (fileName: string) => void
  focusKey?: string
}) {
  useEffect(() => {
    if (!focusKey) return
    const el = document.getElementById(`tl-${encodeURIComponent(focusKey)}`)
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusKey])

  if (events.length === 0) {
    return (
      <div className="card empty">
        <h2>No dated events yet</h2>
        <p>
          Extract a document with dates — invoice dates, deadlines, meeting dates — and they will show up here in
          chronological order. Dates are read from the listed dates and key fields the extractor or AI reports.
        </p>
        <p className="muted tiny">Tip: dates in plain text such as “December 9, 2026” or “2026-12-09” are recognized.</p>
      </div>
    )
  }

  const verifiedCount = events.filter((e) => verified[e.key]).length

  return (
    <div className="card timeline-card">
      <div className="card-head">
        <h4>Timeline · {events.length} events</h4>
        <span className="muted tiny">
          dated fields from {new Set(events.map((e) => e.fileName)).size} documents
          {verifiedCount > 0 ? ` · ${verifiedCount} human-reviewed` : ''}
        </span>
      </div>
      <div className="timeline">
        {events.map((event) => {
          const review = verified[event.key]
          return (
            <div
              className={`tl-item ${focusKey && event.key === focusKey ? 'is-focus' : ''}`}
              id={`tl-${encodeURIComponent(event.key)}`}
              key={event.key}
            >
              <span className="tl-marker" />
              <div className="tl-date">
                {new Date(event.time).toLocaleDateString(undefined, {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
              <div className="tl-label">{event.label}</div>
              <div className="tl-value">{event.detail}</div>
              <div className="tl-doc">
                <button className="btn tiny ghost" onClick={() => onOpen(event.fileName)}>
                  {event.fileName}
                </button>
                <span className="muted tiny"> · {event.source}</span>
              </div>
              <details className="tl-source" open>
                <summary>Where this came from</summary>
                {event.excerpt ? (
                  <p className="tl-source-line">
                    {event.excerpt.before}
                    <mark className="tl-source-match">{event.excerpt.match}</mark>
                    {event.excerpt.after}
                  </p>
                ) : event.excerptMissing ? (
                  <p className="muted tiny">
                    The document text does not contain “{event.detail}” as written — this value came from the extracted
                    fields, so it cannot be pointed at a line. Open the document to check it.
                  </p>
                ) : (
                  <p className="muted tiny">
                    No source text was kept for this document, so only the extracted value is shown. Open the document to
                    read it in place.
                  </p>
                )}
                {event.excerpt && (
                  <p className="muted tiny">
                    {event.fileName} · {event.source}
                    {event.detail ? ` · value: ${event.detail}` : ''}
                  </p>
                )}
              </details>
              <div className="tl-verify">
                {review ? (
                  <>
                    <span className="pill verified">
                      ✓ Level 2 · human-reviewed{review.by ? ` · ${review.by}` : ''} ·{' '}
                      {new Date(review.at).toLocaleDateString()}
                    </span>
                    <button className="btn tiny ghost" onClick={() => onUnverify(event.key)}>
                      Undo
                    </button>
                  </>
                ) : (
                  <>
                    <span className="pill warn">Level 1 · auto</span>
                    <button
                      className="btn tiny"
                      onClick={() => onVerify(event.key)}
                      title="A person has checked this dated item against the document"
                    >
                      ✓ Mark reviewed
                    </button>
                  </>
                )}
                <a
                  className="review-link muted tiny"
                  href={`${window.location.origin}${window.location.pathname}?tab=timeline&event=${encodeURIComponent(event.key)}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Link another person can open to review this dated item"
                >
                  Review link
                </a>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
