/**
 * Guards against a whole-app blank screen: React error #310 ("rendered fewer hooks than expected")
 * happens when a component returns early and a hook sits below that return. The first render (no
 * documents) returns early; the next render (documents restored) runs more hooks, React throws, and
 * the page goes blank even though the vault holds the data.
 *
 * Only the component itself is checked: module-level helpers above it also contain `return` lines.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const COMPONENT_DIRS = ['src', 'src/components']
const HOOK_RE = /\buse(State|Effect|Ref|Memo|Callback|Reducer|LayoutEffect|Context|Id)\s*\(/
const COMPONENT_RE = /^(export (default )?)?function [A-Z]\w*\s*[<(]/

function tsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) out.push(...tsxFiles(path))
    else if (entry.endsWith('.tsx')) out.push(path)
  }
  return out
}

/** The component declared for this file, matched by its file name so helpers are not mistaken for it. */
function componentStart(lines: string[], baseName: string): number {
  const named = new RegExp(`^\\s*(export (default )?)?function ${baseName}\\s*[<(]`)
  const byName = lines.findIndex((line) => named.test(line))
  if (byName >= 0) return byName
  return lines.findIndex((line) => COMPONENT_RE.test(line))
}

let failures = 0
const files = COMPONENT_DIRS.flatMap((dir) => {
  try {
    return tsxFiles(dir)
  } catch {
    return []
  }
})

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n')
  const name = file.split('/').pop() ?? ''
  const start = componentStart(lines, name.replace(/\.tsx$/, ''))
  if (start < 0) {
    console.log(`SKIP  ${name}: no component found`)
    continue
  }
  // The component's own top-level return — the early return that skips the hooks below it.
  const earlyReturn = lines.findIndex((line, index) => index > start && /^ {2}return\b/.test(line))
  if (earlyReturn < 0) {
    console.log(`PASS  ${name}: component has no top-level return`)
    continue
  }
  const laterHook = lines
    .map((line, index) => ({ line, index }))
    .slice(earlyReturn + 1)
    .find((item) => HOOK_RE.test(item.line) && !item.line.trim().startsWith('//'))
  if (laterHook) {
    console.log(`FAIL  ${name}:${laterHook.index + 1} hook below the component's return at line ${earlyReturn + 1} — ${laterHook.line.trim()}`)
    failures += 1
  } else {
    console.log(`PASS  ${name}: no hook below a top-level return`)
  }
}

console.log(failures === 0 ? '\nPASS: hook order (no hooks after early returns)' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
