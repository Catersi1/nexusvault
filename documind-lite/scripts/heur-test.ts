import { readFileSync } from 'node:fs'
import { heuristicExtract } from '../src/lib/heuristics.ts'

const text = readFileSync(process.argv[2] ?? '/tmp/sample.txt', 'utf8')
const result = heuristicExtract('sample.pdf', text)

console.log('KEY VALUES:', result.keyValues)
console.log('RELATIONSHIPS:', result.relationships)
console.log('AMOUNTS:', result.amounts)
