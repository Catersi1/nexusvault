import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = 'src'
const files: string[] = []
const walk = (dir: string) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) walk(path)
    else if (/\.(ts|tsx)$/.test(path)) files.push(path)
  }
}
walk(root)

const sources = new Map<string, string>()
for (const file of files) sources.set(file, readFileSync(file, 'utf8'))

// 1. Dead exports: exported symbols no other file mentions.
const dead: string[] = []
const exported = new Map<string, string[]>()
for (const [file, text] of sources) {
  const names: string[] = []
  for (const m of text.matchAll(/export\s+(?:async\s+)?(?:function|const|class|interface|type|enum)\s+([A-Za-z0-9_]+)/g)) names.push(m[1])
  exported.set(file, names)
}
for (const [file, names] of exported) {
  for (const name of names) {
    let used = false
    for (const [other, text] of sources) {
      if (other === file) continue
      if (new RegExp(`\\b${name}\\b`).test(text)) used = true
    }
    if (!used) dead.push(`${file}: ${name}`)
  }
}

// 2. Export surface size, to see which modules are the public API of the app.
const surface = [...exported.entries()].map(([file, names]) => `${file} (${names.length})`).sort()

// 3. Functions longer than 60 lines, by brace depth from the opening line.
const longFns: string[] = []
for (const [file, text] of sources) {
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*(export\s+)?(async\s+)?(function\s+[A-Za-z0-9_]+|const\s+[A-Za-z0-9_]+\s*=\s*(async\s*)?\([^)]*\)\s*=>)/.test(lines[i])) continue
    if (!lines[i].includes('{') && !(lines[i + 1] ?? '').includes('{')) continue
    let depth = 0
    let started = false
    let end = i
    for (let j = i; j < Math.min(lines.length, i + 400); j += 1) {
      for (const ch of lines[j]) {
        if (ch === '{') { depth += 1; started = true }
        if (ch === '}') depth -= 1
      }
      if (started && depth <= 0) { end = j; break }
    }
    const size = end - i + 1
    if (size >= 60) longFns.push(`${file}:${i + 1} ${size} lines — ${lines[i].trim().slice(0, 70)}`)
  }
}

// 4. useEffect without a dependency array (runs on every render).
const effects: string[] = []
for (const [file, text] of sources) {
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!/useEffect\(/.test(lines[i])) continue
    const window = lines.slice(i, i + 14).join(' ')
    if (!/\}\s*,\s*\[/.test(window) && !/useEffect\(\(\)\s*=>\s*\{?\s*\}\s*\)/.test(window)) {
      effects.push(`${file}:${i + 1} — ${lines[i].trim().slice(0, 60)}`)
    }
  }
}

// 5. Duplicate helper names across modules (two implementations of the same idea).
const helperNames = new Map<string, string[]>()
for (const [file, text] of sources) {
  for (const m of text.matchAll(/^(?:export\s+)?(?:const|function)\s+([a-z][A-Za-z0-9_]{3,})\s*[=(]/gm)) {
    const name = m[1]
    if (/^(use|render|handle|on[A-Z])/.test(name)) continue
    helperNames.set(name, [...(helperNames.get(name) ?? []), file])
  }
}
const duplicates = [...helperNames.entries()].filter(([, files]) => files.length > 1).map(([name, files]) => `${name}: ${files.join(', ')}`)

// 6. Risky patterns.
const risky: [string, RegExp][] = [
  ['innerHTML / dangerouslySetInnerHTML', /innerHTML|dangerouslySetInnerHTML/],
  ['any cast', /:\s*any\b|as any\b|<any>/],
  ['ts suppression', /@ts-ignore|@ts-expect-error/],
  ['double cast', /as unknown as/],
  ['eval / Function ctor', /\beval\(|new Function\(/],
  ['console left in', /console\.(log|debug)\(/],
  ['debugger', /\bdebugger\b/],
  ['TODO/FIXME/XXX', /TODO|FIXME|XXX/],
  ['empty catch', /catch\s*(\([^)]*\))?\s*\{\s*\}/],
  ['key={index}', /key=\{(?:i|index|idx)\}/],
]
const riskyHits: string[] = []
for (const [label, re] of risky) {
  for (const [file, text] of sources) {
    const lines = text.split('\n')
    lines.forEach((line, i) => {
      if (re.test(line)) riskyHits.push(`[${label}] ${file}:${i + 1} — ${line.trim().slice(0, 90)}`)
    })
  }
}

// 7. Timers, listeners and object URLs: every listener added should be removed.
const counts = (re: RegExp) => {
  let n = 0
  for (const [, text] of sources) n += (text.match(re) ?? []).length
  return n
}
const lifecycle = {
  addEventListener: counts(/addEventListener\(/g),
  removeEventListener: counts(/removeEventListener\(/g),
  setTimeout: counts(/setTimeout\(/g),
  clearTimeout: counts(/clearTimeout\(/g),
  createObjectURL: counts(/URL\.createObjectURL\(/g),
  revokeObjectURL: counts(/URL\.revokeObjectURL\(/g),
  fetches: counts(/fetch\(/g),
  awaitInsideTryIsh: counts(/try\s*\{/g),
  catches: counts(/catch\s*[({]/g),
}

console.log('## DEAD EXPORTS (' + dead.length + ')')
console.log(dead.join('\n') || '(none)')
console.log('\n## LONG FUNCTIONS >= 60 lines (' + longFns.length + ')')
console.log(longFns.join('\n') || '(none)')
console.log('\n## useEffect LACKING A DEP ARRAY (' + effects.length + ')')
console.log(effects.join('\n') || '(none)')
console.log('\n## DUPLICATE HELPER NAMES (' + duplicates.length + ')')
console.log(duplicates.join('\n') || '(none)')
console.log('\n## LIFECYCLE / ERROR COUNTS')
console.log(JSON.stringify(lifecycle, null, 1))
console.log('\n## RISKY PATTERN HITS (' + riskyHits.length + ')')
console.log(riskyHits.slice(0, 60).join('\n') || '(none)')
console.log('\n## LARGEST EXPORT SURFACES')
console.log(surface.slice(-12).join('\n'))
