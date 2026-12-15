import type {
  WikiRelationship,
  DocTimelineEvent,
  Extraction,
  InformationBit,
  InvestigationPriority,
  LocationPoint,
  ManualSignal,
  ProjectState,
  PoliticalLean,
  VerdictSlant,
} from '../types'

export interface StoredDoc {
  id: string
  name: string
  size: number
  type: string
  lastModified: number
  blob: Blob
  text?: string
  pages?: string[]
  ocr?: boolean
  translatedText?: string
  translatedAt?: string
  translationError?: string
  extraction?: Extraction
  notes?: string[]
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
  // 'reading' and 'analyzing' are kept so a record interrupted mid-read is recognisable on reload.
  status: 'done' | 'error' | 'reading' | 'analyzing'
  error?: string
  createdAt: number
  pendingAi?: boolean
  /** Why the last AI run did not finish, so the status still reads as failed after a reload. */
  aiError?: string
  /** Set when the text was imported from the Research tab. */
  researchSource?: { url: string; label: string; fetchedAt: string }
}

export type VaultDoc = Omit<StoredDoc, 'blob'>

export interface VaultExport {
  app: 'documind-lite'
  version: 1
  exportedAt: string
  docs: VaultDoc[]
  project?: ProjectState
}

const DB_NAME = 'DocuMindLiteVault'
const DB_VERSION = 3
const STORE = 'documents'
const PROJECT_STORE = 'project'
const REVISION_STORE = 'revisions'

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(PROJECT_STORE)) {
        db.createObjectStore(PROJECT_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(REVISION_STORE)) {
        const store = db.createObjectStore(REVISION_STORE, { keyPath: 'id' })
        store.createIndex('profileId', 'profileId', { unique: false })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open local vault'))
  })
  return dbPromise
}

export async function loadStoredDocs(): Promise<StoredDoc[]> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).getAll()
    req.onsuccess = () => {
      resolve((req.result as StoredDoc[]).sort((a, b) => b.createdAt - a.createdAt))
    }
    req.onerror = () => reject(req.error ?? new Error('Could not read vault'))
  })
}

/** Read one stored document (used to protect an existing AI extraction from a downgrade). */
export async function getStoredDoc(id: string): Promise<StoredDoc | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly')
    const req = tx.objectStore(STORE).get(id)
    req.onsuccess = () => resolve((req.result as StoredDoc | undefined) ?? null)
    req.onerror = () => reject(req.error ?? new Error('Could not read document'))
  })
}

export async function saveStoredDoc(doc: StoredDoc): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(doc)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not save document'))
    tx.onabort = () => reject(tx.error ?? new Error('Save aborted'))
  })
}

export async function deleteStoredDoc(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not delete document'))
  })
}

export async function clearStoredDocs(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not clear vault'))
    tx.onabort = () => reject(tx.error ?? new Error('Clear aborted'))
  })
}

export async function loadProject(): Promise<ProjectState | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PROJECT_STORE, 'readonly')
    const req = tx.objectStore(PROJECT_STORE).get('state')
    req.onsuccess = () => resolve((req.result as ProjectState | undefined) ?? null)
    req.onerror = () => reject(req.error ?? new Error('Could not read project'))
  })
}

export async function saveProject(state: ProjectState): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  const record: ProjectState & { id: string } = { id: 'state', ...state, updatedAt: new Date().toISOString() }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(PROJECT_STORE, 'readwrite')
    tx.objectStore(PROJECT_STORE).put(record)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not save project'))
    tx.onabort = () => reject(tx.error ?? new Error('Project save aborted'))
  })
}

export function clearProject(): Promise<void> {
  if (typeof indexedDB === 'undefined') return Promise.resolve()
  return openDB().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const tx = db.transaction(PROJECT_STORE, 'readwrite')
        tx.objectStore(PROJECT_STORE).delete('state')
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error ?? new Error('Could not clear project'))
        tx.onabort = () => reject(tx.error ?? new Error('Project clear aborted'))
      }),
  )
}

/** One saved state of a wiki page, kept so an edit or a bad run can always be undone. */
export interface WikiRevision {
  id: string
  profileId: string
  profileName: string
  at: string
  /** What produced this state: a person editing, the model, a verification, or a restore. */
  source: 'edit' | 'ai' | 'verify' | 'restore'
  bio: string
  keySignals: string[]
  relationships: WikiRelationship[]
  title?: string
  verifiedAt?: string
  bioSource?: 'ai' | 'human'
  /** The model that wrote the bio in this saved state, when one was recorded. */
  bioModel?: string
}

export async function saveRevision(revision: WikiRevision): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(REVISION_STORE, 'readwrite')
    tx.objectStore(REVISION_STORE).put(revision)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not save revision'))
    tx.onabort = () => reject(tx.error ?? new Error('Revision save aborted'))
  })
}

