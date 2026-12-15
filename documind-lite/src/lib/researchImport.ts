import type { Extraction } from '../types'

/** One research response, as it comes back from a source. */
export interface ResearchItem {
  title: string
  url: string
  snippet: string
  /** Where it came from: Wikipedia, an API catalog entry, a clipped page. */
  source?: string
  /** ISO timestamp of when it was fetched. */
  fetchedAt?: string
  /** Full article text when the in-app reader fetched it; otherwise the snippet is used. */
  body?: string
}

/**
 * Turn a research response into document text that the normal pipeline can parse. The result is
 * plain text laid out as labelled lines, so the heuristic extractor finds the same things it finds
 * in an uploaded file: the source address becomes a Website value, the date a Date value, and the
 * prose yields people, organizations and places.
 */
export function researchDocumentText(item: ResearchItem): string {
  const body = (item.body ?? item.snippet ?? '').replace(/\s+/g, ' ').trim()
  const lines = [
    `Research: ${item.title.trim()}`,
    `Source: ${item.source?.trim() || 'Research'}`,
    item.url.trim() ? `Link: ${item.url.trim()}` : '',
    item.fetchedAt ? `Retrieved: ${item.fetchedAt.slice(0, 10)}` : '',
    '',
    body,
  ]
  return lines.filter((line, index) => line !== '' || index === 4).join('\n').trim()
}

/** A file name that says where the text came from, and stays a valid, short file name. */
export function researchFileName(item: ResearchItem): string {
  const base = (item.title || 'research').replace(/[^\w\s.-]/g, '').replace(/\s+/g, ' ').trim()
  return `${(base || 'research').slice(0, 80)}.txt`
}

/** A one-line summary of what a parsed research document yielded, for the card. */
export function researchSummaryLine(extraction: Extraction | undefined): string {
  if (!extraction) return 'not parsed yet'
  const parts = [
    extraction.people.length ? `${extraction.people.length} people` : '',
    extraction.organizations.length ? `${extraction.organizations.length} organizations` : '',
    extraction.places.length ? `${extraction.places.length} places` : '',
    extraction.dates.length ? `${extraction.dates.length} dates` : '',
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : 'nothing extracted yet'
}
