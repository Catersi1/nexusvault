import { readFileSync } from 'node:fs'
import { analyzeWithOllama } from '../src/lib/ollama.ts'

const file = process.argv[2] ?? '/tmp/sample.txt'
const model = process.argv[3] ?? 'llama3.2:latest'
const mode = (process.argv[4] ?? 'ollama') as 'ollama' | 'openai'
const url = mode === 'openai' ? 'http://127.0.0.1:1234' : 'http://127.0.0.1:11434'
const text = readFileSync(file, 'utf8')

const result = await analyzeWithOllama(url, model, 'sample.pdf', text, undefined, mode)

console.log('SUMMARY:', result.summary)
console.log('KEY VALUES:', result.keyValues)
console.log('RELATIONSHIPS:', result.relationships)
console.log('PEOPLE:', result.people)
console.log('ORGANIZATIONS:', result.organizations)
console.log('AMOUNTS:', result.amounts)
