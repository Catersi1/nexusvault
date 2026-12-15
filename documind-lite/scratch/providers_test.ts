import { readFileSync } from 'node:fs'
import { allFeatures } from '../src/lib/features.ts'
import {
  AI_PROVIDERS,
  defaultProviderUrl,
  modelChoices,
  providerByMode,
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
  ['grok-4.7', 'grok-4.6', 'grok-4.5'],
)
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

console.log(failures === 0 ? '\nPASS: AI providers' : `\n${failures} FAILURES`)
process.exit(failures === 0 ? 0 : 1)
