import { useEffect, useState } from 'react'
import { CHANGELOG } from '../lib/changelog'
import { FEATURE_AREAS, featureCount, offlineFeatureCount } from '../lib/features'
import { downloadChangeGuide, stamp } from '../lib/guide'
import { fmtBytes } from '../lib/util'
import { AI_PROVIDERS, cloudKey, parserStatusName, providerByMode, useProviderLabel } from '../lib/providers'
import type { ServerMode } from '../lib/ollama'
import { CHUNK_CHARS, costEstimates, fmtTokens, projectMonth, projectUsage } from '../lib/usage'
import { loadStoredDocs } from '../lib/vault'
import type { ProjectState, WorkspaceDoc, WorkspaceSettings } from '../types'

/** The month the workload panel extrapolates to: "a couple hundred documents", as stated. */
const MONTH_TARGET = 200

interface Props {
  docs: WorkspaceDoc[]
  project: ProjectState
  setProject: React.Dispatch<React.SetStateAction<ProjectState>>
  settings: WorkspaceSettings
  autoTranslateTagalog?: boolean
  onAutoTranslateChange: (value: boolean) => void
  autoAnalyze?: boolean
  onAutoAnalyzeChange: (value: boolean) => void
  outputTokens?: number
  onOutputTokensChange: (value: number) => void
  onExportVault: () => void
  onImportFile: (file: File) => void
  onClearAll: () => void
  onRefreshModels: () => void
  onProviderChange: (patch: {
    mode?: ServerMode
    baseUrl?: string
    useAI?: boolean
    apiKey?: string
    grokKey?: string
  }) => void
  /** Switching provider here must move the endpoint too, exactly as the Extract sidebar does. */
  onModeChange: (mode: ServerMode) => void
  /** What the live server check last found, shown here as well as in the header. */
  serverStatus: { state: 'checking' | 'live' | 'offline'; label: string; detail: string; at: number }
  theme: 'paper' | 'ink'
  onThemeChange: (theme: 'paper' | 'ink') => void
}

