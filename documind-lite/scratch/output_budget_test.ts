import http from 'node:http'
import { currentOutputBudget, ollamaChat, setOutputBudget } from '../src/lib/ollama.ts'

let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}

/** Stands in for LM Studio / Ollama and records exactly what the app sends. */
const seen: { path: string; body: any }[] = []
const server = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (chunk) => (raw += chunk))
  req.on('end', () => {
    let body: any = {}
    try {
      body = JSON.parse(raw)
    } catch {
      body = raw
    }
    seen.push({ path: req.url ?? '', body })
    res.writeHead(200, { 'Content-Type': 'application/json' })
    if ((req.url ?? '').includes('/v1/chat/completions')) {
      res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }))
    } else {
      res.end(JSON.stringify({ message: { content: 'ok' } }))
    }
  })
})

await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = (server.address() as { port: number }).port
const base = `http://127.0.0.1:${port}`

// 1. The default budget reaches an OpenAI-compatible call.
setOutputBudget(undefined)
check('default budget is 10k', currentOutputBudget(), 10000)
await ollamaChat(base, 'm', 'sys', 'user', { mode: 'openai' })
check('openai call sends the default max_tokens', seen.at(-1)?.body.max_tokens, 10000)
check('openai call disables thinking', seen.at(-1)?.body.chat_template_kwargs, { enable_thinking: false })

// 2. A raised budget is what the user asked for: more tokens.
setOutputBudget(12000)
check('budget can be raised', currentOutputBudget(), 12000)
await ollamaChat(base, 'm', 'sys', 'user', { mode: 'openai' })
check('openai call sends the raised max_tokens', seen.at(-1)?.body.max_tokens, 12000)

// 3. Ollama mode carries the same budget, and scales the context window with it.
await ollamaChat(base, 'm', 'sys', 'user', { mode: 'ollama' })
check('ollama call sends the raised num_predict', seen.at(-1)?.body.options?.num_predict, 12000)
check('ollama context grows past the old 8192', seen.at(-1)?.body.options?.num_ctx > 8192, true)
setOutputBudget(6000)
await ollamaChat(base, 'm', 'sys', 'user', { mode: 'ollama' })
check('ollama context stays at 8192 for a 6k budget', seen.at(-1)?.body.options?.num_ctx, 8192)

// 4. A per-call override still wins (the parse pipeline can ask for its own number).
await ollamaChat(base, 'm', 'sys', 'user', { mode: 'openai', maxTokens: 3000 })
check('per-call maxTokens overrides the global budget', seen.at(-1)?.body.max_tokens, 3000)

// 5. Silly values are clamped rather than passed through.
setOutputBudget(999999)
check('absurd values clamp to the ceiling', currentOutputBudget(), 32000)
setOutputBudget(4)
check('tiny values clamp to the floor', currentOutputBudget(), 256)
setOutputBudget(Number.NaN)
check('garbage falls back to the default', currentOutputBudget(), 10000)

server.close()
console.log(failures === 0 ? '\nPASS: AI output budget reaches the request' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
