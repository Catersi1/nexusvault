import type { ServerMode } from './ollama'

/**
 * The AI providers the app can talk to. Extract and Settings both render this list, so a provider
 * cannot appear in one place and vanish in the other — that is how DeepSeek was selected in
 * Settings while the Extract dropdown still showed Ollama.
 */
/** Which saved field holds a cloud provider's key. Each provider has its own, so they never share one. */
export type CloudKeyField = 'apiKey' | 'grokKey'

export interface AiProvider {
  mode: ServerMode
  /** Short name used in status lines and error banners. */
  name: string
  /** The dropdown label, identical everywhere a provider is chosen. */
  label: string
  /**
   * Default endpoint. Ollama is local. Cloud providers are fixed. The OpenAI-compatible default is
   * the LAN address; the app still swaps in the same-origin proxy when the page itself is not on a LAN.
   */
  defaultUrl: string
  /** True when text sent for AI enrichment leaves this machine. */
  cloud: boolean
  /**
   * Models the app can offer before the server has answered, so the menu is never empty and never
   * shows another provider's model while a key is typed.
   */
  knownModels: string[]
  /** Model selected when the user switches to this provider. */
  defaultModel?: string
  /** This app's own server path. The browser never calls the cloud host directly. */
  proxyPath?: string
  /** Settings field for this provider's key. */
  keyField?: CloudKeyField
  /** Label on the key box. */
  keyLabel?: string
}

export const AI_PROVIDERS: AiProvider[] = [
  {
    mode: 'ollama',
    name: 'Ollama',
    label: 'Ollama (this machine)',
    defaultUrl: 'http://127.0.0.1:11434',
    cloud: false,
    knownModels: [],
  },
  {
    mode: 'openai',
    name: 'LM Studio',
    label: 'OpenAI-compatible (LM Studio)',
    defaultUrl: 'http://192.168.4.20:1234',
    cloud: false,
    knownModels: [],
  },
  {
    mode: 'deepseek',
    name: 'DeepSeek API',
    label: 'DeepSeek API (cloud)',
    defaultUrl: 'https://api.deepseek.com',
    cloud: true,
    knownModels: ['deepseek-chat', 'deepseek-reasoner'],
    defaultModel: 'deepseek-chat',
    proxyPath: '/api/deepseek',
    keyField: 'apiKey',
    keyLabel: 'DeepSeek API key',
  },
  {
    mode: 'grok',
    name: 'Grok',
    label: 'Grok (xAI, cloud)',
    defaultUrl: 'https://api.x.ai',
    cloud: true,
    // Current text models as of December 2026. The live list replaces these once the key is accepted.
    // grok-4.7 is the default because it is the flagship that still answers chat completions.
    // grok-4.3 can turn reasoning off, so a document parse returns JSON instead of thinking until the connection stalls.
    // grok-4.7 stays the default; its request is asked for low effort so it still finishes.
    knownModels: ['grok-4.7', 'grok-4.6', 'grok-4.5', 'grok-4.3'],
    defaultModel: 'grok-4.7',
    proxyPath: '/api/grok',
    keyField: 'grokKey',
    keyLabel: 'Grok API key',
  },
]

export function providerByMode(mode: ServerMode): AiProvider {
  const found = AI_PROVIDERS.find((provider) => provider.mode === mode)
  if (!found) throw new Error(`Unknown AI provider: ${mode}`)
  return found
}

export function defaultProviderUrl(mode: ServerMode): string {
  return providerByMode(mode).defaultUrl
}

export interface KeyedSettings {
  apiKey?: string
  grokKey?: string
}

/** The key for this provider, or an empty string. A DeepSeek key is never sent to Grok, or the reverse. */
export function cloudKey(settings: KeyedSettings, mode: ServerMode): string {
  const field = providerByMode(mode).keyField
  if (!field) return ''
  return (settings[field] ?? '').trim()
}

/** "Use DeepSeek" / "Use Grok" / "Use local AI". */
export function useProviderLabel(mode: ServerMode): string {
  const provider = providerByMode(mode)
  if (!provider.cloud) return 'Use local AI'
  return `Use ${provider.name.replace(/ API$/, '')}`
}

/**
 * How hard Grok should think before answering a document parse.
 * grok-4.3 accepts "none", which returns the JSON without a reasoning pass.
 * grok-4.5 and later cannot turn reasoning off; "low" is the fastest effort they accept.
 * Their default is "high", and a high pass on a document can hold the request open until it looks stuck.
 */
export function grokReasoningEffort(model: string): 'none' | 'low' {
  return /grok-4\.3(?:[^0-9]|$)/.test(model) ? 'none' : 'low'
}

/**
 * A failed local server is worth retrying when it comes back. A cloud failure is not: leaving it
 * queued keeps the header on "Parsing with Grok" after the call has already ended.
 */
export function shouldRetryAi(mode: ServerMode, reason: string, hadAi: boolean): boolean {
  if (hadAi || providerByMode(mode).cloud) return false
  return /failed to fetch|networkerror|network error|load failed|timeout|timed out|econnrefused|proxy|aborted/i.test(
    reason,
  )
}

/** "Grok · grok-4.7" — the model the status line names, so it cannot say "local AI" while Grok is selected. */
export function parserStatusName(mode: ServerMode, model: string): string {
  const who = providerByMode(mode).name.replace(/ API$/, '')
  const chosen = model.trim()
  return chosen ? `${who} · ${chosen}` : who
}

export type HeaderActivity = 'parsing' | 'checking' | 'ready' | 'off' | 'problem'

/**
 * The badge at the top of the page. While a document is being parsed it says who is doing it
 * ("Parsing with Grok · grok-4.7"). Otherwise it names the model that will be used.
 */
export function headerStatusLabel(input: {
  mode: ServerMode
  model: string
  useAI: boolean
  activity: HeaderActivity
  problem?: string
}): string {
  if (!input.useAI || input.activity === 'off') return 'AI switched off'
  const who = parserStatusName(input.mode, input.model)
  if (input.activity === 'parsing') return `Parsing with ${who}`
  if (input.activity === 'checking') return `Checking ${who}…`
  if (input.activity === 'problem') {
    const reason = input.problem?.trim() || ''
    const short = providerByMode(input.mode).name.replace(/ API$/, '')
    // A reason left over from the previous provider must not stay on screen after the choice changes.
    if (reason && (reason.includes(short) || reason.includes(providerByMode(input.mode).name))) return reason
    return reason ? `Checking ${who}…` : `${who} not answering`
  }
  return who
}

export interface ListedModel {
  name: string
  size: number
}

/**
 * Models for the dropdown. The live list wins, then the provider's known models, then whatever is
 * already selected — so the control can display the current choice instead of falling back to the
 * first option of a different provider.
 */
export function modelChoices(mode: ServerMode, live: ListedModel[], current: string): ListedModel[] {
  const out: ListedModel[] = []
  const add = (name: string, size = 0) => {
    const clean = name.trim()
    if (!clean || out.some((item) => item.name === clean)) return
    out.push({ name: clean, size })
  }
  for (const model of live) add(model.name, model.size ?? 0)
  for (const name of providerByMode(mode).knownModels) add(name)
  add(current)
  return out
}
