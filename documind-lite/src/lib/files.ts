import * as pdfjs from 'pdfjs-dist/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import * as mammoth from 'mammoth'
import * as Tesseract from 'tesseract.js'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type DocKind = 'pdf' | 'docx' | 'text' | 'image'

export interface ExtractedText {
  text: string
  pages: string[]
  kind: DocKind
  ocr: boolean
  ocrConfidence?: number
}

type OcrWorker = Awaited<ReturnType<typeof Tesseract.createWorker>>

let ocrWorker: OcrWorker | null = null

async function getOcrWorker(): Promise<OcrWorker> {
  if (ocrWorker) return ocrWorker
  ocrWorker = await Tesseract.createWorker('eng', 1, {
    workerPath: '/tesseract/worker.min.js',
    corePath: '/tesseract/',
    langPath: '/tessdata/',
    gzip: false,
  })
  return ocrWorker
}

interface OcrResult {
  text: string
  confidence: number
}

async function ocrImage(image: Parameters<OcrWorker['recognize']>[0]): Promise<OcrResult> {
  const worker = await getOcrWorker()
  const result = await worker.recognize(image)
  return {
    text: result.data.text ?? '',
    confidence: typeof result.data.confidence === 'number' ? result.data.confidence : 0,
  }
}

function weightedConfidence(texts: string[], confidences: number[]): number {
  const weights = texts.map((text) => text.replace(/\s/g, '').length || 1)
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  if (total === 0) return 0
  return confidences.reduce((sum, confidence, index) => sum + confidence * weights[index], 0) / total
}

export function kindOf(file: File): DocKind | null {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf')) return 'pdf'
  if (name.endsWith('.docx')) return 'docx'
  if (/\.(txt|md|csv|tsv|json)$/.test(name)) return 'text'
  if (/\.(png|jpe?g|webp|bmp|tif?g)$/.test(name)) return 'image'
  if (file.type === 'application/pdf') return 'pdf'
  if (file.type.includes('wordprocessingml')) return 'docx'
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('text/') || file.type === 'application/csv') return 'text'
  return null
}

async function pdfPages(data: Uint8Array): Promise<string[]> {
  const doc = await pdfjs.getDocument({ data }).promise
  const pages: string[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      const parts: string[] = []
      let lastY: number | null = null
      for (const raw of content.items) {
        if (!('str' in raw)) continue
        const item = raw as { str: string; transform?: number[] }
        if (!item.str) continue
        const y = item.transform?.[5] ?? 0
        if (lastY !== null && Math.abs(y - lastY) > 2) parts.push('\n')
        parts.push(item.str)
        lastY = y
      }
      pages.push(parts.join(''))
    }
  } finally {
    await doc.destroy()
  }
  return pages
}

async function ocrPdfPages(data: Uint8Array): Promise<{ pages: string[]; confidence: number }> {
  const doc = await pdfjs.getDocument({ data }).promise
  const pages: string[] = []
  const confidences: number[] = []
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const base = page.getViewport({ scale: 1 })
      const scale = Math.min(3, 2400 / Math.max(base.width, base.height))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Could not render page for OCR')
      await page.render({ canvasContext: ctx, viewport }).promise
      const result = await ocrImage(canvas)
      pages.push(result.text)
      confidences.push(result.confidence)
    }
  } finally {
    await doc.destroy()
  }
  return { pages, confidence: weightedConfidence(pages, confidences) }
}

export async function extractFileText(file: File): Promise<ExtractedText> {
  const kind = kindOf(file)
  if (!kind) throw new Error('Unsupported file type')

  if (kind === 'pdf') {
    const data = new Uint8Array(await file.arrayBuffer())
    const pages = await pdfPages(data.slice())
    const text = pages.join('\n')
    if (text.trim().length >= 80) return { text, pages, kind, ocr: false }
    const ocrPages = await ocrPdfPages(data.slice())
    return {
      text: ocrPages.pages.join('\n'),
      pages: ocrPages.pages,
      kind,
      ocr: true,
      ocrConfidence: ocrPages.confidence,
    }
  }

  if (kind === 'image') {
    const result = await ocrImage(file)
    return { text: result.text, pages: [result.text], kind, ocr: true, ocrConfidence: result.confidence }
  }

  if (kind === 'docx') {
    const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
    const doc = new DOMParser().parseFromString(result.value, 'text/html')
    const text = doc.body.textContent ?? ''
    return { text, pages: [text], kind, ocr: false }
  }

  const text = await file.text()
  return { text, pages: [text], kind, ocr: false }
}
