
import { DocumentData, CaseLogic, CanvasNode, CanvasLink, BountyQuestion, ForensicWiki, RagChunk, RagVectorChunk, EntityRegistry } from "../types";
import { dedupeEntityRegistry } from "../utils/entityRegistryUtils";

const DB_NAME = "DocuMind_Forensic_Vault_v2";
const DB_VERSION = 4;
const STORE_DOCS = "documents";
const STORE_STATE = "projectState";
const STORE_PDF_FILES = "pdfFiles";
const STORE_RAG_CHUNKS = "ragChunks";
const STORE_LLM_CACHE = "llmCache";
const MIRROR_PREFIX = "nexus_vault_mirror_";
const UNLOAD_BACKUP_KEY = "nexus_unload_backup";
const UNLOAD_BACKUP_MAX_BYTES = 4 * 1024 * 1024; // 4MB to stay under localStorage limits

/** Reject a backup before any store is cleared. */
export function parseVaultBundle(jsonString: string): Record<string, unknown> {
  const bundle = JSON.parse(jsonString);
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new Error('Vault file must be a JSON object');
  }
  const record = bundle as Record<string, unknown>;
  if (record.documents != null && !Array.isArray(record.documents)) {
    throw new Error('Vault documents must be an array');
  }
  return record;
}

export class VaultService {
  private static db: IDBDatabase | null = null;
  private static connectionPromise: Promise<IDBDatabase> | null = null;

