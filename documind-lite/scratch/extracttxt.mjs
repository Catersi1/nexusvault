import { readFileSync } from 'node:fs'
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
const data = new Uint8Array(readFileSync('public/sample.pdf'))
const doc = await pdfjs.getDocument({ data, useWorkerFetch: false, isEvalSupported: false, useSystemFonts: true }).promise
let out = ''
for (let p = 1; p <= doc.numPages; p++) {
  const page = await doc.getPage(p)
  const tc = await page.getTextContent()
  out += tc.items.map((i) => i.str + (i.hasEOL ? '\n' : '')).join('')
}
console.log(out)
