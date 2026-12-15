import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The same helper written twice is how two parts of the app start disagreeing: a file size shown two
 * ways, an invoice number derived two ways in the list and the export. Earlier in this project the
 * same pattern produced two different notions of "the same entity". This test fails if a shared
 * helper grows a second definition, pointing at the files instead of leaving it to be noticed.
 */
let failures = 0
function checkTrue(name: string, value: unknown, detail = '') {
  const ok = Boolean(value)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? `\n   ${detail}` : ''}`)
  if (!ok) failures += 1
}

const ROOT = 'src'

const walk = (dir: string): string[] => {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...walk(full))
    else if (/\.(ts|tsx)$/.test(entry) && !entry.endsWith('.d.ts')) out.push(full)
  }
  return out
}

const files = walk(ROOT)

/** Helpers that must exist exactly once, with the file that owns them. */
const SHARED: { name: string; owner: string }[] = [
  { name: 'fmtBytes', owner: 'lib/util.ts' },
  { name: 'dedupe', owner: 'lib/util.ts' },
  { name: 'findKv', owner: 'lib/libraryFields.ts' },
  { name: 'invoiceFromText', owner: 'lib/libraryFields.ts' },
  { name: 'invoiceNumber', owner: 'lib/libraryFields.ts' },
  { name: 'entityKey', owner: 'lib/entityClean.ts' },
  { name: 'downloadJson', owner: 'lib/workspace.ts' },
]

/** Deliberate duplicates, each with the reason it exists. */
const ALLOWED: Record<string, string[]> = {
  // ollama wraps the canonical cleaner to strip a leading "Name\nTitle" line; it delegates to entityClean.
  cleanEntityValue: ['lib/entityClean.ts', 'lib/ollama.ts'],
}

const declarationFiles = (name: string): string[] =>
  files.filter((file) => {
    const source = readFileSync(file, 'utf8')
    const re = new RegExp(`^\\s*(?:export\\s+)?(?:const|function)\\s+${name}\\b`, 'm')
    return re.test(source)
  })

for (const { name, owner } of SHARED) {
  const found = declarationFiles(name).map((file) => file.replace(`${ROOT}/`, ''))
  checkTrue(
    `${name} is defined once (${found.join(', ') || 'nowhere'})`,
    found.length === 1 && found[0] === owner,
    `expected only ${owner}, found: ${found.join(', ') || 'none'}`,
  )
}

for (const [name, allowed] of Object.entries(ALLOWED)) {
  const found = declarationFiles(name).map((file) => file.replace(`${ROOT}/`, ''))
  checkTrue(
    `${name} is only defined in the places it is meant to be (${found.join(', ')})`,
    found.length === allowed.length && found.every((file) => allowed.includes(file)),
    `allowed: ${allowed.join(', ')}; found: ${found.join(', ')}`,
  )
}

// The shared modules must actually be the ones the app imports, not just present on disk.
const importsOwner = (file: string, name: string, owner: string): boolean =>
  readFileSync(file, 'utf8').includes(`${name}`) && readFileSync(file, 'utf8').includes(owner.replace(/^lib\//, '').replace(/\.ts$/, ''))

const ownerBase = (owner: string) => owner.replace(/^lib\//, '').replace(/\.ts$/, '')

for (const { name, owner } of SHARED) {
  const consumers = files.filter((file) => {
    if (file.replace(`${ROOT}/`, '') === owner) return false
    const source = readFileSync(file, 'utf8')
    return new RegExp(`\\b${name}\\b`).test(source) && /import/.test(source)
  })
  checkTrue(
    `every file that uses ${name} imports it from ${owner} (${consumers.length} consumer(s))`,
    consumers.every((file) => importsOwner(file, name, ownerBase(owner))),
    consumers.filter((file) => !importsOwner(file, name, ownerBase(owner))).join(', '),
  )
}

console.log(failures === 0 ? '\nPASS: shared helpers have one definition each' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