  private static async getDB(): Promise<IDBDatabase> {
    if (this.db) {
      try {
        this.db.transaction(STORE_DOCS, 'readonly');
        return this.db;
      } catch (e) {
        this.db = null;
      }
    }

    if (this.connectionPromise) return this.connectionPromise;

    this.connectionPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e: IDBVersionChangeEvent) => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_DOCS)) {
          db.createObjectStore(STORE_DOCS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_STATE)) {
          db.createObjectStore(STORE_STATE);
        }
        if (!db.objectStoreNames.contains(STORE_PDF_FILES)) {
          db.createObjectStore(STORE_PDF_FILES);
        }
        if (!db.objectStoreNames.contains(STORE_RAG_CHUNKS)) {
          db.createObjectStore(STORE_RAG_CHUNKS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_LLM_CACHE)) {
          db.createObjectStore(STORE_LLM_CACHE, { keyPath: "key" });
        }
      };

      request.onsuccess = () => {
        this.db = request.result;
        this.connectionPromise = null;
        resolve(this.db);
      };

      request.onerror = () => {
        this.connectionPromise = null;
        reject(new Error("Vault Registry Handshake Failed"));
      };
    });

    return this.connectionPromise;
  }

  private static async executeTransaction<T>(
    storeNames: string | string[],
    mode: IDBTransactionMode,
    callback: (tx: IDBTransaction) => IDBRequest<T> | void
  ): Promise<T> {
    const db = await this.getDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeNames, mode);
      const request = callback(tx);

      if (request instanceof IDBRequest) {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      } else {
        tx.oncomplete = () => resolve(undefined as any);
      }
      tx.onerror = () => reject(tx.error);
    });
  }

  static async saveDocument(doc: DocumentData): Promise<void> {
    await this.executeTransaction(STORE_DOCS, "readwrite", (tx) => {
      tx.objectStore(STORE_DOCS).put(doc);
    });
  }

  static async saveDocumentsBatch(docs: DocumentData[]): Promise<void> {
    // PROTECTIVE GUARD: Never overwrite if incoming is empty but mirror says we have data
    const mirrorCount = parseInt(localStorage.getItem(`${MIRROR_PREFIX}doc_count`) || '0');
    if (docs.length === 0 && mirrorCount > 0) {
      console.warn("Registry Guard Blocked: Attempted to overwrite populated vault with empty array.");
      return;
    }

    if (docs.length === 0) return;

    await this.executeTransaction(STORE_DOCS, "readwrite", (tx) => {
      const store = tx.objectStore(STORE_DOCS);
      docs.forEach(doc => store.put(doc));
    });
    
    localStorage.setItem(`${MIRROR_PREFIX}doc_count`, docs.length.toString());
  }

  /** Write changed documents and drop removed ids. Unchanged rows stay in IndexedDB. */
  static async saveDocumentChanges(upserts: DocumentData[], deleteIds: string[], totalCount: number): Promise<void> {
    if (deleteIds.length > 0) await this.deleteDocuments(deleteIds);
    if (upserts.length > 0) {
      await this.executeTransaction(STORE_DOCS, "readwrite", (tx) => {
        const store = tx.objectStore(STORE_DOCS);
        upserts.forEach((doc) => store.put(doc));
      });
    }
    localStorage.setItem(`${MIRROR_PREFIX}doc_count`, String(totalCount));
  }

  static async getAllDocuments(): Promise<DocumentData[]> {
    try {
      const docs = await this.executeTransaction(STORE_DOCS, "readonly", (tx) =>
        tx.objectStore(STORE_DOCS).getAll()
      );
      return docs as DocumentData[];
    } catch (e) {
      return [];
    }
  }

  /** Vector RAG chunks for LM Studio context retrieval. */
  static async addRagChunk(chunk: RagVectorChunk): Promise<void> {
    await this.executeTransaction(STORE_RAG_CHUNKS, "readwrite", (tx) =>
      tx.objectStore(STORE_RAG_CHUNKS).put(chunk)
    );
  }

  static async getRagChunks(): Promise<RagVectorChunk[]> {
    try {
      const chunks = await this.executeTransaction(STORE_RAG_CHUNKS, "readonly", (tx) =>
        tx.objectStore(STORE_RAG_CHUNKS).getAll()
      );
      return (chunks ?? []) as RagVectorChunk[];
    } catch {
      return [];
    }
  }

  static async clearRagChunks(): Promise<void> {
    await this.executeTransaction(STORE_RAG_CHUNKS, "readwrite", (tx) =>
      tx.objectStore(STORE_RAG_CHUNKS).clear()
    );
  }

  /** LLM response cache (key = hash(query+context), value = response JSON). */
  static async saveLlmCache(key: string, value: unknown): Promise<void> {
    await this.executeTransaction(STORE_LLM_CACHE, "readwrite", (tx) =>
      tx.objectStore(STORE_LLM_CACHE).put({ key, value })
    );
  }

  static async getLlmCache<T = unknown>(key: string): Promise<T | null> {
    try {
      const row = await this.executeTransaction(STORE_LLM_CACHE, "readonly", (tx) =>
        tx.objectStore(STORE_LLM_CACHE).get(key)
      );
      return row?.value != null ? (row.value as T) : null;
    } catch {
      return null;
    }
  }

  static async saveProjectState(key: string, data: any): Promise<void> {
    // Don't save empty logic/canvas if we already have it in mirror
    if (data && (Array.isArray(data) ? data.length === 0 : !data) && localStorage.getItem(`${MIRROR_PREFIX}${key}`)) {
       return;
    }

    await this.executeTransaction(STORE_STATE, "readwrite", (tx) => {
      tx.objectStore(STORE_STATE).put(data, key);
    });
    localStorage.setItem(`${MIRROR_PREFIX}${key}`, JSON.stringify(data));
  }

  static async getProjectState<T>(key: string): Promise<T | null> {
    try {
      const primaryData = await this.executeTransaction(STORE_STATE, "readonly", (tx) => 
        tx.objectStore(STORE_STATE).get(key)
      );
      if (primaryData !== undefined && primaryData !== null) return primaryData as T;
    } catch (e) {}

    const mirrorData = localStorage.getItem(`${MIRROR_PREFIX}${key}`);
    return mirrorData ? JSON.parse(mirrorData) as T : null;
  }

  static async exportVault(): Promise<string> {
    const docs = await this.getAllDocuments();
    const caseLogic = await this.getProjectState("caseLogic");
    const canvas = await this.getProjectState("canvas");
    const graph = await this.getProjectState("graph");
    const settings = await this.getProjectState("settings");
    const wikis = await this.getProjectState("wikis");
    const bounties = await this.getProjectState("bounties");
    const ragChunks = await this.getProjectState<RagChunk[]>("ragChunks");
    const entityRegistry = await this.getEntityRegistry();
    return JSON.stringify({ documents: docs, caseLogic, canvas, graph, settings, wikis, bounties, ragChunks, entityRegistry });
  }

  static async importVault(jsonString: string): Promise<void> {
    const bundle = parseVaultBundle(jsonString);
    const db = await this.getDB();
    const tx = db.transaction([STORE_DOCS, STORE_STATE], "readwrite");
    const docStore = tx.objectStore(STORE_DOCS);
    const stateStore = tx.objectStore(STORE_STATE);
    
    docStore.clear();
    stateStore.clear();
    
    if (Array.isArray(bundle.documents)) bundle.documents.forEach((d: any) => docStore.put(d));
    if (bundle.caseLogic) stateStore.put(bundle.caseLogic, "caseLogic");
    if (bundle.canvas) stateStore.put(bundle.canvas, "canvas");
    if (bundle.graph) stateStore.put(bundle.graph, "graph");
    if (bundle.settings) stateStore.put(bundle.settings, "settings");
    if (bundle.wikis) stateStore.put(bundle.wikis, "wikis");
    if (bundle.bounties) stateStore.put(bundle.bounties, "bounties");
    if (bundle.ragChunks) stateStore.put(bundle.ragChunks, "ragChunks");
    if (bundle.entityRegistry) {
      const { registry: cleanedRegistry } = dedupeEntityRegistry(bundle.entityRegistry as EntityRegistry);
      stateStore.put(cleanedRegistry, "entityRegistry");
    }

    return new Promise((res) => {
      tx.oncomplete = () => {
        // Hydrate mirror immediately on import
        const docCount = Array.isArray(bundle.documents) ? bundle.documents.length : 0;
        localStorage.setItem(`${MIRROR_PREFIX}doc_count`, docCount.toString());
        try {
          if (typeof window !== 'undefined' && bundle.entityRegistry) {
            window.dispatchEvent(new CustomEvent('nexus-entity-registry-changed'));
          }
        } catch (_) {}
        res();
      };
    });
  }

  static getPersistenceHealth() {
    return {
      primary: !!this.db,
      mirror: Object.keys(localStorage).some(k => k.startsWith(MIRROR_PREFIX))
    };
  }

  /** Save current state to localStorage synchronously on page unload so we can restore after refresh. */
  static saveUnloadBackup(payload: { documents: DocumentData[]; caseLogic?: CaseLogic | null; canvas?: { nodes: any[]; links: any[] } | null; wikis?: ForensicWiki[] | null; bounties?: BountyQuestion[] | null; ragChunks?: RagChunk[] | null; graphSerialized?: unknown }): void {
    try {
      const json = JSON.stringify(payload);
      if (json.length > UNLOAD_BACKUP_MAX_BYTES) return;
      localStorage.setItem(UNLOAD_BACKUP_KEY, json);
    } catch (_) {}
  }

  /** Restore from unload backup if present (e.g. user refreshed before debounced sync wrote to IndexedDB). */
  static getUnloadBackup(): DocumentData[] | null {
    try {
      const raw = localStorage.getItem(UNLOAD_BACKUP_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return Array.isArray(data.documents) ? data.documents : null;
    } catch {
      return null;
    }
  }

  static getUnloadBackupFull(): { documents: DocumentData[]; caseLogic?: CaseLogic; canvas?: { nodes: any[]; links: any[] }; wikis?: ForensicWiki[]; bounties?: BountyQuestion[]; ragChunks?: RagChunk[]; graphSerialized?: unknown } | null {
    try {
      const raw = localStorage.getItem(UNLOAD_BACKUP_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  /** Global entity registry: normalized name -> entity entry. Auto-dedupes on read and persists if repaired. */
  static async getEntityRegistry(): Promise<EntityRegistry> {
    try {
      const reg = await this.getProjectState<EntityRegistry>("entityRegistry");
      const { registry, repaired } = dedupeEntityRegistry(reg);
      if (repaired) {
        await this.saveProjectState("entityRegistry", registry);
      }
      return registry;
    } catch {
      return {};
    }
  }

  static async saveEntityRegistry(registry: EntityRegistry): Promise<void> {
    const { registry: cleaned } = dedupeEntityRegistry(registry);
    await this.saveProjectState("entityRegistry", cleaned);
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('nexus-entity-registry-changed'));
      }
    } catch (_) {}
  }

  static clearUnloadBackup(): void {
    try {
      localStorage.removeItem(UNLOAD_BACKUP_KEY);
    } catch (_) {}
  }

  /** Persist PDF file by doc id so OCR can run after reload without re-upload. Stores as ArrayBuffer for reliable cross-browser persistence. */
  static async savePdfFile(docId: string, file: File): Promise<void> {
    const buffer = await file.arrayBuffer();
    await this.executeTransaction(STORE_PDF_FILES, "readwrite", (tx) => {
      return tx.objectStore(STORE_PDF_FILES).put(buffer, docId);
    });
  }

  /** Retrieve stored PDF for a document. Returns null if not found (e.g. imported doc). */
  static async getPdfFile(docId: string): Promise<Blob | null> {
    try {
      const stored = await this.executeTransaction(STORE_PDF_FILES, "readonly", (tx) =>
        tx.objectStore(STORE_PDF_FILES).get(docId)
      );
      if (stored == null) return null;
      if (stored instanceof Blob) return stored;
      if (stored instanceof ArrayBuffer) return new Blob([stored], { type: "application/pdf" });
      return null;
    } catch {
      return null;
    }
  }

  /** Delete a single document and its stored PDF by id. */
  static async deleteDocument(docId: string): Promise<void> {
    const db = await this.getDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DOCS, STORE_PDF_FILES], "readwrite");
      tx.objectStore(STORE_DOCS).delete(docId);
      tx.objectStore(STORE_PDF_FILES).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /** Delete multiple documents and their stored PDFs by id. */
  static async deleteDocuments(docIds: string[]): Promise<void> {
    if (docIds.length === 0) return;
    const db = await this.getDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_DOCS, STORE_PDF_FILES], "readwrite");
      const docStore = tx.objectStore(STORE_DOCS);
      const pdfStore = tx.objectStore(STORE_PDF_FILES);
      docIds.forEach((id) => {
        docStore.delete(id);
        pdfStore.delete(id);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  /** Clear the entire vault: all documents, project state, and stored PDFs. Resets mirror keys. */
  static async clearVault(): Promise<void> {
    const db = await this.getDB();
    const storeNames = [STORE_DOCS, STORE_STATE, STORE_PDF_FILES];
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeNames, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      storeNames.forEach((name) => tx.objectStore(name).clear());
    });
    Object.keys(localStorage)
      .filter((k) => k.startsWith(MIRROR_PREFIX))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem("nexus_selected_id");
    localStorage.removeItem("nexus_dark_mode");
  }
}