/** Every revision for one page, newest first. */
export async function loadRevisions(profileId: string): Promise<WikiRevision[]> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REVISION_STORE, 'readonly')
    const index = tx.objectStore(REVISION_STORE).index('profileId')
    const req = index.getAll(profileId)
    req.onsuccess = () => {
      resolve((req.result as WikiRevision[]).sort((a, b) => b.at.localeCompare(a.at)))
    }
    req.onerror = () => reject(req.error ?? new Error('Could not read revisions'))
  })
}

export async function deleteRevision(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(REVISION_STORE, 'readwrite')
    tx.objectStore(REVISION_STORE).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not delete revision'))
  })
}

export async function clearRevisions(): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDB()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(REVISION_STORE, 'readwrite')
    tx.objectStore(REVISION_STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Could not clear revisions'))
  })
}

export function storedFromDoc(doc: {
  id: string
  file: File
  text?: string
  pages?: string[]
  ocr?: boolean
  translatedText?: string
  translatedAt?: string
  translationError?: string
  status: 'done' | 'error' | 'reading' | 'analyzing'
  error?: string
  extraction?: Extraction
  notes?: string[]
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
  createdAt: number
  pendingAi?: boolean
  aiError?: string
  researchSource?: { url: string; label: string; fetchedAt: string }
}): StoredDoc {
  return {
    id: doc.id,
    name: doc.file.name,
    size: doc.file.size,
    type: doc.file.type || '',
    lastModified: doc.file.lastModified,
    blob: doc.file,
    text: doc.text,
    pages: doc.pages,
    ocr: doc.ocr,
    translatedText: doc.translatedText,
    translatedAt: doc.translatedAt,
    translationError: doc.translationError,
    extraction: doc.extraction,
    notes: doc.notes,
    signals: doc.signals,
    infoBits: doc.infoBits,
    facts: doc.facts,
    locations: doc.locations,
    priority: doc.priority,
    verdict: doc.verdict,
    bias: doc.bias,
    significance: doc.significance,
    hotWords: doc.hotWords,
    timeline: doc.timeline,
    // The real status is kept, so a tab that closed mid-read leaves a record that says so instead of
    // one that looks finished but has no text.
    status: doc.status,
    error: doc.error,
    createdAt: doc.createdAt,
    pendingAi: doc.pendingAi,
    aiError: doc.aiError,
    researchSource: doc.researchSource,
  }
}

export function docFromFile(stored: StoredDoc) {
  /**
   * A record still marked reading or analyzing is a tab that closed mid-parse. It becomes an error the
   * user can act on, rather than a spinner that never finishes or a document that looks read but is
   * empty. The message says what happened and what to do.
   */
  const interrupted = stored.status === 'reading' || stored.status === 'analyzing'
  return {
    id: stored.id,
    file: new File([stored.blob], stored.name, { type: stored.type, lastModified: stored.lastModified }),
    text: stored.text,
    pages: stored.pages,
    ocr: stored.ocr,
    translatedText: stored.translatedText,
    translatedAt: stored.translatedAt,
    translationError: stored.translationError,
    status: interrupted ? ('error' as const) : stored.status,
    error: interrupted
      ? 'This tab closed before the file finished being read. Drop the file again to read it.'
      : stored.error,
    extraction: stored.extraction,
    notes: stored.notes,
    signals: stored.signals,
    infoBits: stored.infoBits,
    facts: stored.facts,
    locations: stored.locations,
    priority: stored.priority,
    verdict: stored.verdict,
    bias: stored.bias,
    significance: stored.significance,
    hotWords: stored.hotWords,
    timeline: stored.timeline,
    createdAt: stored.createdAt,
    pendingAi: stored.pendingAi,
    aiError: stored.aiError,
    researchSource: stored.researchSource,
  }
}

export function toVaultDoc(stored: StoredDoc): VaultDoc {
  const { blob, ...rest } = stored
  return rest
}

export function vaultDocToStored(doc: VaultDoc): StoredDoc {
  // Defaults keep an older or hand-made export importable: a missing size/lastModified/status used
  // to make the rebuilt record unusable.
  return {
    ...doc,
    size: typeof doc.size === 'number' ? doc.size : (doc.text ?? '').length,
    lastModified: doc.lastModified || Date.now(),
    createdAt: doc.createdAt || Date.now(),
    status: doc.status === 'error' ? 'error' : 'done',
    blob: new Blob([doc.text ?? ''], { type: doc.type || 'text/plain' }),
  }
}

export function parseVaultExport(data: unknown): VaultExport {
  if (!data || typeof data !== 'object') throw new Error('File is not a vault export')
  const candidate = data as Partial<VaultExport>
  if (candidate.app !== 'documind-lite' || candidate.version !== 1 || !Array.isArray(candidate.docs)) {
    throw new Error('Not a DocuMind Lite vault file')
  }
  return candidate as VaultExport
}
