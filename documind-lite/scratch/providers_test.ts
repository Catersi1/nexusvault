import { readFileSync } from 'node:fs'
import { allFeatures } from '../src/lib/features.ts'
import { hostAddressSpace, lmStudioBaseForPage, localNetworkInit } from '../src/lib/localNetwork.ts'
import {
  AI_PROVIDERS,
  defaultProviderUrl,
  grokReasoningEffort,
  headerStatusLabel,
  modelChoices,
  parserStatusName,
  providerByMode,
  shouldRetryAi,
} from '../src/lib/providers.ts'
import type { ServerMode } from '../src/lib/ollama.ts'

/** Extract and Settings must offer the same providers, or the menu lies about who is answering. */
let failures = 0
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n   expected ${JSON.stringify(expected)}\n   got      ${JSON.stringify(actual)}`}`)
  if (!ok) failures += 1
}
function checkTrue(name: string, value: unknown, detail = '') {
  const ok = Boolean(value)
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? `\n   ${detail}` : ''}`)
  if (!ok) failures += 1
}

const MODES: ServerMode[] = ['ollama', 'openai', 'deepseek', 'grok']

check('every provider mode is listed once', AI_PROVIDERS.map((p) => p.mode), MODES)
checkTrue(
  'labels are unique',
  new Set(AI_PROVIDERS.map((p) => p.label)).size === AI_PROVIDERS.length,
)
check(
  'cloud providers are DeepSeek and Grok',
  AI_PROVIDERS.filter((p) => p.cloud).map((p) => p.mode),
  ['deepseek', 'grok'],
)
check('DeepSeek’s address is fixed', defaultProviderUrl('deepseek'), 'https://api.deepseek.com')
check('Grok’s address is fixed', defaultProviderUrl('grok'), 'https://api.x.ai')
check('Grok parses with the current flagship by default', providerByMode('grok').defaultModel, 'grok-4.7')
check(
  'Grok offers its text models before the server answers',
  providerByMode('grok').knownModels,
  ['grok-4.7', 'grok-4.6', 'grok-4.5', 'grok-4.3'],
)
check('grok-4.3 can skip reasoning', grokReasoningEffort('grok-4.3'), 'none')
check('grok-4.7 is asked for a short reasoning pass', grokReasoningEffort('grok-4.7'), 'low')
check('a grok timeout is not left queued', shouldRetryAi('grok', 'The operation timed out', false), false)
check('a local server that dropped the connection is retried', shouldRetryAi('ollama', 'Failed to fetch', false), true)
check('a document that already has an AI extraction is not requeued', shouldRetryAi('ollama', 'Failed to fetch', true), false)
check('Grok is reached through this app', providerByMode('grok').proxyPath, '/api/grok')
check('Grok keeps its own key', providerByMode('grok').keyField, 'grokKey')
check('DeepSeek keeps its own key', providerByMode('deepseek').keyField, 'apiKey')
check('Ollama stays on this machine', defaultProviderUrl('ollama'), 'http://127.0.0.1:11434')
checkTrue(
  'a cloud provider’s label says so',
  providerByMode('deepseek').label.toLowerCase().includes('cloud'),
)
checkTrue(
  'a local provider is not described as cloud',
  AI_PROVIDERS.filter((p) => !p.cloud).every((p) => !/cloud/i.test(p.label)),
)

// The model menu must be able to show the selected model before the server answers.
const before = modelChoices('deepseek', [], 'deepseek-chat')
check(
  'DeepSeek offers its known models before the server answers',
  before.map((m) => m.name),
  ['deepseek-chat', 'deepseek-reasoner'],
)
const withLive = modelChoices('deepseek', [{ name: 'deepseek-chat', size: 0 }], 'deepseek-reasoner')
check(
  'a selected DeepSeek model stays in the list even if the live list omitted it',
  withLive.map((m) => m.name),
  ['deepseek-chat', 'deepseek-reasoner'],
)
check(
  'Ollama does not invent models',
  modelChoices('ollama', [{ name: 'llama3.2', size: 1 }], ''),
  [{ name: 'llama3.2', size: 1 }],
)
check(
  'the current local model stays visible when the live list has not arrived',
  modelChoices('openai', [], 'local-model'),
  [{ name: 'local-model', size: 0 }],
)
check('an empty selection adds nothing', modelChoices('ollama', [], '   '), [])

// The header has to name the model that is parsing, not a generic "local AI".
check('Grok is named with its model', parserStatusName('grok', 'grok-4.7'), 'Grok · grok-4.7')
check('DeepSeek drops the API suffix', parserStatusName('deepseek', 'deepseek-chat'), 'DeepSeek · deepseek-chat')
check('Ollama is named with its model', parserStatusName('ollama', 'llama3.2'), 'Ollama · llama3.2')
check('LM Studio is named with its model', parserStatusName('openai', 'qwen2.5'), 'LM Studio · qwen2.5')
check('a provider with no model yet is still named', parserStatusName('grok', '  '), 'Grok')
check(
  'a running parse says who is doing it',
  headerStatusLabel({ mode: 'grok', model: 'grok-4.7', useAI: true, activity: 'parsing' }),
  'Parsing with Grok · grok-4.7',
)
check(
  'an idle live server still names the model that will parse',
  headerStatusLabel({ mode: 'ollama', model: 'llama3.2', useAI: true, activity: 'ready' }),
  'Ollama · llama3.2',
)
check(
  'a check in progress names the model being checked',
  headerStatusLabel({ mode: 'deepseek', model: 'deepseek-chat', useAI: true, activity: 'checking' }),
  'Checking DeepSeek · deepseek-chat…',
)
check(
  'a problem keeps the specific reason',
  headerStatusLabel({ mode: 'grok', model: 'grok-4.7', useAI: true, activity: 'problem', problem: 'Grok — no key here' }),
  'Grok — no key here',
)
check(
  'switched-off AI does not claim a model is parsing',
  headerStatusLabel({ mode: 'grok', model: 'grok-4.7', useAI: false, activity: 'parsing' }),
  'AI switched off',
)
check(
  'a leftover reason from another provider is not shown',
  headerStatusLabel({ mode: 'grok', model: 'grok-4.7', useAI: true, activity: 'problem', problem: 'LM Studio not answering' }),
  'Checking Grok · grok-4.7…',
)

// Both screens render the catalog. A hardcoded option is how the two menus drifted apart.
const screens = ['src/App.tsx', 'src/components/SettingsView.tsx']
for (const file of screens) {
  const text = readFileSync(file, 'utf8')
  checkTrue(`${file} renders AI_PROVIDERS`, text.includes('AI_PROVIDERS.map'))
  checkTrue(
    `${file} does not hardcode a provider option`,
    !/<option[^>]*value="(ollama|openai|deepseek|grok)"/.test(text),
    'a hardcoded option can omit a provider the other screen still offers',
  )
}

const feature = allFeatures().find((item) => item.name === 'AI provider')
checkTrue('the inventory describes the shared provider list', Boolean(feature))
checkTrue(
  'the inventory names Grok, DeepSeek and Ollama together',
  Boolean(feature && /Grok/.test(feature.what) && /DeepSeek/.test(feature.what) && /Ollama/.test(feature.what)),
)

const publicPage = { origin: 'https://documind.apps.grok.bot', hostname: 'documind.apps.grok.bot', search: '' }
check(
  'the live site uses the LAN address for LM Studio',
  lmStudioBaseForPage('', publicPage),
  'http://192.168.4.20:1234',
)
check(
  'a saved public-host proxy is put back on the LAN',
  lmStudioBaseForPage('https://documind.apps.grok.bot/api/llm', publicPage),
  'http://192.168.4.20:1234',
)
check(
  'a saved LAN address is kept',
  lmStudioBaseForPage('http://192.168.4.20:1234', publicPage),
  'http://192.168.4.20:1234',
)
check(
  'a proxy query still uses the site proxy',
  lmStudioBaseForPage('http://192.168.4.20:1234', { ...publicPage, search: '?ai=proxy' }),
  'https://documind.apps.grok.bot/api/llm',
)
check('192.168.4.20 is on the local network', hostAddressSpace('192.168.4.20'), 'local')
check(
  'a public https page names the LAN address space',
  localNetworkInit('http://192.168.4.20:1234/v1/models', { protocol: 'https:', hostname: 'documind.apps.grok.bot' }),
  { targetAddressSpace: 'local' },
)
check(
  'a page already on the LAN does not ask for that grant',
  localNetworkInit('http://192.168.4.20:1234/v1/models', { protocol: 'http:', hostname: '127.0.0.1' }),
  {},
)
check(
  'a cloud call is not marked as local network',
  localNetworkInit('https://api.x.ai/v1/models', { protocol: 'https:', hostname: 'documind.apps.grok.bot' }),
  {},
)

console.log(failures === 0 ? '\nPASS: AI providers' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