export function SettingsView({
  docs,
  project,
  settings,
  autoTranslateTagalog,
  onAutoTranslateChange,
  autoAnalyze,
  onAutoAnalyzeChange,
  outputTokens,
  onOutputTokensChange,
  onExportVault,
  onImportFile,
  onClearAll,
  onRefreshModels,
  onProviderChange,
  onModeChange,
  serverStatus,
  theme,
  onThemeChange,
}: Props) {
  const [featureFilter, setFeatureFilter] = useState('')
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [offlineReady, setOfflineReady] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  /** Two-step confirm for the danger zone: window.confirm is unreliable inside phone webviews. */
  const [confirmClear, setConfirmClear] = useState(false)
  const [auditing, setAuditing] = useState(false)
  const [audit, setAudit] = useState<{
    checkedAt: string
    rows: { name: string; memMode: string; storedMode: string; saved: boolean; lost: boolean }[]
    orphans: string[]
  } | null>(null)

  const runAudit = async () => {
    setAuditing(true)
    try {
      const stored = await loadStoredDocs()
      const rows = docs.map((doc) => {
        const record = stored.find((item) => item.id === doc.id)
        const memMode = doc.extraction ? (doc.extraction.mode === 'ai' ? 'AI' : 'local scan') : 'none'
        const storedMode = record?.extraction
          ? record.extraction.mode === 'ai'
            ? 'AI'
            : 'local scan'
          : 'none'
        return {
          name: doc.file.name,
          memMode,
          storedMode,
          saved: Boolean(record),
          lost: memMode === 'AI' && storedMode !== 'AI',
        }
      })
      const orphans = stored
        .filter((record) => !docs.some((doc) => doc.id === record.id))
        .map((record) => record.name)
      setAudit({ rows, orphans, checkedAt: new Date().toISOString() })
    } catch (e) {
      setMessage(`Vault audit failed: ${e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setAuditing(false)
    }
  }

  const chars = docs.reduce((n, d) => n + (d.text?.length ?? d.extraction?.chars ?? 0), 0)
  /** Measured token volume and what the hosting options would cost for it. */
  const usage = projectUsage(docs)
  const costs = costEstimates(usage)
  const month = projectMonth(usage, MONTH_TARGET)
  const signals = docs.reduce((n, d) => n + (d.signals?.length ?? 0), 0)
  const bits = docs.reduce((n, d) => n + (d.infoBits?.length ?? 0), 0)
  const facts = docs.reduce((n, d) => n + (d.facts?.length ?? 0), 0)
  const analyzing = docs.some((d) => d.status === 'reading' || d.status === 'analyzing')

  useEffect(() => {
    let active = true
    void navigator.storage?.estimate?.().then((result) => {
      if (active) setEstimate({ usage: result.usage ?? 0, quota: result.quota ?? 0 })
    })
    void navigator.storage?.persisted?.().then((value) => {
      if (active) setPersisted(value)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!analyzing) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [analyzing])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) {
      setOfflineReady(false)
      return
    }
    let active = true
    navigator.serviceWorker.ready
      .then((registration) => {
        if (active) setOfflineReady(Boolean(registration.active))
      })
      .catch(() => {
        if (active) setOfflineReady(false)
      })
    return () => {
      active = false
    }
  }, [])

  const persistVault = async () => {
    const ok = await navigator.storage?.persist?.()
    setPersisted(Boolean(ok))
    setMessage(ok ? 'Vault storage is persistent in this browser.' : 'The browser did not grant persistent storage.')
  }

  /**
   * The feature guide: every feature, every tab and what changed, as a PDF the user can keep, with the
   * date and time it was made printed on it. Built in the browser — no server, no upload.
   */
  const downloadFeatureGuide = () => {
    const generatedAt = new Date().toISOString()
    try {
      const entities = docs.reduce(
        (sum, doc) =>
          sum +
          (doc.extraction?.people.length ?? 0) +
          (doc.extraction?.organizations.length ?? 0) +
          (doc.extraction?.places.length ?? 0),
        0,
      )
      const name = downloadChangeGuide({
        generatedAt,
        docs: docs.length,
        characters: chars,
        entities,
        located: project.locations.length,
        provider: providerByMode(settings.mode).cloud
          ? providerByMode(settings.mode).name
          : settings.mode === 'openai'
            ? 'LM Studio (local)'
            : 'Ollama (local)',
        cloud: providerByMode(settings.mode).cloud,
        model: settings.model,
        appOrigin: window.location.origin,
      })
      setMessage(
        `Saved ${name} — ${featureCount()} features in ${FEATURE_AREAS.length} areas, ${CHANGELOG.length} dated changes, generated ${stamp(generatedAt)}.`,
      )
    } catch (error) {
      setMessage(`Could not build the PDF: ${error instanceof Error ? error.message : 'unknown error'}`)
    }
  }

  const exportAndStamp = () => {
    onExportVault()
    try {
      localStorage.setItem('documind-last-backup', new Date().toISOString())
    } catch {
      // ignore
    }
    setMessage('Vault export started. Keep the JSON file somewhere safe.')
  }

  return (
    <div className="workspace-page">
      <div className="card settings-card">
        <div className="card-head">
          <div>
            <h4>Settings &amp; Vault Health</h4>
            <span className="muted tiny">
              {providerByMode(settings.mode).cloud
                ? `Files parsed here · ${providerByMode(settings.mode).name} opt-in · no account on this app`
                : 'Local-first · v1.0 · Ollama/LM Studio optional · no account or cloud'}
            </span>
          </div>
          <div className="row">
            <button className="btn small" onClick={downloadFeatureGuide} title="Download the PDF of every change in this app, with the date and time it was made">
              Download changes
            </button>
            <button className="btn small" onClick={exportAndStamp}>
              Backup vault
            </button>
            <label className="btn small ghost">
              Restore vault
              <input
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) onImportFile(file)
                }}
              />
            </label>
          </div>
        </div>

        {message && <div className="banner">{message}</div>}

        <section className="settings-panel changes-panel">
          <div className="card-head">
            <div>
              <h5>What changed</h5>
              <span className="muted tiny">{CHANGELOG.length} dated updates in this app</span>
            </div>
            <button className="btn small" onClick={downloadFeatureGuide} title="Download the PDF of every change in this app">
              Download changes (PDF)
            </button>
          </div>
          <ul className="changelog">
            {CHANGELOG.map((entry) => (
              <li key={`${entry.date}-${entry.title}`}>
                <b>
                  {entry.date} — {entry.title}
                </b>
                <ul>
                  {entry.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>

        <div className="banner">
          <strong>Keep one tab open.</strong> Multiple tabs share this browser’s IndexedDB vault, so
          concurrent edits can overwrite one another. For the cleanest state, use one tab for work and
          keep backups outside the browser.
        </div>

        <div className="stat-grid">
          <div className="stat">
            <span className="stat-value">{docs.length}</span>
            <span className="stat-label">Documents</span>
          </div>
          <div className="stat">
            <span className="stat-value">{chars.toLocaleString()}</span>
            <span className="stat-label">Characters</span>
          </div>
          <div className="stat">
            <span className="stat-value">{signals}</span>
            <span className="stat-label">Signals</span>
          </div>
          <div className="stat">
            <span className="stat-value">{bits}</span>
            <span className="stat-label">Info bits</span>
          </div>
          <div className="stat">
            <span className="stat-value">{facts}</span>
            <span className="stat-label">Facts</span>
          </div>
          <div className="stat">
            <span className="stat-value">{estimate ? fmtBytes(estimate.usage) : '—'}</span>
            <span className="stat-label">Vault usage</span>
          </div>
        </div>

        <div className="settings-grid">
          <section className="settings-panel">
            <h5>Project counts</h5>
            <ul className="settings-list">
              <li><span>Wiki profiles</span><b>{project.wikis.length}</b></li>
              <li><span>Case facts / actors</span><b>{project.caseLogic.facts.length} / {project.caseLogic.actors.length}</b></li>
              <li><span>Canvas nodes / links</span><b>{project.canvasNodes.length} / {project.canvasLinks.length}</b></li>
              <li><span>Bounties</span><b>{project.bounties.length}</b></li>
              <li><span>Research signals</span><b>{project.researchSignals.length}</b></li>
              <li><span>Located places</span><b>{project.locations.length}</b></li>
              <li><span>Interrogation turns</span><b>{project.interrogateTurns.length}</b></li>
              <li><span>Project updated</span><b>{new Date(project.updatedAt).toLocaleString()}</b></li>
            </ul>
          </section>

          <section className="settings-panel">
            <h5>Storage &amp; persistence</h5>
            <ul className="settings-list">
              <li>
                <span>Vault address (this is the one)</span>
                <b className="break">{window.location.origin}</b>
              </li>
            </ul>
            <div className="row">
              <button
                className="btn tiny ghost"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.origin)
                  setMessage(`Copied ${window.location.origin} — open this exact address to see this vault.`)
                }}
              >
                Copy this address
              </button>
              <span className="muted tiny">Any other link opens a different, empty vault.</span>
            </div>
            <p className="muted tiny">
              Documents and the project live in IndexedDB in this browser, tied to this exact address (
              {window.location.host}). Reopen the app on the same link or the vault will look empty — a different URL
              (for example a new tunnel hostname) is a different vault. Export regularly if you clear browser data or
              switch devices. Persistent storage lets the browser keep the vault across restarts when allowed.
            </p>
            <p className="muted tiny">
              Offline app shell: {offlineReady === null ? 'checking…' : offlineReady ? 'ready' : 'not ready'}
            </p>
            <div className="row">
              <button className="btn tiny" onClick={() => void persistVault()}>
                Request persistent storage
              </button>
              <span className="muted tiny">
                {persisted === null ? 'Checking…' : persisted ? 'Persistent' : 'Not persistent'}
              </span>
            </div>
            {estimate && (
              <div className="storage-bar">
                <span className="muted tiny">
                  {fmtBytes(estimate.usage)} of {fmtBytes(estimate.quota)} used
                </span>
                <span className="bar-track">
                  <span
                    className="bar-fill"
                    style={{ width: `${Math.min(100, (estimate.usage / Math.max(1, estimate.quota)) * 100)}%` }}
                  />
                </span>
              </div>
            )}
          </section>

          <section className="settings-panel">
            <h5>Saved-data audit</h5>
            <p className="muted tiny">
              Compares what this tab is showing against what is actually written to the browser vault, document by
              document. Run this before closing the tab if you want to be sure an AI parse was stored.
            </p>
            <div className="row">
              <button className="btn tiny" onClick={() => void runAudit()} disabled={auditing}>
                {auditing ? 'Checking…' : 'Check what is saved'}
              </button>
              {audit && (
                <span className="muted tiny">
                  checked {new Date(audit.checkedAt).toLocaleTimeString()} · {audit.rows.filter((r) => r.lost).length} AI
                  result(s) not in the vault
                </span>
              )}
            </div>
            {audit && (
              <ul className="audit-list">
                {audit.rows.length === 0 && <li className="muted tiny">No documents in this tab.</li>}
                {audit.rows.map((row) => (
                  <li key={row.name} className={row.lost ? 'audit-bad' : row.saved ? 'audit-ok' : ''}>
                    <span className="break">{row.name}</span>
                    <span className="muted tiny">
                      in memory: {row.memMode} · stored: {row.storedMode}
                    </span>
                    <b>
                      {row.lost
                        ? 'AI data missing from vault'
                        : row.saved
                          ? 'saved'
                          : 'not written yet'}
                    </b>
                  </li>
                ))}
                {audit.orphans.map((name) => (
                  <li key={`orphan-${name}`} className="muted tiny">
                    {name} · in the vault but not open in this tab
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="settings-panel">
            <h5>AI provider</h5>
            <ul className="settings-list">
              <li>
                <span>Server</span>
                <select
                  className="tiny-select"
                  value={settings.mode}
                  aria-label="AI server"
                  onChange={(e) => onModeChange(e.target.value as ServerMode)}
                >
                  {AI_PROVIDERS.map((provider) => (
                    <option key={provider.mode} value={provider.mode}>
                      {provider.label}
                    </option>
                  ))}
                </select>
              </li>
              <li>
                <span>Endpoint</span>
                <input
                  className="tiny-text"
                  type="url"
                  value={settings.baseUrl}
                  aria-label="AI endpoint"
                  placeholder="http://127.0.0.1:1234"
                  readOnly={providerByMode(settings.mode).cloud}
                  onChange={(e) => onProviderChange({ baseUrl: e.target.value })}
                />
              </li>
              {providerByMode(settings.mode).cloud && providerByMode(settings.mode).keyField && (
                <>
                  <li>
                    <span>{providerByMode(settings.mode).keyLabel}</span>
                    <input
                      className="tiny-text"
                      type="password"
                      value={settings[providerByMode(settings.mode).keyField!] ?? ''}
                      aria-label={providerByMode(settings.mode).keyLabel}
                      placeholder="sk-…"
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => {
                        const field = providerByMode(settings.mode).keyField
                        if (!field) return
                        if (field === 'grokKey') onProviderChange({ grokKey: e.target.value })
                        else onProviderChange({ apiKey: e.target.value })
                      }}
                    />
                  </li>
                  <li>
                    <span>Key status</span>
                    <b className={cloudKey(settings, settings.mode) ? 'audit-ok' : 'audit-bad'}>
                      {cloudKey(settings, settings.mode)
                        ? `set — calls will go to ${providerByMode(settings.mode).name}`
                        : 'not set yet'}
                    </b>
                  </li>
                </>
              )}
              <li>
                <span>Server status</span>
                <b className={serverStatus.state === 'live' ? 'audit-ok' : serverStatus.state === 'offline' ? 'audit-bad' : ''}>
                  {serverStatus.state === 'checking' ? '◌' : '●'} {serverStatus.label}
                </b>
              </li>
              {providerByMode(settings.mode).cloud && (
                <li>
                  <span className="break">
                    {serverStatus.state === 'checking' ? (
                      <span className="muted tiny">Checking your key with {providerByMode(settings.mode).name}…</span>
                    ) : serverStatus.state === 'live' ? (
                      <span className="audit-ok">
                        <b>Key accepted</b> — {providerByMode(settings.mode).name} answered
                        {/·\s*\d+ model/.test(serverStatus.label) ? ` (${serverStatus.label.split('·')[1].trim()})` : ''}.
                        Document parsing, summaries and the other AI tools run on {providerByMode(settings.mode).name}{' '}
                        while this provider is selected.
                      </span>
                    ) : !cloudKey(settings, settings.mode) ? (
                      <span className="muted tiny">
                        Paste your key above — it is checked as soon as you stop typing. Settings are stored per address,
                        so a key added on another link is not here.
                      </span>
                    ) : (
                      <span className="audit-bad">
                        <b>Key not accepted yet</b> — {serverStatus.detail}
                      </span>
                    )}
                    {serverStatus.at > 0 && (
                      <span className="muted tiny">
                        {' '}
                        Last checked {new Date(serverStatus.at).toLocaleTimeString()}.
                      </span>
                    )}
                  </span>
                  <button className="btn tiny ghost" onClick={onRefreshModels}>
                    Test key now
                  </button>
                </li>
              )}
              <li><span>Model</span><b>{settings.model || 'Not selected'}</b></li>
              <li>
                <span>{useProviderLabel(settings.mode)}</span>
                <button
                  className={`tiny toggle ${settings.useAI ? 'on' : ''}`}
                  onClick={() => onProviderChange({ useAI: !settings.useAI })}
                  aria-pressed={settings.useAI}
                >
                  {settings.useAI ? 'On' : 'Off'}
                </button>
              </li>
              <li>
                <span>Parse uploads automatically</span>
                <button
                  className={`tiny toggle ${autoAnalyze ? 'on' : ''}`}
                  onClick={() => onAutoAnalyzeChange(!autoAnalyze)}
                  aria-pressed={autoAnalyze}
                >
                  {autoAnalyze ? 'On' : 'Off'}
                </button>
              </li>
              <li>
                <span>Output budget per AI call</span>
                <input
                  className="tiny-number"
                  type="number"
                  min={256}
                  max={32000}
                  step={1000}
                  value={outputTokens ?? 6000}
                  aria-label="Output token budget per AI call"
                  onChange={(e) => onOutputTokensChange(Number(e.target.value))}
                />
              </li>
            </ul>
            <div className="row">
              <button className="btn tiny" onClick={onRefreshModels}>
                Refresh models
              </button>
              <span className="muted tiny">
                Switching to Ollama or LM Studio clears the chosen model — pick it again from the Extract sidebar.
              </span>
            </div>
            <p className="muted tiny">
              Files are parsed locally. With Ollama or LM Studio, AI calls go only to the server above — text, never your
              files, and never a third party. A larger output budget gives fuller answers and longer write-ups; it also
              means each call takes longer, and the server must have room for it.
            </p>
            {providerByMode(settings.mode).cloud && (
              <div className="banner">
                <strong>This sends document text to {providerByMode(settings.mode).name}.</strong> That is the trade: a
                cloud model instead of one on your own machine. It is here because running a capable local model needs a
                capable computer, and not everybody has one — but nothing is sent until you switch to this provider and
                add a key. Your key stays in this browser and is passed to {providerByMode(settings.mode).name} by your
                own server at {window.location.host}
                {': '}keep it here rather than in a chat or a file. Files themselves are still parsed on this machine;
                only the text sent for extraction, summary or translation goes out. Switch back to Ollama or LM Studio
                whenever you want everything to stay local.
              </div>
            )}
            {providerByMode(settings.mode).cloud && (
              <p className="muted tiny">
                Models: <b>{providerByMode(settings.mode).knownModels.join(', ')}</b>. Document parsing uses the
                same extractor as the local models.
                {settings.mode === 'grok'
                  ? ' Grok is asked to answer directly, so a development parse does not wait on a long chain of thought.'
                  : ' Both are OpenAI-compatible, so everything the app does with the local models works the same way.'}
              </p>
            )}
          </section>

          <section className="settings-panel">
            <h5>Translation</h5>
            <ul className="settings-list">
              <li>
                <span>Auto-translate Tagalog uploads</span>
                <button
                  className={`tiny toggle ${autoTranslateTagalog ? 'on' : ''}`}
                  onClick={() => onAutoTranslateChange(!autoTranslateTagalog)}
                  aria-pressed={autoTranslateTagalog}
                >
                  {autoTranslateTagalog ? 'On' : 'Off'}
                </button>
              </li>
              <li>
                <span>Reader translation</span>
                <b>{parserStatusName(settings.mode, settings.model)} → English</b>
              </li>
              <li><span>Target language</span><b>English</b></li>
            </ul>
            <p className="muted tiny">
              The Reader can translate any document to English. When auto-translate is on, Tagalog documents
              are translated in the background after upload. Original text is always kept.
            </p>
          </section>

          <section className="settings-panel">
            <h5>Workspace checklist</h5>
            <ul className="settings-list">
              <li><span>Extract / OCR</span><b>Available</b></li>
              <li><span>Timeline &amp; analysis</span><b>Available</b></li>
              <li><span>Intelligence Wiki</span><b>Available</b></li>
              <li><span>Forensic Canvas</span><b>Available</b></li>
              <li><span>Case Logic</span><b>Available</b></li>
              <li><span>Connections</span><b>Available</b></li>
              <li><span>Web Research</span><b>Opt-in online</b></li>
              <li><span>Interrogate</span><b>Available</b></li>
              <li><span>Locations</span><b>Offline map, opt-in geocoding</b></li>
              <li><span>Marketplace / bounties</span><b>Available</b></li>
            </ul>
            <p className="muted tiny">
              The full description of every one of these — and everything inside them — is in “Everything this app does”
              at the bottom of this tab.
            </p>
          </section>

          <section className="settings-panel">
            <h5>Appearance</h5>
            <div className="row">
              <button
                className={`btn tiny ${theme === 'paper' ? '' : 'ghost'}`}
                onClick={() => onThemeChange('paper')}
              >
                Paper
              </button>
              <button
                className={`btn tiny ${theme === 'ink' ? '' : 'ghost'}`}
                onClick={() => onThemeChange('ink')}
              >
                Ink
              </button>
            </div>
            <p className="muted tiny">
              Paper is a warm editorial theme; Ink is a cooler, blue-toned light theme. Both stay
              high-contrast and print-friendly.
            </p>
          </section>

          <section className="settings-panel">
            <h5>Workflow &amp; tabs</h5>
            <details>
              <summary>Cheat sheet</summary>
              <ul className="settings-list">
                <li><span>Upload / OCR</span><b>Extract → review → annotate</b></li>
                <li><span>Reader</span><b>Case fields, facts, signals, notes, Ask, translation</b></li>
                <li><span>Analytics / Library</span><b>Counts, verdict matrix, filtered list, CSV export</b></li>
                <li><span>Investigate</span><b>Wiki profiles → Canvas graph → Case Logic → Connections</b></li>
                <li><span>Who is who</span><b>Connections → pyramid for rank, matrix for who meets whom</b></li>
                <li><span>Research / places</span><b>Opt-in web and geocoding; places map offline first</b></li>
                <li><span>Backup</span><b>Settings → Backup vault → keep the JSON outside the browser</b></li>
              </ul>
            </details>
            <p className="muted tiny">
              Keep this app in one tab while editing. Multiple tabs share IndexedDB, and last-write-wins
              can overwrite a concurrent change. Export or restore from the buttons above.
            </p>
          </section>
        </div>

        <section className="settings-panel danger-zone">
          <h5>Danger zone</h5>
          <p className="muted tiny">
            Clearing all data removes documents and the project from this browser. This cannot be undone.
          </p>
          {confirmClear ? (
            <div className="row">
              <button
                className="btn small danger"
                onClick={() => {
                  onClearAll()
                  setMessage('Vault and project cleared.')
                  setConfirmClear(false)
                }}
              >
                Yes, delete everything
              </button>
              <button className="btn small ghost" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </div>
          ) : (
            // An inline confirm, because window.confirm is suppressed inside phone webviews and
            // would make this button look broken.
            <button className="btn small danger" onClick={() => setConfirmClear(true)}>
              Clear all data
            </button>
          )}
        </section>

        <section className="settings-panel">
          <h5>Privacy &amp; data notes</h5>
          <ul className="settings-list">
            <li><span>Uploads</span><b>None</b></li>
            <li><span>Account</span><b>None</b></li>
            <li>
              <span>Cloud</span>
              <b>
                {providerByMode(settings.mode).cloud
                  ? `${providerByMode(settings.mode).name} — on, because you chose it`
                  : 'None in use'}
              </b>
            </li>
            <li><span>OCR</span><b>Local Tesseract</b></li>
            <li>
              <span>AI</span>
              <b>
                {providerByMode(settings.mode).cloud
                  ? `${providerByMode(settings.mode).name} (cloud), text only, opt-in`
                  : `On this machine (${settings.mode === 'openai' ? 'LM Studio' : 'Ollama'})`}
              </b>
            </li>
            <li><span>Place lookup</span><b>Bundled offline list (1,251 places)</b></li>
            <li><span>Research / geocoding</span><b>Explicit opt-in per action</b></li>
          </ul>
        </section>

        <section className="settings-panel workload-panel">
          <h5>
            Workload &amp; what it would cost{' '}
            <span className="muted tiny">
              {usage.parsed} parsed · {fmtTokens(usage.inputTokens)} in · {fmtTokens(usage.outputTokens)} out ·{' '}
              {usage.chunks} model calls
            </span>
          </h5>
          <p className="muted tiny">
            Measured from your own documents, not estimated: each chunk of {CHUNK_CHARS.toLocaleString()} characters is one call,
            plus the prompt, and the output is what the extractor actually produced. Rates are the published figures as
            listed in December 2026 and move often — the point is the ratio between the options.
          </p>
          <ul className="settings-list">
            {costs.map((cost) => (
              <li key={cost.name}>
                <span>
                  <b>{cost.name}</b>
                  <br />
                  <span className="muted tiny">{cost.note}</span>
                </span>
                <b>
                  ${cost.cost.toFixed(2)}
                  <span className="muted tiny"> · ${cost.perDoc.toFixed(3)}/doc</span>
                </b>
              </li>
            ))}
            <li>
              <span>A month at {MONTH_TARGET} documents, same mix</span>
              <b>
                {fmtTokens(month.inputTokens)} in · {fmtTokens(month.outputTokens)} out
              </b>
            </li>
          </ul>
          {usage.heaviest && (
            <p className="muted tiny">
              Longest document here: <b>{usage.heaviest.name}</b> — {usage.heaviest.chunks} calls,{' '}
              {fmtTokens(usage.heaviest.inputTokens)} input tokens. That single file is what makes a burst long enough to
              hit a per-key rate limit, so it is the number to watch when choosing a tier.
            </p>
          )}
        </section>

        <section className="settings-panel feature-inventory">
          <h5>
            Everything this app does{' '}
            <span className="muted tiny">
              {featureCount()} features in {FEATURE_AREAS.length} areas · {offlineFeatureCount()} need no network
            </span>
          </h5>
          <p className="muted tiny">
            The complete list, generated from the same source the code uses, so it cannot drift out of date. “Offline”
            means it works with the connection switched off; “opt-in” means it only reaches out when you ask.
          </p>
          <input
            className="feature-filter"
            value={featureFilter}
            onChange={(e) => setFeatureFilter(e.target.value)}
            placeholder="Filter features (for example: offline, OCR, matrix)"
            aria-label="Filter features"
          />
          {FEATURE_AREAS.map((group) => {
            const needle = featureFilter.trim().toLowerCase()
            const shown = needle
              ? group.features.filter(
                  (feature) =>
                    feature.name.toLowerCase().includes(needle) ||
                    feature.what.toLowerCase().includes(needle) ||
                    group.area.toLowerCase().includes(needle),
                )
              : group.features
            if (shown.length === 0) return null
            return (
              <details key={group.area} className="feature-area" open={Boolean(needle)}>
                <summary>
                  {group.area} <span className="muted tiny">· {shown.length}</span>
                </summary>
                <p className="muted tiny">{group.summary}</p>
                <ul className="settings-list">
                  {shown.map((feature) => (
                    <li key={feature.name}>
                      <span>
                        <b>{feature.name}</b>
                        <br />
                        <span className="muted tiny">{feature.what}</span>
                      </span>
                      <span className={`chip ${feature.needsNetwork === 'no' ? 'verified' : ''}`}>
                        {feature.needsNetwork === 'no' ? 'offline' : 'opt-in'}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )
          })}
          {featureCount() === 0 && <p className="muted tiny">No features to show.</p>}
        </section>
      </div>
    </div>
  )
}