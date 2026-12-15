import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createWorker } from 'tesseract.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const worker = await createWorker('eng', 1, {
  langPath: path.join(root, 'public/tessdata'),
  gzip: false,
})
const { data } = await worker.recognize(path.join(root, 'public/scanned.png'))
console.log('--- OCR TEXT ---')
console.log(data.text.slice(0, 1200))
await worker.terminate()
