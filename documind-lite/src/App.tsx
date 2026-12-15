import { useEffect, useMemo, useRef, useState } from 'react'
import { extractFileText } from './lib/files'
import { heuristicExtract } from './lib/heuristics'
import { aiFailureLine, describeAiFailure } from './lib/aiFailure'
import { canStartRun, claimRun, isStale } from './lib/analysisRun'
import { analyzeWithOllama, listModels, mergeExtract, serverLabel, setDeepseekKey, setGrokKey, setOutputBudget, type ServerMode } from './lib/ollama'
import { downloadChangeGuide } from './lib/guide'
import { lmStudioBaseForPage, localNetworkInit } from './lib/localNetwork'
import { AI_PROVIDERS, cloudKey, defaultProviderUrl, headerStatusLabel, modelChoices, parserStatusName, providerByMode, shouldRetryAi, useProviderLabel } from './lib/providers'
import { looksTagalog, translateText } from './lib/translate'
import type {
  DocTimelineEvent,
  Extraction,
  InformationBit,
  InvestigationPriority,
  LocationPoint,
  ManualSignal,
  PoliticalLean,
  VerdictSlant,
} from './types'
import { topWords } from './lib/textStats'
import { buildTimeline, TimelineView } from './components/TimelineView'
import { AnalysisView, type AnalysisDoc } from './components/AnalyticsView'
import { ReaderView } from './components/ReaderView'
import { WikiView } from './components/WikiView'
import { CanvasView } from './components/CanvasView'
import { CaseLogicView } from './components/CaseLogicView'
import { ConnectionsView } from './components/ConnectionsView'
import { ResearchView } from './components/ResearchView'
import { InterrogateView } from './components/InterrogateView'
import { LocationsView } from './components/LocationsView'
import { MarketplaceView } from './components/MarketplaceView'
import { SettingsView } from './components/SettingsView'
import { LibraryView } from './components/LibraryView'
import {
  clearProject,
  clearStoredDocs,
  deleteStoredDoc,
  docFromFile,
  getStoredDoc,
  loadProject,
  loadStoredDocs,
  parseVaultExport,
  saveProject,
  saveStoredDoc,
  storedFromDoc,
  toVaultDoc,
  vaultDocToStored,
  type VaultExport,
} from './lib/vault'
import { emptyProject, type ProjectState } from './types'
import { downloadJson, normalizeProject } from './lib/workspace'
import { buildLiveWikiUrl, copyText } from './lib/share'
import { researchDocumentText, researchFileName, type ResearchItem } from './lib/researchImport'
import { orderByText, orderForParsing, orderNote } from './lib/parseOrder'
import { docStatusLabel } from './lib/docStatus'
import { tagPerson } from './lib/people'
import { docsAwaitingAi, pickDefaultModel } from './lib/models'
import { fmtBytes } from './lib/util'

type Status = 'reading' | 'analyzing' | 'done' | 'error'
type Tab =
  | 'extract'
  | 'library'
  | 'timeline'
  | 'analytics'
  | 'wiki'
  | 'canvas'
  | 'case'
  | 'connections'
  | 'research'
  | 'interrogate'
  | 'locations'
  | 'marketplace'
  | 'settings'

