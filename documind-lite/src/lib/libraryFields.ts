import type { Extraction } from '../types'

/**
 * The fields the Library list, the document card and the CSV export all show. They live here, once,
 * because an export that derives the invoice number differently from the screen is a contradiction
 * the user cannot see — and the CSV is the artefact they keep.
 */
export interface FieldDoc {
  text?: string
  extraction?: Extraction
}

/** The first key-value whose key matches, trimmed. */
export const findKv = (ex: Extraction | undefined, pattern: RegExp): string | undefined =>
  ex?.keyValues.find((kv) => pattern.test(kv.key.trim()))?.value

/** The key-value pattern that means "invoice number", shared by the card and the export. */
export const INVOICE_KV_RE = /^invoice(?:\s*(?:number|no\.?|#|id))?$/i

/**
 * The invoice number as written in the text. Exported because the heuristic extractor looks for it
 * too, on the header line where a labelled pair never appears — one pattern, so the number the
 * extractor stores is the number the Library shows.
 */
export const INVOICE_TEXT_RE = /\binvoice\s*(?:number|no\.?|#)?\s*:?\s*([A-Z0-9][A-Z0-9_-]*\d[A-Z0-9_-]*)/i

/** The invoice number as written in the text when no key-value was extracted, else undefined. */
export const invoiceFromText = (doc: FieldDoc): string | undefined => {
  const text = `${doc.text ?? ''}\n${doc.extraction?.summary ?? ''}`.slice(0, 20000)
  return INVOICE_TEXT_RE.exec(text)?.[1]
}

/** The invoice number for a document: the extracted key-value first, then the text. */
export const invoiceNumber = (doc: FieldDoc): string | undefined =>
  findKv(doc.extraction, INVOICE_KV_RE)?.trim() || invoiceFromText(doc)
