import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

async function walk(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) {
      files.push(...await walk(path.join(dir, entry.name), relative))
    } else {
      files.push(relative)
    }
  }
  return files
}

const distAssets = await walk('dist/assets')
const tesseractAssets = await walk('public/tesseract')
const tessdataAssets = await walk('public/tessdata')
const shell = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
]

const files = [
  ...new Set([
    ...shell,
    ...distAssets.map((file) => `./assets/${file}`),
    ...tesseractAssets.map((file) => `./tesseract/${file}`),
    ...tessdataAssets.map((file) => `./tessdata/${file}`),
  ]),
].sort()

const swSource = await readFile('public/sw.js', 'utf8')
const hash = createHash('sha256')
  .update(files.join('\n'))
  .update(swSource)
  .digest('hex')
  .slice(0, 8)
const cacheName = `documind-lite-${hash}`

const generated = swSource
  .replace(/const CACHE = '[^']*'/, `const CACHE = '${cacheName}'`)
  .replace(
    /const APP_SHELL = \[[\s\S]*?\n\]/,
    `const APP_SHELL = ${JSON.stringify(files, null, 2)}`,
  )

await writeFile('dist/sw.js', generated)
console.log(`sw.js: ${files.length} precached files, cache ${cacheName}`)