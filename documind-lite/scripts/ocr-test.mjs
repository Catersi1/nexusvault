import { createWorker } from 'tesseract.js'

const worker = await createWorker('eng', 1, {
  langPath: '/Users/mizaelcanalespena/Desktop/documind-lite/public/tessdata/',
  gzip: false,
})
const { data } = await worker.recognize('/Users/mizaelcanalespena/Desktop/documind-lite/public/scanned.png')
console.log('--- OCR TEXT ---')
console.log(data.text.slice(0, 1200))
await worker.terminate()
