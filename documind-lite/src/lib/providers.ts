import type { ServerMode } from './ollama'

/**
 * The AI providers the app can talk to. Extract and Settings both render this list, so a provider
 * cannot appear in one place and vanish in the other — that is how DeepSeek was selected in
 * Settings while the Extract dropdown still showed Ollama.
 */
export interface AiProvider {
  mode: ServerMode
  /** Short name used in status lines and error banners. */
  name: string
  /** The dropdown label, identical everywhere a provider is chosen. */
  label: string
  /**
   * Default endpoint. Ollama and DeepSeek are fixed. The OpenAI-compatible default is the LAN
   * address; the app still swaps in the same-origin proxy when the page itself is not on a LAN.
   */
  defaultUrl: string
  /** True when text sent for AI enrichment leaves this machine. */
  cloud: boolean
  /**
   * Models the app can offer before the server has answered. DeepSeek's names are fixed, so the
   * model menu is never empty (and never shows another provider's model) while a key is typed.
   */
  knownModels: string[]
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
