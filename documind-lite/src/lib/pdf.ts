/**
 * A very small PDF writer. It exists because the app is offline-first: pulling in a PDF library would
 * add a large dependency for one button, and the document only needs headings and text. Everything is
 * built as plain ASCII so one character is one byte, which is what makes the cross-reference offsets
 * exact — the part of a hand-made PDF that usually breaks.
 */

export interface PdfTextLine {
  text: string
  size: number
  bold: boolean
  /** Blank space before the line, in points. */
  spaceBefore?: number
  indent?: number
}

export interface PdfSection {
  heading: string
  lines: string[]
}

const PAGE_WIDTH = 595.28 // A4
const PAGE_HEIGHT = 841.89
const MARGIN = 46
const BODY_SIZE = 10.5
const HEADING_SIZE = 13

/** The handful of non-ASCII characters this app's own text uses, mapped to readable ASCII. */
const ASCII: Record<string, string> = {
  '·': '-',
  '—': '-',
  '–': '-',
  '’': "'",
  '‘': "'",
  '“': '"',
  '”': '"',
  '…': '...',
  '•': '-',
  '→': '->',
  '≥': '>=',
  '≤': '<=',
  '×': 'x',
}

/** One byte per character, so offsets and lengths line up exactly. */
export const toAscii = (value: string): string =>
  value
    .replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/[^\x20-\x7E\n]/g, (char) => ASCII[char] ?? '?')

/** Words wrapped to a character budget, with long words broken rather than overflowing. */
export function wrapText(text: string, maxChars: number): string[] {
  const out: string[] = []
  for (const paragraph of toAscii(text).split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      out.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      let piece = word
      while (piece.length > maxChars) {
        if (line) {
          out.push(line)
          line = ''
        }
        out.push(piece.slice(0, maxChars))
        piece = piece.slice(maxChars)
      }
      if (!line) line = piece
      else if ((line + ' ' + piece).length <= maxChars) line += ' ' + piece
      else {
        out.push(line)
        line = piece
      }
    }
    if (line) out.push(line)
  }
  return out
}

/** How many characters fit across the text column at a given size, in Helvetica. */
const charsForWidth = (width: number, size: number): number => Math.floor(width / (size * 0.5))

export interface PdfDocument {
  title: string
  subtitle: string
  footer: string
  sections: PdfSection[]
}

/** Lay the document out into pages of positioned lines. Pure, so a test can assert the pagination. */
export function layoutDocument(doc: PdfDocument): PdfTextLine[][] {
  const contentWidth = PAGE_WIDTH - MARGIN * 2
  const bottom = MARGIN + 18
  const pages: PdfTextLine[][] = []
  let page: PdfTextLine[] = []
  let y = PAGE_HEIGHT - MARGIN

  const push = (line: PdfTextLine, height: number) => {
    const needed = (line.spaceBefore ?? 0) + height
    if (y - needed < bottom) {
      pages.push(page)
      page = []
      y = PAGE_HEIGHT - MARGIN
    }
    y -= needed
    page.push(line)
  }

  for (const line of wrapText(doc.title, charsForWidth(contentWidth, 20))) {
    push({ text: line, size: 20, bold: true }, 26)
  }
  for (const line of wrapText(doc.subtitle, charsForWidth(contentWidth, 11))) {
    push({ text: line, size: 11, bold: false, spaceBefore: 2 }, 15)
  }
  push({ text: '', size: 6, bold: false, spaceBefore: 8 }, 6)

  for (const section of doc.sections) {
    push({ text: section.heading.toUpperCase(), size: HEADING_SIZE, bold: true, spaceBefore: 14 }, 20)
    for (const raw of section.lines) {
      const bullet = raw.startsWith('- ')
      const body = bullet ? raw.slice(2) : raw
      const indent = bullet ? 12 : 0
      const width = contentWidth - indent
      const wrapped = wrapText(body, charsForWidth(width, BODY_SIZE))
      wrapped.forEach((text, index) => {
        push(
          {
            text: bullet && index === 0 ? '- ' + text : text,
            size: BODY_SIZE,
            bold: false,
            indent: bullet && index > 0 ? indent : 0,
            spaceBefore: index === 0 ? 3 : 0,
          },
          14,
        )
      })
    }
  }
  pages.push(page)
  return pages
}

const escapePdf = (text: string): string => text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

/** One page's content stream: absolute text placement, one operator group, no font state to carry. */
export function pageContent(lines: PdfTextLine[]): string {
  let y = PAGE_HEIGHT - MARGIN
  const parts: string[] = []
  for (const line of lines) {
    y -= (line.spaceBefore ?? 0) + (line.size >= 20 ? 26 : line.size >= HEADING_SIZE ? 20 : 14)
    const x = MARGIN + (line.indent ?? 0)
    const font = line.bold ? '/F2' : '/F1'
    if (line.text) {
      parts.push(`BT ${font} ${line.size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdf(line.text)}) Tj ET`)
    }
  }
  return parts.join('\n')
}

/**
 * Assemble the file. Objects are numbered in the order they are written, and every offset in the
 * cross-reference table is taken from the finished byte string, so the table is right by construction.
 */
export function buildPdf(doc: PdfDocument): Uint8Array {
  const pages = layoutDocument(doc)
  const objects: string[] = []

  const pageIds = pages.map((_, index) => 5 + index * 2)
  const fontId = 3
  const boldFontId = 4

  // 1: catalog, 2: page tree, 3 and 4: fonts, then a page and its contents for each page.
  objects.push(`<< /Type /Catalog /Pages 2 0 R >>`)
  objects.push(`<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`)
  objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`)
  objects.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>`)
  pages.forEach((lines, index) => {
    const contentId = pageIds[index] + 1
    const stream = pageContent(lines)
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${fontId} 0 R /F2 ${boldFontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    )
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
  })

  let file = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((body, index) => {
    offsets.push(file.length)
    file += `${index + 1} 0 obj\n${body}\nendobj\n`
  })

  const xrefStart = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) file += `${String(offset).padStart(10, '0')} 00000 n \n`
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info << /Title (${escapePdf(toAscii(doc.title))}) /Producer (DocuMind Lite) >> >>\n`
  file += `startxref\n${xrefStart}\n%%EOF\n`

  const bytes = new Uint8Array(file.length)
  for (let i = 0; i < file.length; i += 1) bytes[i] = file.charCodeAt(i) & 0xff
  return bytes
}

/** Hand the finished file to the browser as a download. */
export function downloadPdf(filename: string, bytes: Uint8Array): void {
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