const TAB_DEFS: { id: Tab; label: string; icon: string }[] = [
  { id: 'extract', label: 'Extract', icon: 'extract' },
  { id: 'library', label: 'Library', icon: 'library' },
  { id: 'timeline', label: 'Timeline', icon: 'timeline' },
  { id: 'analytics', label: 'Analytics', icon: 'analytics' },
  { id: 'wiki', label: 'Wiki', icon: 'wiki' },
  { id: 'canvas', label: 'Canvas', icon: 'canvas' },
  { id: 'case', label: 'Case Logic', icon: 'case' },
  { id: 'connections', label: 'Connections', icon: 'connections' },
  { id: 'research', label: 'Research', icon: 'research' },
  { id: 'interrogate', label: 'Interrogate', icon: 'interrogate' },
  { id: 'locations', label: 'Locations', icon: 'locations' },
  { id: 'marketplace', label: 'Marketplace', icon: 'marketplace' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
]

const MAIN_TABS: Tab[] = ['extract', 'library', 'timeline', 'analytics']
const MORE_TABS = TAB_DEFS.filter((def) => !MAIN_TABS.includes(def.id))

const isTabId = (value: string | null): value is Tab =>
  Boolean(value) && TAB_DEFS.some((def) => def.id === value)

function TabIcon({ name }: { name: string }) {
  const svg = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  switch (name) {
    case 'extract':
      return (
        <svg {...svg}>
          <path d="M6 3h8l4 4v14H6z" />
          <path d="M14 3v4h4" />
          <path d="M9 13h6M9 17h4" />
        </svg>
      )
    case 'library':
      return (
        <svg {...svg}>
          <path d="M4 5h7l2 2 7-2v13l-7 2-2-2H4z" />
          <path d="M11 9v11M4 5v13M15 9v11" />
        </svg>
      )
    case 'timeline':
      return (
        <svg {...svg}>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l3 2" />
        </svg>
      )
    case 'analytics':
      return (
        <svg {...svg}>
          <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
        </svg>
      )
    case 'connections':
      // A pyramid over a grid: the shape of this view.
      return (
        <svg {...svg}>
          <path d="M12 3 3 20h18z" />
          <path d="M8 12h8M6 16h12" />
        </svg>
      )
    case 'wiki':
      return (
        <svg {...svg}>
          <path d="M4 5h6a3 3 0 013 3v13a3 3 0 00-3-3H4zM20 5h-6a3 3 0 00-3 3v13a3 3 0 013-3h6z" />
        </svg>
      )
    case 'canvas':
      return (
        <svg {...svg}>
          <circle cx="12" cy="5" r="2" />
          <circle cx="5" cy="19" r="2" />
          <circle cx="19" cy="19" r="2" />
          <path d="M12 7v4M7 17l2-6M17 17l-2-6" />
        </svg>
      )
    case 'case':
      return (
        <svg {...svg}>
          <path d="M12 3v18M5 8h14M7 8l-3 7h6zM17 8l-3 7h6zM8 21h8" />
        </svg>
      )
    case 'research':
      return (
        <svg {...svg}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </svg>
      )
    case 'interrogate':
      return (
        <svg {...svg}>
          <path d="M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4v8z" />
        </svg>
      )
    case 'locations':
      return (
        <svg {...svg}>
          <path d="M12 21s7-5.5 7-11a7 7 0 10-14 0c0 5.5 7 11 7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      )
    case 'marketplace':
      return (
        <svg {...svg}>
          <path d="M3 9l1.5-5h15L21 9M5 9v11h14V9M3 9h18M9 20v-6h6v6" />
        </svg>
      )
    case 'settings':
      return (
        <svg {...svg}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" />
        </svg>
      )
    case 'more':
      return (
        <svg {...svg}>
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
      )
    default:
      return null
  }
}

interface DocItem {
  id: string
  file: File
  createdAt: number
  text?: string
  ocr?: boolean
  status: Status
  error?: string
  extraction?: Extraction
  notes?: string[]
  pages?: string[]
  signals?: ManualSignal[]
  infoBits?: InformationBit[]
  facts?: string[]
  locations?: LocationPoint[]
  priority?: InvestigationPriority
  verdict?: VerdictSlant
  bias?: PoliticalLean
  significance?: string
  hotWords?: { word: string; count: number }[]
  timeline?: DocTimelineEvent[]
  translatedText?: string
  translatedAt?: string
  translationError?: string
  /** Auto-AI was requested for this document but has not finished yet (survives a reload). */
  pendingAi?: boolean
  /** Live 0–100 progress while local AI is running on this document. */
  aiProgress?: number
  /** Why the last AI run did not finish. Kept so a failed re-run is visible, not silent. */
  aiError?: string
  /** Set when the text came from the Research tab rather than an upload. */
  researchSource?: { url: string; label: string; fetchedAt: string }
}

type ThemeName = 'paper' | 'ink'

interface Settings {
  mode: ServerMode
  baseUrl: string
  model: string
  useAI: boolean
  /** DeepSeek key, kept in this browser only and never written to a file by the app. */
  apiKey?: string
  /** Grok key, kept separately from the DeepSeek key and never written to a file by the app. */
  grokKey?: string
  autoTranslateTagalog?: boolean
  autoAnalyze?: boolean
  /** Output budget per model call. Higher gives longer, fuller answers. */
  outputTokens?: number
  /** Bumped when a stored default should be replaced by a new one. */
  settingsVersion?: number
  theme?: ThemeName
}

interface RelatedItem {
  entity: string
  files: string[]
}

const uid = () => Math.random().toString(36).slice(2, 10)

const serverName = (mode: ServerMode) => providerByMode(mode).name

const defaultUrl = (mode: ServerMode) => defaultProviderUrl(mode)

const pageLocation = () => ({
  origin: window.location.origin,
  hostname: window.location.hostname,
  protocol: window.location.protocol,
  search: window.location.search,
})

const resolveDefaultBaseUrl = (): string => {
  if (typeof window === 'undefined') return defaultUrl('openai')
  return lmStudioBaseForPage('', pageLocation())
}

/** True when this public page must ask the browser before it can open a LAN model server. */
const reachesLanFromPublic = (baseUrl: string): boolean => {
  if (typeof window === 'undefined') return false
  return Boolean(localNetworkInit(baseUrl, pageLocation()).targetAddressSpace)
}

const defaultSettings: Settings = {
  mode: 'openai',
  baseUrl: resolveDefaultBaseUrl(),
  model: '',
  useAI: true,
  autoTranslateTagalog: false,
  autoAnalyze: true,
  outputTokens: 10000,
  settingsVersion: 3,
  theme: 'paper',
}

const pickFallbackModel = (
  models: { name: string; size: number }[],
  selected: string,
): string => {
  const others = models.filter(
    (m) => m.name && m.name !== selected && !/embedding|embed|image|vision|clip|whisper|tts/i.test(m.name),
  )
  const small = others.find((m) => /(^|[^0-9])(9b|8b|7b|4b|3b)([^0-9]|$)/i.test(m.name))
  if (small) return small.name
  const sized = others.filter((m) => m.size > 0).sort((a, b) => a.size - b.size)
  return (sized[0] ?? others[0])?.name ?? ''
}

const isModelLoadFailure = (reason: string): boolean =>
  /insufficient system resources|out of memory|memory|too large|model loading|not loaded|unavailable|400|500/i.test(
    reason,
  )

function findRelated(doc: DocItem, all: DocItem[]): RelatedItem[] {
  const names = (ex?: Extraction): string[] =>
    ex ? [...ex.people, ...ex.organizations, ...ex.places] : []
  const target = names(doc.extraction).map((n) => n.toLowerCase())
  const out: RelatedItem[] = []
  for (const other of all) {
    if (other.id === doc.id || !other.extraction) continue
    for (const name of names(other.extraction)) {
      if (!target.includes(name.toLowerCase())) continue
      const hit = out.find((o) => o.entity.toLowerCase() === name.toLowerCase())
      if (hit) hit.files.push(other.file.name)
      else out.push({ entity: name, files: [other.file.name] })
    }
  }
  return out.slice(0, 10)
}

function DocCard({
  doc,
  related,
  onAnalyze,
  onRead,
  onRemove,
  modelName,
}: {
  doc: DocItem
  related: RelatedItem[]
  onAnalyze: (id: string) => void
  onRead: () => void
  onRemove: (id: string) => void
  /** "Grok · grok-4.7" — named on the card while this model is the one that will parse it. */
  modelName?: string
}) {
  const ex = doc.extraction
  const statusLabel = docStatusLabel(doc, modelName)

  const groups: [string, string[]][] = [
    ['People', ex?.people ?? []],
    ['Organizations', ex?.organizations ?? []],
    ['Places', ex?.places ?? []],
    ['Dates', ex?.dates ?? []],
    ['Amounts', ex?.amounts ?? []],
    ['Action items', ex?.actionItems ?? []],
  ]

  return (
    <article className="card doc">
      <header className="doc-head">
        <div>
          <h3>{doc.file.name}</h3>
          <p className="muted">
            {fmtBytes(doc.file.size)} · {doc.text ? `${doc.text.length.toLocaleString()} chars` : 'text not read'}
            {ex?.ocr ? (ex.ocrConfidence != null ? ` · OCR ${Math.round(ex.ocrConfidence)}%` : ' · OCR') : ''}
            {ex?.mode === 'ai' && ex.model
              ? ` · read with ${ex.model.length > 30 ? `${ex.model.slice(0, 29)}…` : ex.model}`
              : ''}
          </p>
        </div>
        <div className="doc-actions">
          <span className={`pill ${doc.status}${doc.aiError ? ' warn' : ''}`}>
            {doc.aiError ? 'local scan only — AI failed' : statusLabel}
          </span>
          {doc.translatedText && <span className="pill">Translated</span>}
          <button className="btn small ghost" onClick={onRead}>
            Read
          </button>
          {doc.text && (
            <button className="btn small" onClick={() => onAnalyze(doc.id)} disabled={doc.status === 'analyzing'}>
              {ex?.mode === 'ai' ? 'Re-run with AI' : 'Run with AI'}
            </button>
          )}
          <button className="btn small ghost" onClick={() => onRemove(doc.id)} title="Remove">
            Remove
          </button>
        </div>
      </header>
      {doc.aiError && (
        <p className="ai-failure tiny">
          <b>AI step failed:</b> {describeAiFailure(doc.aiError).short}. {describeAiFailure(doc.aiError).advice}{' '}
          {doc.text ? 'The text was read locally, so nothing is lost.' : ''}
        </p>
      )}

      {doc.status === 'analyzing' && (
        <div className="ai-progress-wrap">
          <div
            className="ai-progress"
            role="progressbar"
            aria-valuenow={Math.round(doc.aiProgress ?? 0)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Local AI progress"
          >
            <span style={{ width: `${Math.min(100, Math.max(0, doc.aiProgress ?? 0))}%` }} />
          </div>
          <span className="muted tiny">
            parsing with {modelName || 'the local model'} · {Math.round(doc.aiProgress ?? 0)}%
          </span>
        </div>
      )}

      {doc.error && <p className="error">{doc.error}</p>}

      {ex && (
        <div className="doc-body">
          {ex.summary && <p className="summary">{ex.summary}</p>}

          {ex.mode !== 'ai' && doc.status === 'done' && doc.text && (
            <p className="muted tiny">
              Local extraction only. With a model selected, “Run with AI” enriches this document — uploads run it
              automatically when local AI is on.
            </p>
          )}

          {ex.warnings.length > 0 && (
            <ul className="warnings">
              {ex.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}

          {ex.keyValues.length > 0 && (
            <div className="section">
              <h4>Key data</h4>
              <table className="kv">
                <tbody>
                  {ex.keyValues.map((kv) => (
                    <tr key={kv.key}>
                      <th scope="row">{kv.key}</th>
                      <td>{kv.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid">
            {groups
              .filter(([, items]) => items.length > 0)
              .map(([title, items]) => (
                <div className="section" key={title}>
                  <h4>{title}</h4>
                  <ul>
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>

          {ex.relationships.length > 0 && (
            <details className="doc-details">
              <summary>Related items ({ex.relationships.length})</summary>
              <ul>
                {ex.relationships.map((r, i) => (
                  <li key={i}>
                    {r.subject} → <strong>{r.predicate}</strong> → {r.object}
                  </li>
                ))}
              </ul>
            </details>
          )}

          {related.length > 0 && (
            <details className="doc-details">
              <summary>Also mentioned in ({related.length})</summary>
              <ul>
                {related.map((r) => (
                  <li key={r.entity}>
                    {r.entity} — {r.files.join(', ')}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <details>
            <summary>Raw extracted text</summary>
            <pre>{doc.text}</pre>
          </details>

          <div className="doc-foot">
            <span className="muted">
              {ex.mode === 'ai' ? 'Local AI' : 'Local scan only'}
              {ex.ocr ? ' · OCR' : ''} · {ex.chars.toLocaleString()} chars
            </span>
            <div className="doc-actions">
              <button
                className="btn small"
                onClick={() => downloadJson(`${doc.file.name.replace(/\.[^.]+$/, '')}.extracted.json`, ex)}
              >
                Download JSON
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  )
}

export default function App() {
  const [docs, setDocs] = useState<DocItem[]>([])
  const [project, setProject] = useState<ProjectState>(() => emptyProject())
  const [projectLoaded, setProjectLoaded] = useState(false)
  const projectRef = useRef(project)
  const docsRef = useRef<DocItem[]>(docs)
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      const raw = localStorage.getItem('documind-settings')
      if (raw) {
        const stored = { ...defaultSettings, ...(JSON.parse(raw) as Partial<Settings>) }
        // A stored budget from an older build was the old default, not a choice: move it to the
        // current one, then leave whatever the user picks alone.
        if ((stored.settingsVersion ?? 0) < 3) {
          stored.outputTokens = defaultSettings.outputTokens
          stored.settingsVersion = defaultSettings.settingsVersion
        }
        if (stored.mode === 'openai') {
          stored.baseUrl = lmStudioBaseForPage(stored.baseUrl, pageLocation())
        }
        return stored
      }
    } catch {
      // ignore corrupted settings
    }
    return defaultSettings
  })
  const [models, setModels] = useState<{ name: string; size: number }[]>([])
  const [modelError, setModelError] = useState('')
  /** Live answer about the selected AI server: what the header dot shows. */
  const [serverStatus, setServerStatus] = useState<{
    state: 'checking' | 'live' | 'offline'
    label: string
    detail: string
    at: number
  }>({ state: 'checking', label: 'Checking the AI server…', detail: 'Looking for a reachable model server.', at: 0 })
  const [note, setNote] = useState('')
  const [vaultStatus, setVaultStatus] = useState<{ at: string; error?: string; notice?: string } | null>(null)
  const persistAskedRef = useRef(false)
  /** Which run owns each document's result, so a superseded run's write can be dropped. */
  const runTokensRef = useRef<Record<string, number>>({})
  /** Set once the stored vault was read: false means saving is paused to protect existing data. */
  const vaultReadable = useRef(false)
  /** Shown when this window refused to write over a fuller vault (another tab or window). */
  const [vaultConflict, setVaultConflict] = useState('')

  const noteVault = (error?: string, notice?: string) => setVaultStatus({ at: new Date().toISOString(), error, notice })

  /**
   * A live wiki link that works anywhere: the pages ride in the URL fragment, so a phone or another
   * browser opens the same read-only wiki without a vault of its own. Kept in the header so it is
   * always one tap away instead of buried in the wiki tab.
   */
  const [liveCopied, setLiveCopied] = useState(false)
  const [liveNote, setLiveNote] = useState('')
  /** A vault file waiting for the user to confirm replacing the current documents. */
  const [pendingVaultImport, setPendingVaultImport] = useState<File | null>(null)
  /** The shareable address, kept in state so the header can offer a real link and not just a copy button. */
  const [liveHref, setLiveHref] = useState('')
  const plainWikiHref = `${window.location.origin}${window.location.pathname}?tab=wiki&view=published`
  useEffect(() => {
    let alive = true
    void buildLiveWikiUrl(project.wikis).then((url) => {
      if (alive) setLiveHref(url)
    })
    return () => {
      alive = false
    }
  }, [project.wikis])
  const copyLiveWikiLink = async () => {
    const url = await buildLiveWikiUrl(project.wikis)
    const ok = await copyText(url)
    const pages = `${project.wikis.length} page${project.wikis.length === 1 ? '' : 's'}`
    setNote(
      ok ? `Live wiki link copied (${pages}): ${url}` : `Could not copy automatically — this is the link: ${url}`,
    )
    setLiveNote(ok ? `Live wiki link copied — ${pages} inside the link` : `Copy blocked — select this link: ${url}`)
    window.setTimeout(() => setLiveNote(''), ok ? 5000 : 12000)
    if (ok) {
      setLiveCopied(true)
      window.setTimeout(() => setLiveCopied(false), 2400)
    }
  }

  /**
   * Persist one document, surfacing any write failure. A local-scan result is never allowed to
   * overwrite an AI extraction that is already in the vault — a re-run with the model unreachable
   * (or AI switched off) used to silently replace good AI data with the baseline.
   */
  const persistDoc = (doc: DocItem) => {
    const record = storedFromDoc(doc)
    void (async () => {
      try {
        const existing = await getStoredDoc(doc.id)
        const storedAi = existing?.extraction?.mode === 'ai' ? existing.extraction : null
        const keepsStoredAi = Boolean(storedAi) && record.extraction?.mode !== 'ai'
        await saveStoredDoc(keepsStoredAi ? { ...record, extraction: storedAi as Extraction } : record)
        noteVault(
          undefined,
          keepsStoredAi ? 'kept the stored AI extraction (the new result was local-scan only)' : undefined,
        )
      } catch (e) {
        noteVault(e instanceof Error ? e.message : 'write failed')
      }
    })()
  }
  const [batch, setBatch] = useState<{
    total: number
    done: number
    ok: number
    fallback: number
    failed: number
    running: boolean
  } | null>(null)
  const batchRef = useRef<AbortController | null>(null)
  const autoAbortRef = useRef<AbortController | null>(null)
  const autoQueueRef = useRef<Promise<unknown>>(Promise.resolve())
  const [dragging, setDragging] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const importInput = useRef<HTMLInputElement>(null)
  const moreButton = useRef<HTMLButtonElement>(null)
  const moreClose = useRef<HTMLButtonElement>(null)
  const [tab, setTab] = useState<Tab>(() => {
    const requested = new URLSearchParams(window.location.search).get('tab')
    return isTabId(requested) ? requested : 'extract'
  })
  const focusEntity = new URLSearchParams(window.location.search).get('entity') ?? undefined
  const focusEvent = new URLSearchParams(window.location.search).get('event') ?? undefined
  const focusDoc = new URLSearchParams(window.location.search).get('doc') ?? undefined
  const [moreOpen, setMoreOpen] = useState(false)
  const selectTab = (id: Tab) => {
    setMoreOpen(false)
    setTab(id)
  }
  const addDocuments = () => {
    setMoreOpen(false)
    setTab('extract')
    window.setTimeout(() => fileInput.current?.click(), 80)
  }

  useEffect(() => {
    if (!moreOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMoreOpen(false)
        return
      }
      if (event.key !== 'Tab') return
      const sheet = document.getElementById('more-sheet')
      if (!sheet) return
      const focusable = Array.from(
        sheet.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el.offsetParent !== null)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    const timer = window.setTimeout(() => moreClose.current?.focus(), 0)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKeyDown)
      moreButton.current?.focus()
    }
  }, [moreOpen])
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'size'>('newest')
  const [readerId, setReaderId] = useState<string | null>(null)
  const readerDoc = docs.find((d) => d.id === readerId) ?? null

  const visibleDocs = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = docs.filter(
      (d) => !q || d.file.name.toLowerCase().includes(q) || (d.text?.toLowerCase().includes(q) ?? false),
    )
    const sorted = [...filtered]
    if (sortBy === 'name') sorted.sort((a, b) => a.file.name.localeCompare(b.file.name))
    else if (sortBy === 'size') sorted.sort((a, b) => b.file.size - a.file.size)
    else sorted.sort((a, b) => b.createdAt - a.createdAt)
    return sorted
  }, [docs, query, sortBy])

  const timeline = useMemo(
    () =>
      buildTimeline(
        docs.map((d) => ({
          fileName: d.file.name,
          extraction: d.extraction,
          timeline: d.timeline,
          text: d.text,
        })),
      ),
    [docs],
  )

  const refreshModels = async (opts?: { baseUrl?: string; mode?: ServerMode }) => {
    setModelError('')
    const baseUrl = (opts?.baseUrl ?? settings.baseUrl).replace(/\/+$/, '')
    const mode = opts?.mode ?? settings.mode
    try {
      const list = await listModels(baseUrl, mode)
      setModels(list)
      setSettings((s) => {
        // A cloud provider's model is chosen by the provider switch, not by whatever list came back.
        if (providerByMode(s.mode).cloud) return s
        // Keep the user's choice when it is still available; otherwise pick a usable default so
        // an uploaded document is parsed automatically instead of silently doing nothing.
        const stillThere = list.some((m) => m.name === s.model)
        if (s.model && stillThere) return s
        const picked = pickDefaultModel(list)
        return { ...s, model: picked || s.model }
      })
      if (list.length === 0) setModelError(`No chat models returned by ${serverName(mode)}`)
    } catch (e) {
      setModels([])
      setModelError(e instanceof Error ? e.message : `Could not reach ${serverName(mode)}`)
    }
  }

  useEffect(() => {
    void (async () => {
      try {
        const stored = await loadStoredDocs()
        if (stored.length > 0) {
          setDocs(stored.map(docFromFile))
          setNote(`Restored ${stored.length} document${stored.length === 1 ? '' : 's'} from this browser's vault.`)
        }
        const savedProject = await loadProject()
        if (savedProject) setProject(normalizeProject(savedProject))
        vaultReadable.current = true
      } catch {
        // The vault could not be read. Saving stays switched off for this session so an empty
        // state is never written over data that is still there — losing a wiki is worse than
        // not saving this time.
        vaultReadable.current = false
        setNote('This browser’s vault could not be read, so saving is paused. Reload before adding work; nothing was overwritten.')
      } finally {
        setProjectLoaded(true)
      }
      void refreshModels()
      /**
       * Best effort: ask the browser to keep this vault when storage runs tight. Persistence is
       * granted on usage heuristics, so it has to be asked for more than once to ever stick — asking
       * only on the first upload means a vault can be evicted before the grant arrives.
       */
      void (async () => {
        try {
          if (navigator.storage?.persisted && !(await navigator.storage.persisted())) {
            await navigator.storage.persist()
          }
        } catch {
          // Storage hints are best-effort; nothing here is worth interrupting the app for.
        }
      })()
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // An installed app has no tab bar: a plain external link can replace the app window itself, which
  // reads as "the app broke". Route every external link through a popup and, if that is blocked,
  // show the address instead of navigating away.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor) return
      let url: URL
      try {
        url = new URL(anchor.getAttribute('href') ?? '', window.location.href)
      } catch {
        return
      }
      if (url.origin === window.location.origin || !/^https?:$/.test(url.protocol)) return
      event.preventDefault()
      const opened = window.open(url.toString(), '_blank', 'noopener,noreferrer')
      if (!opened) {
        setLiveNote(`Your browser blocked the page. Address: ${url.toString()}`)
        window.setTimeout(() => setLiveNote(''), 12000)
      }
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('documind-settings', JSON.stringify(settings))
    } catch {
      // ignore
    }
  }, [settings])

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme ?? 'paper'
  }, [settings.theme])

  useEffect(() => {
    projectRef.current = project
  }, [project])

  useEffect(() => {
    docsRef.current = docs
  }, [docs])

  /**
   * Save the project, but never replace a vault that holds pages with an empty one. Two windows (or
   * a stale tab) can each hold their own project; the empty one must never win, because that looks
   * exactly like "my wiki was not saved".
   */
  const saveProjectSafely = async () => {
    const next = projectRef.current
    const stored = await loadProject().catch(() => null)
    const storedPages = stored?.wikis?.length ?? 0
    if (storedPages > 0 && (next.wikis?.length ?? 0) === 0) {
      setVaultConflict(
        `This window has no pages but the vault holds ${storedPages}. Nothing was overwritten — reload to load them.`,
      )
      return
    }
    await saveProject(next)
    noteVault()
    setVaultConflict('')
  }

  useEffect(() => {
    if (!projectLoaded || !vaultReadable.current) return
    const timer = setTimeout(() => {
      void saveProjectSafely().catch((e) => noteVault(e instanceof Error ? e.message : 'write failed'))
    }, 400)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, projectLoaded])

  useEffect(() => {
    if (!projectLoaded || !vaultReadable.current) return
    const flush = () => {
      void saveProjectSafely().catch(() => undefined)
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [projectLoaded])

  // Auto-parse the backlog: documents that were read while no model was selected (or with AI
  // switched off) are parsed as soon as a model is available. Each document is attempted at most
  // once per page load, so a persistent failure cannot turn into a retry loop.
  const autoQueuedRef = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!projectLoaded) return
    if (!settings.useAI || !settings.model || settings.autoAnalyze === false) return
    if (modelError) return
    const waiting = docsAwaitingAi(docsRef.current).filter((doc) => !autoQueuedRef.current.has(doc.id))
    if (waiting.length === 0) return
    for (const doc of waiting) autoQueuedRef.current.add(doc.id)
    // Cheapest first, so small and easy items are finished and readable while heavy scans run.
    const ordered = orderForParsing(waiting)
    setNote(
      `Auto-parsing ${ordered.length} document${ordered.length === 1 ? '' : 's'} that had no AI extraction yet — ${orderNote(ordered)}.`,
    )
    for (const doc of ordered) queueAutoAnalyze(doc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectLoaded, settings.useAI, settings.model, settings.autoAnalyze, modelError, docs])

  /** Keep each cloud key in step with Settings; they live in memory for the life of the page. */
  useEffect(() => {
    setDeepseekKey(settings.apiKey)
    setGrokKey(settings.grokKey)
  }, [settings.apiKey, settings.grokKey])

  /**
   * A live answer to "is the model I picked actually working?". It asks the selected server for its
   * model list — cheap, and for DeepSeek it also proves the key. Three states only: checking, live,
   * offline — plus a label that names the provider, so the header never implies the wrong one.
   */
  const probeServer = async () => {
    setServerStatus({ state: 'checking', label: `${serverName(settings.mode)} — checking…`, detail: `Asking ${settings.baseUrl || serverName(settings.mode)} for its model list.`, at: Date.now() })
    if (!settings.useAI) {
      setServerStatus({ state: 'offline', label: 'AI switched off', detail: 'Local AI is switched off in Settings, so nothing is sent anywhere.', at: Date.now() })
      return
    }
    const selected = providerByMode(settings.mode)
    if (selected.cloud && !cloudKey(settings, settings.mode)) {
      setServerStatus({
        state: 'offline',
        label: `${selected.name} — no key here`,
        // Settings live in this browser at this address, so a key added on another link is not here.
        detail: `No ${selected.name} key is saved at this address. Add it under AI on the Extract tab, or in Settings → AI provider, on this same link — the key and the provider choice are stored per address, like the vault.`,
        at: Date.now(),
      })
      return
    }
    try {
      const list = await listModels(settings.baseUrl, settings.mode)
      setServerStatus({
        state: 'live',
        label: `${serverName(settings.mode)} live${list.length ? ` · ${list.length} model${list.length === 1 ? '' : 's'}` : ''}`,
        detail: `${serverName(settings.mode)} answered at ${settings.baseUrl}. Model in use: ${settings.model || 'none picked'}.`,
        at: Date.now(),
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No answer'
      // A 401 from DeepSeek is about the key, not about the service being down — say so.
      const rejected = providerByMode(settings.mode).cloud && /401|authentication/i.test(message)
      setServerStatus({
        state: 'offline',
        label: rejected ? `${serverName(settings.mode)} — key rejected` : `${serverName(settings.mode)} not answering`,
        detail: `${message}. Files are still parsed on this machine; AI enrichment needs a reachable server.`,
        at: Date.now(),
      })
    }
  }

  /**
   * Re-check whenever the provider, endpoint, key or model changes, and once on load. Typing a key
   * would otherwise fire a check per keystroke — and hammer the provider until it rate-limits — so
   * this waits for a pause in typing before asking.
   */
  useEffect(() => {
    const timer = setTimeout(() => void probeServer(), 900)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.mode, settings.baseUrl, settings.apiKey, settings.grokKey, settings.useAI, projectLoaded])

  const changeMode = (mode: ServerMode) => {
    // A failure from the previous server must not be shown as this provider being down.
    setModelError('')
    const next = providerByMode(mode)
    if (next.cloud) {
      // The endpoint is fixed and the models are known, so nothing is fetched until a key is given.
      setSettings((s) => ({ ...s, mode, baseUrl: next.defaultUrl, model: next.defaultModel ?? s.model }))
      return
    }
    const current = settings.baseUrl.replace(/\/+$/, '')
    const isOllamaUrl =
      current === defaultUrl('ollama') ||
      current === 'http://127.0.0.1:11434' ||
      /:11434$/.test(current)
    const isOpenAIUrl =
      current === defaultUrl('openai') ||
      current === 'http://127.0.0.1:1234' ||
      /:1234$/.test(current) ||
      current.endsWith('/api/llm')
    const onCloudUrl = AI_PROVIDERS.some((provider) => {
      if (!provider.cloud) return false
      try {
        return current === provider.defaultUrl || current.endsWith(new URL(provider.defaultUrl).host)
      } catch {
        return false
      }
    })
    const baseUrl =
      mode === 'openai'
        ? isOllamaUrl || onCloudUrl
          ? resolveDefaultBaseUrl()
          : current
        : isOpenAIUrl || onCloudUrl
          ? defaultUrl('ollama')
          : current
    setSettings((s) => ({ ...s, mode, baseUrl, model: '' }))
    void refreshModels({ baseUrl, mode })
  }

  const openFolder = () => {
    const input = folderInput.current
    if (!input) return
    input.setAttribute('webkitdirectory', '')
    input.value = ''
    input.click()
  }

  const addFiles = async (incoming: FileList | File[]) => {
    const files = Array.from(incoming)
    // Ask once, on a real user gesture, for storage the browser will not evict.
    if (!persistAskedRef.current) {
      persistAskedRef.current = true
      void navigator.storage?.persist?.().catch(() => undefined)
    }
    const supported = files.filter(
      (f) =>
        /\.(pdf|docx|txt|md|csv|tsv|json|png|jpe?g|webp|bmp|tiff?)$/i.test(f.name) ||
        f.type === 'application/pdf' ||
        f.type.startsWith('image/'),
    )
    if (supported.length === 0) {
      setNote('No supported files here. Try PDF, DOCX, images, TXT, MD, or CSV.')
      return
    }
    const existing = new Set(docs.map((d) => `${d.file.name.toLowerCase()}|${d.file.size}`))
    const accepted = supported.filter((f) => !existing.has(`${f.name.toLowerCase()}|${f.size}`))
    if (accepted.length === 0) {
      setNote('Those files are already in the vault.')
      return
    }
    setNote('')

    for (const file of accepted) {
      const item: DocItem = { id: uid(), file, status: 'reading', createdAt: Date.now() }
      setDocs((prev) => [item, ...prev])
      // Write the record before the slow part. Reading a large PDF or running OCR takes seconds, and
      // until this write existed a reload in that window lost the file completely.
      persistDoc(item)
      try {
        const { text, pages, ocr, ocrConfidence } = await extractFileText(file)
        const base = heuristicExtract(file.name, text, ocr, ocrConfidence)
        const autoRun = settings.useAI && Boolean(settings.model) && settings.autoAnalyze !== false
        const done: DocItem = {
          ...item,
          text,
          pages,
          ocr,
          hotWords: topWords(text),
          status: 'done',
          extraction: base,
          pendingAi: autoRun || undefined,
        }
        setDocs((prev) => prev.map((d) => (d.id === item.id ? done : d)))
        persistDoc(done)
        if (autoRun) {
          queueAutoAnalyze(done)
        }
        if (settings.autoTranslateTagalog && looksTagalog(text) && settings.useAI && settings.model) {
          void translateText(text, settings)
            .then((translated) => {
              const translatedDoc: DocItem = {
                ...done,
                translatedText: translated,
                translatedAt: new Date().toISOString(),
              }
              setDocs((prev) => prev.map((d) => (d.id === item.id ? translatedDoc : d)))
              persistDoc(translatedDoc)
            })
            .catch(() => {
              // Auto-translation is best-effort; the original text remains available.
            })
        }
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'Could not read this file'
        // A model that will not load is a different problem from a file that cannot be read: say so,
        // so the next step is "try a smaller model" rather than "try another file".
        const failed: DocItem = {
          ...item,
          status: 'error',
          error: isModelLoadFailure(reason)
            ? `${reason} — the local model could not be loaded. Try a smaller model in Settings, then parse again.`
            : reason,
        }
        setDocs((prev) => prev.map((d) => (d.id === item.id ? failed : d)))
        persistDoc(failed)
      }
    }
  }

  const analyzeDoc = async (
    doc: DocItem,
    external?: AbortSignal,
  ): Promise<'ok' | 'fallback' | 'failed'> => {
    if (!doc?.text) return 'failed'
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, status: 'analyzing' } : d)))

    const base = heuristicExtract(doc.file.name, doc.text, doc.ocr, doc.extraction?.ocrConfidence)
    /**
     * Claim this run. If another run for the same document starts afterwards, this one's writes are
     * dropped when they land — which is what stops a late failure from overwriting a later success.
     */
    const runToken = claimRun(runTokensRef.current, doc.id)
    if (!settings.useAI || !settings.model) {
      // AI is off: never downgrade an AI extraction that is already on this document.
      const keptAi = doc.extraction?.mode === 'ai' ? doc.extraction : null
      const updated: DocItem = keptAi
        ? {
            ...doc,
            extraction: {
              ...keptAi,
              warnings: [...keptAi.warnings, 'AI is switched off, so the existing AI extraction was kept.'],
            },
            status: 'done',
            pendingAi: undefined,
            aiError: undefined,
          }
        : { ...doc, extraction: base, status: 'done', pendingAi: undefined, aiError: undefined }
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)))
      persistDoc(updated)
      return 'ok'
    }

    const controller = new AbortController()
    let cancelled = false
    const onExternalAbort = () => {
      cancelled = true
      controller.abort()
    }
    external?.addEventListener('abort', onExternalAbort, { once: true })
    if (external?.aborted) onExternalAbort()
    const timer = setTimeout(() => controller.abort(), 300000)
    let ai: Extraction
    let fallbackNote = ''
    /** The model that actually answers, which is not always the one selected. */
    let usedModel = settings.model

    // Live AI-progress percentage: the model reports real chunk progress; a ticker keeps
    // the number moving on single-request documents.
    let progress = 3
    const report = (percent: number) => {
      if (cancelled) return
      progress = Math.max(progress, Math.min(100, percent))
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, aiProgress: progress } : d)))
    }
    report(3)
    const ticker = setInterval(() => {
      if (cancelled) return
      progress = Math.min(92, Math.max(progress + 1, Math.round(progress + (92 - progress) * 0.08)))
      setDocs((prev) =>
        prev.map((d) => (d.id === doc.id && d.status === 'analyzing' ? { ...d, aiProgress: progress } : d)),
      )
    }, 700)

    try {
      try {
        ai = await analyzeWithOllama(
          settings.baseUrl,
          settings.model,
          doc.file.name,
          doc.text,
          controller.signal,
          settings.mode,
          report,
        )
      } catch (e) {
        if (cancelled) throw e
        const reason = e instanceof Error ? e.message : 'unknown error'
        const fallback = pickFallbackModel(models, settings.model)
        const preferred = /(^|[^0-9])(9b|8b|7b|4b|3b)([^0-9]|$)/i.test(settings.model)
        const fallbackSmall = fallback
          ? /(^|[^0-9])(9b|8b|7b|4b|3b)([^0-9]|$)/i.test(fallback)
          : false
        const canFallback = Boolean(fallback) && (!preferred || fallbackSmall)
        if (!canFallback) throw e
        try {
          ai = await analyzeWithOllama(
            settings.baseUrl,
            fallback,
            doc.file.name,
            doc.text,
            controller.signal,
            settings.mode,
            report,
          )
          fallbackNote = `The selected model (${settings.model}) could not be used; used ${fallback} instead.`
          usedModel = fallback
        } catch (e2) {
          if (cancelled) throw e2
          throw new Error(
            `${reason} Fallback ${fallback} also failed: ${e2 instanceof Error ? e2.message : 'unknown error'}`,
          )
        }
      }

      const extraction = mergeExtract(base, ai)
      // Name the model that actually ran, so a fallback is never invisible.
      if (extraction.mode === 'ai') extraction.model = usedModel
      if (fallbackNote) extraction.warnings.push(fallbackNote)
      if (isStale(runTokensRef.current, doc.id, runToken)) return 'failed'
      const updated: DocItem = { ...doc, extraction, status: 'done', pendingAi: undefined, aiError: undefined }
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)))
      persistDoc(updated)
      // The call worked, so any "server not reachable" banner is stale.
      setModelError('')
      return fallbackNote ? 'fallback' : 'ok'
    } catch (e) {
      if (cancelled) {
        // User stopped the batch: leave the document as it was, no scary warning, no auto-retry.
        if (isStale(runTokensRef.current, doc.id, runToken)) return 'failed'
        const restored: DocItem = { ...doc, pendingAi: undefined, status: 'done', aiError: undefined }
        setDocs((prev) => prev.map((d) => (d.id === doc.id ? restored : d)))
        persistDoc(restored)
        return 'failed'
      }
      const reason = e instanceof Error ? e.message : 'unknown error'
      const oom = /insufficient system resources|out of memory|memory|too large|model loading|not loaded|500/i.test(
        reason,
      )
        ? ' The model may be too large for this machine or failed to load — try a smaller one or unload other models.'
        : ''
      const previousAi = doc.extraction?.mode === 'ai' ? doc.extraction : null
      // A connectivity failure on a local server is queued for when that server is back.
      // A cloud failure is finished: leaving it queued keeps the header saying the parse is still running.
      const transient = shouldRetryAi(settings.mode, reason, Boolean(previousAi))
      const updated: DocItem = {
        ...doc,
        // Never replace a good AI extraction with the deterministic baseline just because a
        // re-run failed (e.g. the local server was unreachable when the tab came back).
        extraction: previousAi
          ? {
              ...previousAi,
              warnings: [
                ...previousAi.warnings,
                `Re-analysis did not finish (${reason}). Kept the previous AI extraction.`,
              ],
            }
          : {
              ...base,
              warnings: [
                ...base.warnings,
                `${aiFailureLine(reason)}${oom}`,
                ...(transient
                  ? [`This looks like ${serverLabel(settings.mode)} was unreachable — it will be retried automatically.`]
                  : []),
              ],
            },
        status: 'done',
        pendingAi: transient || undefined,
        // A failed run must be visible in the document's own status, not only in a warning list:
        // otherwise a re-run that failed looks exactly like one that succeeded.
        aiError: describeAiFailure(reason).short.slice(0, 120),
      }
      if (isStale(runTokensRef.current, doc.id, runToken)) return 'failed'
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)))
      persistDoc(updated)
      // A connectivity failure is a server problem worth a banner; a model error is about the model.
      if (/failed to fetch|networkerror|network error|load failed|econnrefused|econnreset|proxy/i.test(reason)) {
        setModelError(reason)
      } else if (/insufficient system resources|out of memory|too large|model loading|not loaded|500/i.test(reason)) {
        setModelError(reason)
      }
      return 'failed'
    } finally {
      clearTimeout(timer)
      clearInterval(ticker)
      external?.removeEventListener('abort', onExternalAbort)
    }
  }

  const analyzeOne = async (
    id: string,
    external?: AbortSignal,
  ): Promise<'ok' | 'fallback' | 'failed'> => {
    const doc = docsRef.current.find((d) => d.id === id)
    if (!doc?.text) return 'failed'
    // A document already being analysed is not started a second time; the first run owns the result.
    if (!canStartRun(doc.status)) return 'failed'
    return analyzeDoc(doc, external)
  }

  /** Run auto-analysis one document at a time so a multi-file upload can't overload the model server. */
  const queueAutoAnalyze = (doc: DocItem) => {
    autoAbortRef.current = autoAbortRef.current ?? new AbortController()
    const signal = autoAbortRef.current.signal
    autoQueueRef.current = autoQueueRef.current
      .then(() => analyzeDoc(doc, signal))
      .catch(() => undefined)
  }

  /**
   * Bring a research response in as a document, so it goes through the same parsing as an upload:
   * the local scan runs immediately, then AI if it is on. People, organizations, places, dates and
   * links land in the document's extraction and from there in the wiki, timeline, facts and export.
   */
  const importResearch = (items: ResearchItem[]) => {
    const usable = items.filter((item) => (item.title || item.url || item.snippet).trim())
    if (usable.length === 0) return
    // Cheapest first: a one-line API entry should not sit behind a full article.
    const ordered = orderByText(usable, (item) => item.body ?? item.snippet ?? '')
    const created: DocItem[] = ordered.map((item) => {
      const name = researchFileName(item)
      const text = researchDocumentText(item)
      const doc: DocItem = {
        id: uid(),
        file: new File([text], name, { type: 'text/plain' }),
        createdAt: Date.now(),
        text,
        status: 'done',
        extraction: heuristicExtract(name, text, false),
        researchSource: {
          url: item.url,
          label: item.source?.trim() || 'Research',
          fetchedAt: item.fetchedAt ?? new Date().toISOString(),
        },
      }
      return doc
    })
    setDocs((prev) => [...created, ...prev])
    for (const doc of created) persistDoc(doc)
    const autoRuns = settings.useAI && settings.model && settings.autoAnalyze !== false
    if (autoRuns) for (const doc of created) queueAutoAnalyze(doc)
    setNote(
      `Imported ${created.length} research item${created.length === 1 ? '' : 's'} — parsed locally${
        autoRuns
          ? `, sending to ${parserStatusName(settings.mode, settings.model)} next`
          : ' (AI is switched off)'
      }.`,
    )
  }

  // Resume auto-AI for documents queued before the tab was closed or reloaded.
  const resumeAiRef = useRef(false)
  useEffect(() => {
    if (resumeAiRef.current || !projectLoaded) return
    if (!settings.useAI || !settings.model || settings.autoAnalyze === false) return
    resumeAiRef.current = true
    const pending = docsRef.current.filter((d) => d.pendingAi && d.text && d.status !== 'analyzing')
    if (pending.length === 0) return
    setNote(
      `Resuming ${parserStatusName(settings.mode, settings.model)} on ${pending.length} document${pending.length === 1 ? '' : 's'}…`,
    )
    for (const doc of pending) queueAutoAnalyze(doc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docs, projectLoaded, settings.useAI, settings.model, settings.autoAnalyze])

  const analyzeAll = async () => {
    if (batchRef.current) return
    // Wait out any local extraction still running so the batch covers the whole vault.
    for (let i = 0; i < 300; i += 1) {
      if (!docsRef.current.some((d) => d.status === 'reading')) break
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    const targets = docsRef.current.filter(
      (d) => d.text && d.status !== 'analyzing' && d.extraction?.mode !== 'ai',
    )
    if (targets.length === 0) return
    const controller = new AbortController()
    batchRef.current = controller
    setBatch({ total: targets.length, done: 0, ok: 0, fallback: 0, failed: 0, running: true })
    setNote(
      `Running ${parserStatusName(settings.mode, settings.model)} on ${targets.length} document${targets.length === 1 ? '' : 's'}…`,
    )
    let ok = 0
    let fallback = 0
    let failed = 0
    for (const doc of targets) {
      if (controller.signal.aborted) break
      const result = await analyzeOne(doc.id, controller.signal)
      if (controller.signal.aborted) break
      if (result === 'ok') ok += 1
      else if (result === 'fallback') fallback += 1
      else failed += 1
      setBatch((b) => (b ? { ...b, done: b.done + 1, ok, fallback, failed } : b))
    }
    const stopped = controller.signal.aborted
    batchRef.current = null
    setBatch((b) => (b ? { ...b, running: false } : b))
    const parts = [`${ok} done`]
    if (fallback) parts.push(`${fallback} via fallback model`)
    if (failed) parts.push(`${failed} kept local-only`)
    setNote(
      stopped
        ? `AI batch stopped after ${ok + fallback + failed} of ${targets.length}. ${parts.join(', ')}.`
        : `AI batch finished: ${parts.join(', ')}.`,
    )
  }

  const stopAnalyzeAll = () => {
    batchRef.current?.abort()
  }

  /** Stop whatever parsing is in flight — a batch or an auto-run. */
  const stopParsing = () => {
    batchRef.current?.abort()
    autoAbortRef.current?.abort()
    autoAbortRef.current = null
  }

  const openDocByName = (fileName: string) => {
    const doc = docsRef.current.find((d) => d.file.name === fileName)
    if (doc) setReaderId(doc.id)
  }

  const verifyTimelineEvent = (key: string) => {
    setProject((prev) => ({
      ...prev,
      timelineVerified: { ...(prev.timelineVerified ?? {}), [key]: { at: new Date().toISOString() } },
      updatedAt: new Date().toISOString(),
    }))
  }

  const unverifyTimelineEvent = (key: string) => {
    setProject((prev) => {
      const next = { ...(prev.timelineVerified ?? {}) }
      delete next[key]
      return { ...prev, timelineVerified: next, updatedAt: new Date().toISOString() }
    })
  }

  const verifyDoc = (id: string) => {
    setProject((prev) => ({
      ...prev,
      docsVerified: { ...(prev.docsVerified ?? {}), [id]: { at: new Date().toISOString() } },
      updatedAt: new Date().toISOString(),
    }))
  }

  const unverifyDoc = (id: string) => {
    setProject((prev) => {
      const next = { ...(prev.docsVerified ?? {}) }
      delete next[id]
      return { ...prev, docsVerified: next, updatedAt: new Date().toISOString() }
    })
  }

  const removeDoc = (id: string) => {
    setDocs((prev) => prev.filter((d) => d.id !== id))
    void deleteStoredDoc(id)
  }

  const updateDoc = (id: string, patch: Partial<DocItem>) => {
    const doc = docs.find((d) => d.id === id)
    if (!doc) return
    const updated: DocItem = { ...doc, ...patch }
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? updated : d)))
    persistDoc(updated)
  }

  const updateNotes = (id: string, notes: string[]) => {
    updateDoc(id, { notes })
  }

  const clearAll = async () => {
    setDocs([])
    setProject(emptyProject())
    setReaderId(null)
    setNote('')
    await clearStoredDocs()
    await clearProject()
  }

  const exportVault = () => {
    const payload: VaultExport = {
      app: 'documind-lite',
      version: 1,
      exportedAt: new Date().toISOString(),
      docs: docs.map((d) => toVaultDoc(storedFromDoc(d))),
      project,
    }
    downloadJson('documind-lite-vault.json', payload)
  }

  const importVaultFile = async (file: File, confirmed = false) => {
    try {
      const data = parseVaultExport(JSON.parse(await file.text()))
      // An inline confirm rather than window.confirm, which phone webviews suppress — there the
      // button would simply do nothing.
      if (!confirmed && docs.length > 0) {
        setPendingVaultImport(file)
        return
      }
      setPendingVaultImport(null)
      // One mapping for the whole app: the vault record keeps every field the export carried, and the
      // in-memory document is rebuilt from it, so a new field cannot be dropped on the way in.
      const records = data.docs.map((d) => vaultDocToStored(d))
      const imported: DocItem[] = records.map((record) => docFromFile(record) as DocItem)
      await clearStoredDocs()
      for (const record of records) {
        await saveStoredDoc(record)
      }
      setDocs(imported)
      if (data.project) {
        const importedProject = normalizeProject(data.project)
        setProject(importedProject)
        setProjectLoaded(true)
        await saveProject(importedProject)
      }
      setNote(`Imported ${imported.length} document${imported.length === 1 ? '' : 's'}.`)
    } catch (e) {
      setNote(`Import failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    }
  }

  const downloadAll = () => {
    const payload = docs.filter((d) => d.extraction).map((d) => d.extraction)
    if (payload.length === 0) return
    downloadJson('documind-lite-all.json', payload)
  }

  // Auto-parse state, surfaced next to the upload box so it is obvious whether an upload will
  // be parsed by the local model or only read.
  const autoParseReady = settings.useAI && Boolean(settings.model) && settings.autoAnalyze !== false && !modelError
  const autoParseReason = !settings.useAI
    ? 'AI is switched off'
    : settings.autoAnalyze === false
      ? 'auto-parse is off in Settings'
      : modelError
        ? `${serverName(settings.mode)} is not reachable`
        : 'no model selected yet'

  // "Grok · grok-4.7" — used by the header and the strip so they name the model that is parsing.
  const who = parserStatusName(settings.mode, settings.model)

  // Always-visible parsing state: what is being read/parsed right now, how far along, and how
  // much of the vault is parsed.
  const readingDocs = docs.filter((doc) => doc.status === 'reading')
  const parsingDocs = docs.filter((doc) => doc.status === 'analyzing')
  const queuedDocs = docs.filter((doc) => doc.status === 'done' && doc.pendingAi)
  const activeDoc = parsingDocs[0] ?? readingDocs[0] ?? null
  const activePercent = activeDoc
    ? activeDoc.status === 'analyzing'
      ? Math.round(activeDoc.aiProgress ?? 0)
      : 0
    : 0
  const parsedDocs = docs.filter((doc) => doc.extraction?.mode === 'ai').length
  const unparsedDocs = docs.filter(
    (doc) => doc.status === 'done' && Boolean(doc.text) && doc.extraction?.mode !== 'ai' && !doc.pendingAi,
  )
  const showParseStrip =
    readingDocs.length > 0 || parsingDocs.length > 0 || queuedDocs.length > 0 || Boolean(batch?.running)
  const llmBusy = parsingDocs.length > 0 || queuedDocs.length > 0 || Boolean(batch?.running)
  const parseStripLabel = batch?.running
    ? `Parsing with ${who} — ${batch.done}/${batch.total} done`
    : parsingDocs.length > 0
      ? `Parsing with ${who} — ${parsingDocs[0].file.name}`
      : readingDocs.length > 0
        ? `Reading text — ${readingDocs[0].file.name}`
        : queuedDocs.length > 0
          ? `${queuedDocs.length} document${queuedDocs.length === 1 ? '' : 's'} queued for ${who}`
          : ''
  const headerLabel = headerStatusLabel({
    mode: settings.mode,
    model: settings.model,
    useAI: settings.useAI,
    activity: !settings.useAI
      ? 'off'
      : llmBusy
        ? 'parsing'
        : serverStatus.state === 'checking'
          ? 'checking'
          : serverStatus.state === 'live'
            ? 'ready'
            : 'problem',
    problem: serverStatus.label,
  })

  // The browser tab itself reports progress, so it is visible even when the app is in the background.
  useEffect(() => {
    document.title = llmBusy
      ? `${activePercent}% · ${who} · DocuMind Lite`
      : `DocuMind Lite — ${who}`
  }, [llmBusy, activePercent, who])

  // Keep the model's output budget in step with Settings — every AI call reads it.
  useEffect(() => {
    setOutputBudget(settings.outputTokens)
  }, [settings.outputTokens])

  const badge = (n: number) => (n > 0 ? `(${n})` : '')

  const tabCounts: Partial<Record<Tab, string>> = {
    library: badge(docs.length),
    timeline: badge(timeline.length),
    analytics: badge(docs.length),
    wiki: badge(project.wikis.length),
    canvas: badge(project.canvasNodes.length),
    case: badge(project.caseLogic.facts.length),
    // The pyramid ranks every entity the documents name, so the badge counts those, not saved state.
    connections: badge(docs.reduce((n, d) => n + (d.extraction?.people?.length ?? 0) + (d.extraction?.organizations?.length ?? 0) + (d.extraction?.places?.length ?? 0), 0)),
    research: badge(project.researchSignals.length),
    interrogate: badge(project.interrogateTurns.length),
    locations: badge(project.locations.length),
    marketplace: badge(project.bounties.length),
  }

  const activeProvider = providerByMode(settings.mode)
  const aiModels = modelChoices(settings.mode, models, settings.model)

  /**
   * Analysis views get every document, never the Library's filtered list: a search typed into the
   * Extract tab must not silently shrink Case Logic, the Wiki, Timeline, Analytics or Locations.
   * Only the document list in the Extract tab renders `visibleDocs`.
   */
  const sharedProps = {
    docs,
    project,
    setProject,
    settings,
    onImportResearch: importResearch,
  }

  return (
    <div className="app">
      <header className="topbar">
        <div>
                <div className="brand-row">
                  <span className="brand-mark" aria-hidden="true">▤</span>
                  <h1>
                    DocuMind <span>Lite</span>
                  </h1>
                </div>
                <p className="subtitle">
                  {activeProvider.cloud
                    ? 'Pull the important data out of documents — parsed here, with a cloud model you opt into.'
                    : 'Pull the important data out of documents — on this machine, with local AI.'}
                </p>
                <span className="privacy">
                  {activeProvider.cloud
                    ? `No account · Files parsed here · AI: ${activeProvider.name} (opt-in)`
                    : 'No uploads · No account · No cloud'}
                </span>
              </div>
              <div className="topbar-right">
                <button
                  className="btn small"
                  onClick={() => {
                    const generatedAt = new Date().toISOString()
                    const name = downloadChangeGuide({
                      generatedAt,
                      docs: docs.length,
                      characters: docs.reduce((sum, doc) => sum + (doc.text?.length ?? 0), 0),
                      entities: docs.reduce(
                        (sum, doc) =>
                          sum +
                          (doc.extraction?.people.length ?? 0) +
                          (doc.extraction?.organizations.length ?? 0) +
                          (doc.extraction?.places.length ?? 0),
                        0,
                      ),
                      located: project.locations.length,
                      provider: activeProvider.cloud
                        ? activeProvider.name
                        : settings.mode === 'openai'
                          ? 'LM Studio (local)'
                          : 'Ollama (local)',
                      cloud: activeProvider.cloud,
                      model: settings.model,
                      appOrigin: window.location.origin,
                    })
                    setNote(`Saved ${name} — every change in this app.`)
                  }}
                  title="Download the PDF of every change in this app"
                >
                  Download changes
                </button>
                <a
                  className="btn small live-link-btn"
                  href={liveHref || plainWikiHref}
                  target="_blank"
                  rel="noreferrer"
                  title={`Open the published wiki (read-only). The address is:\n${liveHref || plainWikiHref}`}
                >
                  🔗 Live wiki ↗
                </a>
                <button
                  className="btn small ghost live-copy-btn"
                  onClick={() => void copyLiveWikiLink()}
                  title={
                    project.wikis.length === 0
                      ? 'Nothing to carry yet — build pages in the wiki first'
                      : 'Copy the same link, with your pages inside it, to send to a phone or another browser'
                  }
                >
                  {liveCopied ? '✓ Copied' : 'Copy link'}
                </button>
                <button
                  className="btn small ghost"
                  onClick={() =>
                    setSettings((prev) => ({ ...prev, theme: prev.theme === 'ink' ? 'paper' : 'ink' }))
                  }
                  title="Switch color theme"
                >
                  <span aria-hidden="true">◐</span> Theme: {settings.theme ?? 'paper'}
                </button>
                <button
                  className={`badge server-${serverStatus.state}`}
                  onClick={() => void probeServer()}
                  title={llmBusy ? `Parsing with ${who}. ${serverStatus.detail}` : serverStatus.detail}
                  aria-live="polite"
                >
                  {serverStatus.state === 'checking' && !llmBusy ? '◌' : '●'} {headerLabel}
                </button>
                {vaultStatus && (
                  <span
                    className={`vault-badge ${vaultStatus.error ? 'bad' : 'good'}`}
                    title={
                      vaultStatus.error
                        ? `Could not save to this browser's vault: ${vaultStatus.error}`
                        : `Saved to this browser's vault at ${new Date(vaultStatus.at).toLocaleTimeString()} (${window.location.host})${vaultStatus.notice ? ` — ${vaultStatus.notice}` : ''}`
                    }
                  >
                    {vaultStatus.error
                      ? '● Vault save failed'
                      : `● Saved ${new Date(vaultStatus.at).toLocaleTimeString()}`}
                  </span>
                )}
          {docs.length > 0 && (
            <button className="btn small ghost" onClick={clearAll}>
              Clear all
            </button>
          )}
        </div>
      </header>

      {liveNote && (
        <div className="app-toast" role="status" aria-live="polite">
          {liveNote}
        </div>
      )}

      {pendingVaultImport && (
        <div className="banner">
          <strong>Replace what is in this vault?</strong>
          <span>
            {pendingVaultImport.name} would replace {docs.length} document{docs.length === 1 ? '' : 's'} and the
            project in this browser.
          </span>
          <div className="row">
            <button className="btn small danger" onClick={() => void importVaultFile(pendingVaultImport, true)}>
              Yes, replace
            </button>
            <button className="btn small ghost" onClick={() => setPendingVaultImport(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {vaultConflict && (
        <div className="banner">
          <strong>Not saved over a fuller wiki</strong>
          <span>{vaultConflict}</span>
        </div>
      )}

      {modelError && (
        <div className="banner">
          <strong>
            {activeProvider.cloud
              ? cloudKey(settings, settings.mode)
                ? /401|unauthorized|authentication|invalid api key/i.test(modelError)
                  ? `${activeProvider.name} rejected the key.`
                  : `${activeProvider.name} could not be reached (${settings.baseUrl}).`
                : `No ${activeProvider.keyLabel ?? activeProvider.name + ' key'} yet.`
              : reachesLanFromPublic(settings.baseUrl)
                ? `Allow this site to open ${serverName(settings.mode)} at ${settings.baseUrl}.`
                : settings.baseUrl.includes('/api/llm')
                  ? 'The site’s AI proxy is not reachable.'
                  : `${serverName(settings.mode)} is not reachable at ${settings.baseUrl}.`}
          </strong>
          <span>
            {activeProvider.cloud ? (
              <>
                {cloudKey(settings, settings.mode) ? (
                  <>Check the key and your connection, then try again. </>
                ) : (
                  <>
                    Add your {activeProvider.keyLabel ?? 'API key'} under AI on the Extract tab, or in Settings → AI
                    provider. It is kept in this browser only and passed to {activeProvider.name} by your own server,
                    never written to a file.{' '}
                  </>
                )}
                Note that {activeProvider.name} is a cloud service: document text sent for AI enrichment leaves this
                machine. Switch back to Ollama or LM Studio for anything that must stay local. Files are still extracted
                locally.
              </>
            ) : (
              <>
                {reachesLanFromPublic(settings.baseUrl) ? (
                  <>
                    This page is on the public internet, so the browser asks before it opens an address on your
                    network. Click Allow, and in LM Studio start the server at {settings.baseUrl} with CORS left on.
                    Files are still extracted locally without AI.
                  </>
                ) : (
                  <>
                    Start your local server (<code>ollama serve</code> or LM Studio on port 1234) and check again when
                    you want AI enrichment. Files are still extracted locally without AI.
                    {settings.baseUrl.includes('/api/llm')
                      ? ' If you are hosting the app, make sure it is served by server.mjs (or another proxy for /api/llm).'
                      : ''}
                  </>
                )}
              </>
            )}
          </span>
          <button className="btn small" onClick={() => void refreshModels()}>
            {reachesLanFromPublic(settings.baseUrl) ? `Allow ${serverName(settings.mode)}` : 'Check again'}
          </button>
        </div>
      )}

      {vaultStatus?.error && (
        <div className="banner">
          <strong>This browser would not save the workspace ({vaultStatus.error}).</strong>
          <span>
            Data is in memory only and will disappear when this tab closes. Export a vault file (Library → Export) to
            keep it, or free up storage and reload.
          </span>
        </div>
      )}

      {showParseStrip && (
        <div className="parse-strip active" role="status" aria-live="polite">
          <span className="parse-spinner" aria-hidden="true" />
          <strong>{parseStripLabel}</strong>
          {activeDoc?.status === 'analyzing' && (
            <>
              <span className="parse-track">
                <span style={{ width: `${Math.min(100, Math.max(0, activePercent))}%` }} />
              </span>
              <span className="parse-pct">{activePercent}%</span>
            </>
          )}
          <span className="muted tiny">
            {parsedDocs}/{docs.length} parsed with AI
          </span>
          <button className="btn tiny ghost" onClick={stopParsing} title="Stop parsing">
            Stop
          </button>
        </div>
      )}

      {!showParseStrip && unparsedDocs.length > 0 && (
        <div className="parse-strip idle" role="status">
          <span className="parse-dot" aria-hidden="true" />
          <strong>
            {unparsedDocs.length} document{unparsedDocs.length === 1 ? '' : 's'} not parsed by AI
          </strong>
          <span className="muted tiny">
            {autoParseReady ? `next parse: ${who}` : `auto-parse off — ${autoParseReason}`}
          </span>
          {autoParseReady && (
            <button
              className="btn tiny"
              onClick={() => {
                // Same rule as the backlog: cheapest first, so something is readable quickly.
                const waiting = orderForParsing(docsAwaitingAi(docsRef.current))
                for (const doc of waiting) queueAutoAnalyze(doc)
                setNote(
                  `Parsing ${waiting.length} document${waiting.length === 1 ? '' : 's'} with ${who} — ${orderNote(waiting)}.`,
                )
              }}
            >
              Parse now
            </button>
          )}
        </div>
      )}

      <div className="tabbar tabbar-wide" aria-label="App sections">
        {TAB_DEFS.map((def) => (
          <button
            key={def.id}
            type="button"
            data-tab={def.id}
            className={tab === def.id ? 'active' : ''}
            aria-current={tab === def.id ? 'page' : undefined}
            aria-label={`${def.label}${tabCounts[def.id] ? `, ${tabCounts[def.id]} items` : ''}`}
            onClick={() => selectTab(def.id)}
          >
            <span className="tab-icon" aria-hidden="true">
              <TabIcon name={def.icon} />
            </span>
            {def.label}
            {tabCounts[def.id] ? <span className="tab-count">{tabCounts[def.id]}</span> : null}
          </button>
        ))}
        <button
          type="button"
          className="tab-add"
          onClick={addDocuments}
          aria-label="Add documents"
        >
          <span className="tab-icon" aria-hidden="true">
            <svg
              width={16}
              height={16}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          Add doc
        </button>
      </div>

      <nav className="mobile-tabbar" aria-label="Primary sections">
        {MAIN_TABS.map((id) => {
          const def = TAB_DEFS.find((item) => item.id === id)
          if (!def) return null
          return (
            <button
              key={id}
              type="button"
              className={`mobile-tab ${tab === id ? 'active' : ''}`}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => selectTab(id)}
            >
              <span className="mobile-tab-icon" aria-hidden="true">
                <TabIcon name={def.icon} />
              </span>
              <span className="mobile-tab-label">{def.label}</span>
              {tabCounts[id] ? (
                <span className="mobile-tab-count">{tabCounts[id].replace(/[^0-9]/g, '')}</span>
              ) : null}
            </button>
          )
        })}
        <button
          type="button"
          className={`mobile-tab more-tab ${moreOpen || MORE_TABS.some((def) => def.id === tab) ? 'active' : ''}`}
          onClick={() => setMoreOpen((open) => !open)}
          aria-expanded={moreOpen}
          aria-controls="more-sheet"
          ref={moreButton}
        >
          <span className="mobile-tab-icon" aria-hidden="true">
            <TabIcon name="more" />
          </span>
          <span className="mobile-tab-label">More</span>
        </button>
        <button type="button" className="mobile-tab add-tab" onClick={addDocuments} aria-label="Add documents">
          <span className="mobile-tab-icon" aria-hidden="true">
            <svg
              width={20}
              height={20}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span className="mobile-tab-label">Add</span>
        </button>
      </nav>

      {moreOpen ? (
        <>
          <div className="more-overlay" onClick={() => setMoreOpen(false)} />
          <section
            className="more-sheet"
            id="more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="More tools"
          >
            <div className="more-head">
              <div>
                <strong>More tools</strong>
                <span>Everything else</span>
              </div>
              <button
                type="button"
                className="more-close"
                onClick={() => setMoreOpen(false)}
                aria-label="Close more tools"
                ref={moreClose}
              >
                ×
              </button>
            </div>
            <div className="more-grid">
              {MORE_TABS.map((def) => {
                const count = tabCounts[def.id]
                return (
                  <button
                    key={def.id}
                    type="button"
                    className={`more-item ${tab === def.id ? 'active' : ''}`}
                    aria-current={tab === def.id ? 'page' : undefined}
                    onClick={() => selectTab(def.id)}
                  >
                    <span className="more-icon" aria-hidden="true">
                      <TabIcon name={def.icon} />
                    </span>
                    <span className="more-label">{def.label}</span>
                    {count ? <span className="more-count">{count.replace(/[^0-9]/g, '')}</span> : null}
                  </button>
                )
              })}
            </div>
          </section>
        </>
      ) : null}

      {tab === 'extract' ? (
        <main className="extract-page">
          <section className="composer" aria-label="Add documents">
            <div
              className={`dropzone ${dragging ? 'drag' : ''} ${note ? 'warn' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                void addFiles(e.dataTransfer.files)
              }}
              onClick={() => fileInput.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') fileInput.current?.click()
              }}
            >
              <input
                ref={fileInput}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.csv,.tsv,.json,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? [])
                  e.target.value = ''
                  void addFiles(files)
                }}
                hidden
              />
              <span className="drop-icon">▤</span>
              <strong>Drop documents here</strong>
              <span className="muted">or click to browse · PDF, DOCX, images, TXT, MD, CSV</span>
            </div>

            <div className="quick-row">
              <span className="muted tiny">or choose a folder</span>
              <button className="btn small ghost" onClick={openFolder}>
                Folder
              </button>
              <span
                className={`auto-parse-chip ${autoParseReady ? 'on' : 'off'}`}
                title={
                  autoParseReady
                    ? `Uploaded documents are parsed automatically with ${settings.model}`
                    : `Auto-parse is not running: ${autoParseReason}`
                }
              >
                {autoParseReady ? `Auto-parse on · ${settings.model}` : `Auto-parse off — ${autoParseReason}`}
              </span>
            </div>
            <input
              ref={folderInput}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ''
                void addFiles(files)
              }}
            />

            {note && <p className="note">{note}</p>}
          </section>
          <div className="layout">
        <aside className="sidebar">
                    <section className="card">
            <h4>{activeProvider.cloud ? 'AI provider' : 'Local AI'}</h4>
            <label className="field">
              <span>Server</span>
              <select
                value={settings.mode}
                aria-label="AI server"
                onChange={(e) => changeMode(e.target.value as ServerMode)}
              >
                {AI_PROVIDERS.map((provider) => (
                  <option key={provider.mode} value={provider.mode}>
                    {provider.label}
                  </option>
                ))}
              </select>
            </label>
            {activeProvider.cloud && activeProvider.keyField && (
              <label className="field">
                <span>{activeProvider.keyLabel}</span>
                <input
                  type="password"
                  value={settings[activeProvider.keyField] ?? ''}
                  aria-label={activeProvider.keyLabel}
                  placeholder="sk-…"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    const field = activeProvider.keyField
                    if (!field) return
                    setSettings((s) => ({ ...s, [field]: e.target.value }))
                  }}
                />
              </label>
            )}
            <label className="field">
              <span>
                {activeProvider.cloud ? 'Endpoint (fixed)' : settings.mode === 'openai' ? 'Base URL' : 'Ollama URL'}
              </span>
              <input
                value={settings.baseUrl}
                readOnly={activeProvider.cloud}
                aria-label={activeProvider.cloud ? `${activeProvider.name} endpoint` : 'AI endpoint'}
                title={activeProvider.cloud ? `${activeProvider.name}’s address is fixed` : undefined}
                onChange={(e) => setSettings((s) => ({ ...s, baseUrl: e.target.value }))}
                spellCheck={false}
              />
            </label>
            {settings.baseUrl.includes('/api/llm') && (
              <p className="muted tiny">
                Using the site’s AI proxy — requests stay on the live site’s origin.
              </p>
            )}
            {reachesLanFromPublic(settings.baseUrl) && (
              <p className="muted tiny">
                The live site calls {settings.baseUrl} from this browser. Allow local network access when asked, and
                leave LM Studio’s server running on that address with CORS on.
              </p>
            )}
            <label className="field">
              <span>Model</span>
              <select
                value={settings.model}
                aria-label="AI model"
                onChange={(e) => setSettings((s) => ({ ...s, model: e.target.value }))}
                disabled={aiModels.length === 0}
              >
                <option value="">Select a model…</option>
                {aiModels.map((m) => (
                  <option key={m.name} value={m.name}>
                    {m.name}
                    {m.size ? ` · ${Math.round(m.size / 1048576)} MB` : ''}
                  </option>
                ))}
              </select>
            </label>
            <div className="row">
              <button className="btn small" onClick={() => void refreshModels()}>
                {activeProvider.cloud ? 'Test key' : 'Refresh models'}
              </button>
              <label className="check">
                <input
                  type="checkbox"
                  checked={settings.useAI}
                  onChange={(e) => setSettings((s) => ({ ...s, useAI: e.target.checked }))}
                />
                {useProviderLabel(settings.mode)}
              </label>
            </div>
            <p className="muted tiny">
              {activeProvider.cloud
                ? `Files are still parsed in this browser. Text sent for AI enrichment goes to ${activeProvider.name}, because you chose it. The key stays in this browser and is not written to a file.${
                    settings.mode === 'grok' ? ' Grok is asked to answer directly, so a document parse stays quick.' : ''
                  }`
                : 'Models are listed largest first when the server reports sizes. Everything runs in your browser; text is parsed locally and AI calls go only to your selected server.'}
            </p>
          </section>

          <section className="card">
            <h4>Vault</h4>
            <div className="row">
              <button className="btn small" onClick={exportVault}>
                Export vault
              </button>
              <button className="btn small ghost" onClick={() => importInput.current?.click()}>
                Import vault
              </button>
            </div>
            <input
              ref={importInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void importVaultFile(file)
              }}
            />
            <p className="muted tiny">
              {docs.length} document{docs.length === 1 ? '' : 's'} stored in this browser. Export keeps text and
              extracted data; re-OCR needs the original file.
            </p>
          </section>

          </aside>

        <section className="results">
          <div className="library-head">
            <div className="library-title">
              <h2>
                Documents ({visibleDocs.length}
                {visibleDocs.length !== docs.length ? ` of ${docs.length}` : ''})
              </h2>
              <span className="muted tiny">
                {docs.length} document{docs.length === 1 ? '' : 's'} · stored in this browser
              </span>
            </div>
            {visibleDocs.some((d) => d.text) && (
              <div className="row">
                <button
                  className="btn small"
                  onClick={() => void analyzeAll()}
                  disabled={Boolean(batch?.running)}
                >
                  {batch?.running ? `AI all ${batch.done}/${batch.total}…` : 'AI all'}
                </button>
                {batch?.running && (
                  <button className="btn small ghost" onClick={stopAnalyzeAll}>
                    Stop
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="library-controls">
            <input
              className="search"
              placeholder="Search files or text…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'name' | 'size')}
            >
              <option value="newest">Newest</option>
              <option value="name">Name</option>
              <option value="size">Size</option>
            </select>
          </div>
          {docs.length === 0 && (
            <div className="card empty">
              <h2>Start with one document</h2>
              <p>
                Drop a PDF, image, or text file above. The app pulls out key data, dates, amounts, action items, and
                relationships locally, then can hand the text to a local model for a fuller read. Scanned PDFs and
                images are read with local OCR.
              </p>
              <p className="muted tiny">
                {activeProvider.cloud
                  ? `No account, and your files are parsed here. OCR runs in-browser with locally bundled language data. Only the text you send for AI enrichment goes to ${activeProvider.name}, because you chose that provider.`
                  : 'No uploads, no account, no cloud. OCR runs in-browser with locally bundled language data.'}
              </p>
              {/*
                An empty vault is the moment a user thinks the app forgot their work. It almost always
                means a different address: each origin has its own vault, and a new tunnel link is a new
                origin. Say that here, where the worry happens.
              */}
              <p className="banner tiny">
                <strong>No documents at this address yet.</strong> Your vault is tied to this exact address —{' '}
                <b>{window.location.host}</b>. A different link is a different, empty vault: the other address you use
                (for example <b>192.168.4.20:4175</b> instead of a tunnel link, or the reverse) keeps its own copy. Open the
                same address you worked on before. Back up from Settings → Backup vault; nothing else keeps a second copy.
              </p>
            </div>
          )}

          {docs.length > 0 && visibleDocs.length === 0 && (
            <div className="card empty">
              <h2>No matches</h2>
              <p>Try a different search or switch the sort to see all documents.</p>
            </div>
          )}

          {visibleDocs.map((doc) => (
            <DocCard
              key={doc.id}
              doc={doc}
              related={findRelated(doc, docs)}
              onAnalyze={analyzeOne}
              onRead={() => setReaderId(doc.id)}
              onRemove={removeDoc}
              modelName={who}
            />
          ))}

          {docs.some((d) => d.extraction) && (
            <div className="results-foot">
              <button className="btn" onClick={downloadAll}>
                Download all as JSON
              </button>
              <span className="muted tiny">
                {docs.filter((d) => d.extraction).length} document{docs.filter((d) => d.extraction).length === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </section>
          </div>
        </main>
      ) : tab === 'library' ? (
        <LibraryView
          docs={docs}
          onAnalyze={analyzeOne}
          onRead={(id) => setReaderId(id)}
          onRemove={removeDoc}
          onDownloadExtraction={(doc) => {
            if (doc.extraction) {
              downloadJson(
                `${doc.file.name.replace(/\.[^.]+$/, '')}.extracted.json`,
                doc.extraction,
              )
            }
          }}
          onDownloadAll={downloadAll}
          onAdd={addDocuments}
          verified={project.docsVerified ?? {}}
          onVerifyDoc={verifyDoc}
          onUnverifyDoc={unverifyDoc}
          focusDoc={focusDoc}
          parserName={who}
        />
      ) : tab === 'timeline' ? (
        <TimelineView
          events={timeline}
          verified={project.timelineVerified ?? {}}
          onVerify={verifyTimelineEvent}
          onUnverify={unverifyTimelineEvent}
          onOpen={openDocByName}
          focusKey={focusEvent}
        />
      ) : tab === 'analytics' ? (
        <AnalysisView
          docs={visibleDocs.map((d) => ({
            id: d.id,
            fileName: d.file.name,
            text: d.text,
            chars: d.text?.length ?? d.extraction?.chars ?? 0,
            ocr: Boolean(d.ocr || d.extraction?.ocr),
            extraction: d.extraction,
            pages: d.pages,
            signals: d.signals,
            infoBits: d.infoBits,
            facts: d.facts,
            timeline: d.timeline,
            priority: d.priority,
            verdict: d.verdict,
            bias: d.bias,
            significance: d.significance,
            hotWords: d.hotWords,
          }))}
          settings={settings}
          project={project}
          onTagPerson={(name: string, title: string) => setProject((prev) => tagPerson(prev, name, title))}
          onUpdateDoc={(id: string, patch: Partial<AnalysisDoc>) => {
            // Only the fields the analysis view can actually edit are forwarded, so a stray key can
            // never be written on to a document and from there into the saved vault.
            const allowed: Partial<DocItem> = {}
            if ('signals' in patch) allowed.signals = patch.signals
            if ('infoBits' in patch) allowed.infoBits = patch.infoBits
            if ('facts' in patch) allowed.facts = patch.facts
            updateDoc(id, allowed)
          }}
        />
      ) : tab === 'wiki' ? (
        <WikiView {...sharedProps} focusEntity={focusEntity} />
      ) : tab === 'canvas' ? (
        <CanvasView {...sharedProps} />
      ) : tab === 'case' ? (
        <CaseLogicView {...sharedProps} />
      ) : tab === 'connections' ? (
        <ConnectionsView {...sharedProps} />
      ) : tab === 'research' ? (
        <ResearchView {...sharedProps} />
      ) : tab === 'interrogate' ? (
        <InterrogateView {...sharedProps} />
      ) : tab === 'locations' ? (
        <LocationsView {...sharedProps} />
      ) : tab === 'marketplace' ? (
        <MarketplaceView {...sharedProps} />
      ) : tab === 'settings' ? (
        <SettingsView
          {...sharedProps}
          autoTranslateTagalog={settings.autoTranslateTagalog}
          onAutoTranslateChange={(value) =>
            setSettings((prev) => ({ ...prev, autoTranslateTagalog: value }))
          }
          autoAnalyze={settings.autoAnalyze !== false}
          onAutoAnalyzeChange={(value) => setSettings((prev) => ({ ...prev, autoAnalyze: value }))}
          outputTokens={settings.outputTokens}
          onOutputTokensChange={(value) => setSettings((prev) => ({ ...prev, outputTokens: value }))}
          onExportVault={exportVault}
          onImportFile={importVaultFile}
          onClearAll={clearAll}
          onRefreshModels={() => void refreshModels()}
          onModeChange={changeMode}
          serverStatus={serverStatus}
          onProviderChange={(patch) =>
            setSettings((prev) => {
              if (patch.mode) {
                const next = providerByMode(patch.mode)
                if (next.cloud) {
                  return { ...prev, ...patch, baseUrl: next.defaultUrl, model: next.defaultModel ?? prev.model }
                }
              }
              // A different server type means the old model name belongs to the old server.
              const model = patch.mode && patch.mode !== prev.mode ? '' : prev.model
              return { ...prev, ...patch, model }
            })
          }
          theme={settings.theme ?? 'paper'}
          onThemeChange={(theme) => setSettings((prev) => ({ ...prev, theme }))}
        />
      ) : (
        <div className="card empty">
          <h2>Choose a workspace</h2>
          <p>Use the tabs above to move between the library, timeline, analysis, and the rest of the investigation workspace.</p>
        </div>
      )}

      {readerDoc && (
        <ReaderView
          key={readerDoc.id}
          doc={readerDoc}
          onClose={() => setReaderId(null)}
          onUpdateNotes={updateNotes}
          onUpdateDoc={updateDoc}
          settings={settings}
        />
      )}
    </div>
  )
}
