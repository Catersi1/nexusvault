import type { Extraction } from '../types'
import { findKv, invoiceNumber } from './libraryFields'

export type LibraryCsvDoc = {
  file: File | { name: string; size: number }
  createdAt: number
  text?: string
  ocr?: boolean
  status: 'reading' | 'analyzing' | 'done' | 'error'
  extraction?: Extraction
}

const statusLabel = (doc: LibraryCsvDoc): string => {
  if (doc.status === 'reading') return 'Reading…'
  if (doc.status === 'analyzing') return 'Running AI…'
  if (doc.status === 'error') return 'Could not read'
  if (doc.extraction?.mode === 'ai') return 'Done with AI'
  return 'Local scan only'
}

const extension = (name: string): string => name.split('.').pop()?.toUpperCase() ?? ''

const cell = (value: unknown): string => `"${String(value ?? '').replace(/"/g, '""')}"`

const HEADERS = [
  'Filename',
  'Type',
  'Size (bytes)',
  'Added (UTC)',
  'Status',
  'OCR',
  'OCR confidence',
  'AI mode',
  'Warnings',
  'Summary',
  'Invoice',
  'PO',
  'Total',
  'Date',
  'Key values',
  'People',
  'Organizations',
  'Places',
  'Dates',
  'Amounts',
  'Action items',
  'Relationships',
  'Characters',
]

export const buildLibraryCsv = (docs: LibraryCsvDoc[]): string => {
  const rows = docs.map((doc) => {
    const ex = doc.extraction
    const invoice = invoiceNumber(doc)
    const po = findKv(ex, /^(?:po|purchase order)(?:\s*(?:number|no\.?|#|id))?$/i)
    const total = findKv(ex, /^(?:total(?:\s*due)?|amount due|balance due)$/i)
    const date = findKv(ex, /^(?:date|invoice date)$/i)
    const keyValues =
      ex?.keyValues.map((kv) => `${kv.key}: ${kv.value}`).join(' | ') ?? ''
    const relationships =
      ex?.relationships.map((rel) => `${rel.subject} -> ${rel.predicate} -> ${rel.object}`).join(' | ') ?? ''

    return [
      doc.file.name,
      extension(doc.file.name),
      doc.file.size,
      new Date(doc.createdAt).toISOString(),
      statusLabel(doc),
      doc.ocr || ex?.ocr ? 'yes' : 'no',
      ex?.ocrConfidence != null ? String(Math.round(ex.ocrConfidence)) : '',
      ex?.mode ?? 'none',
      ex?.warnings.join(' | ') ?? '',
      ex?.summary ?? '',
      invoice ?? '',
      po ?? '',
      total ?? '',
      date ?? '',
      keyValues,
      ex?.people.join(' | ') ?? '',
      ex?.organizations.join(' | ') ?? '',
      ex?.places.join(' | ') ?? '',
      ex?.dates.join(' | ') ?? '',
      ex?.amounts.join(' | ') ?? '',
      ex?.actionItems.join(' | ') ?? '',
      relationships,
      doc.text?.length ?? 0,
    ]
  })

  return '\uFEFF' + [HEADERS, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
}