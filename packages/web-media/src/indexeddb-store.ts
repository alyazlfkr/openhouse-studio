import type {
  BrandKit,
  ProjectState,
  ProjectSummary,
  VoiceSynthesisResult,
} from "@revs/shared-types";

export const REVS_INDEXEDDB_NAME = "revs-studio-db" as const;
export const REVS_INDEXEDDB_VERSION = 2 as const;

const STORE_PROJECTS = "projects";
const STORE_BRAND_KITS = "brandKits";
const STORE_TTS_CACHE = "ttsCache";
const STORE_MEDIA_BLOBS = "mediaBlobs";

export interface BrowserProjectStoreOptions {
  dbName?: string;
  forceMemory?: boolean;
}

interface TtsCacheRecord {
  cacheKey: string;
  result: VoiceSynthesisResult;
  cachedAt: string;
}

interface MediaBlobRecord {
  key: string;
  blob: Blob;
  storedAt: string;
}

function toProjectSummary(project: ProjectState): ProjectSummary {
  return {
    id: project.id,
    name: project.name,
    projectKind: project.projectKind,
    locale: project.locale,
    updatedAt: project.updatedAt,
    revision: project.revision,
  };
}

function cloneValue<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Pure client-side persistence store backed by browser `IndexedDB` (`revs-studio-db`)
 * storing `ProjectState[]`, saved `BrandKit[]`, and content-addressed TTS synthesis cache.
 * Automatically falls back to an isolated in-memory Map store when `indexedDB` is unavailable
 * (e.g. Vitest/Node or private-mode restrictions).
 */
export class BrowserProjectStore {
  private readonly dbName: string;
  private useIndexedDb: boolean;
  private dbPromise: Promise<IDBDatabase> | null = null;

  // In-memory fallback stores
  private readonly memProjects = new Map<string, ProjectState>();
  private readonly memBrandKits = new Map<string, BrandKit>();
  private readonly memTtsCache = new Map<string, TtsCacheRecord>();
  private readonly memMediaBlobs = new Map<string, Blob>();

  constructor(options?: BrowserProjectStoreOptions) {
    this.dbName = options?.dbName ?? REVS_INDEXEDDB_NAME;
    this.useIndexedDb =
      !options?.forceMemory &&
      typeof globalThis.indexedDB !== "undefined" &&
      typeof globalThis.indexedDB.open === "function";
  }

  get storageMode(): "indexeddb" | "memory" {
    return this.useIndexedDb ? "indexeddb" : "memory";
  }

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    const promise = new Promise<IDBDatabase>((resolve, reject) => {
      let request: IDBOpenDBRequest;
      try {
        request = globalThis.indexedDB.open(this.dbName, REVS_INDEXEDDB_VERSION);
      } catch (err) {
        this.dbPromise = null;
        this.useIndexedDb = false;
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      let settled = false;
      const failOpen = (err: Error) => {
        if (settled) return;
        settled = true;
        this.dbPromise = null;
        this.useIndexedDb = false;
        reject(err);
      };

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_BRAND_KITS)) {
          db.createObjectStore(STORE_BRAND_KITS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(STORE_TTS_CACHE)) {
          db.createObjectStore(STORE_TTS_CACHE, { keyPath: "cacheKey" });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA_BLOBS)) {
          db.createObjectStore(STORE_MEDIA_BLOBS, { keyPath: "key" });
        }
      };

      request.onblocked = () => {
        failOpen(new Error("IndexedDB upgrade blocked by another open tab or connection."));
      };

      request.onsuccess = () => {
        if (settled) {
          try {
            request.result.close();
          } catch {
            // Ignore close errors
          }
          return;
        }
        settled = true;
        const db = request.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Ignore close errors
          }
          this.dbPromise = null;
        };
        db.onclose = () => {
          this.dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        failOpen(request.error ?? new Error("Failed to open IndexedDB"));
      };
    });

    this.dbPromise = promise;
    return promise;
  }

  private async tryOpenDb(): Promise<IDBDatabase | null> {
    if (!this.useIndexedDb) {
      return null;
    }
    try {
      return await this.openDb();
    } catch {
      this.dbPromise = null;
      this.useIndexedDb = false;
      return null;
    }
  }

  private runTxWithDb<T>(
    db: IDBDatabase,
    storeName: string,
    mode: IDBTransactionMode,
    executor: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let requestResult!: T;

      const finishResolve = (value: T) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const finishReject = (err: unknown) => {
        if (settled) return;
        settled = true;
        reject(err instanceof Error ? err : new Error(String(err)));
      };

      let tx: IDBTransaction;
      let req: IDBRequest<T>;
      try {
        tx = db.transaction(storeName, mode);
        const store = tx.objectStore(storeName);
        req = executor(store);
      } catch (err) {
        finishReject(err);
        return;
      }

      if (mode === "readwrite") {
        // Settle readwrite transactions strictly on tx lifecycle so commit-time
        // errors (such as QuotaExceededError) are surfaced rather than dropped.
        req.onsuccess = () => {
          requestResult = req.result;
        };
        req.onerror = () => {
          finishReject(
            tx.error ?? req.error ?? new Error(`IndexedDB request failed on ${storeName}`),
          );
        };
        tx.oncomplete = () => finishResolve(requestResult);
        tx.onerror = () => {
          finishReject(
            tx.error ?? req.error ?? new Error(`IndexedDB transaction failed on ${storeName}`),
          );
        };
        tx.onabort = () => {
          finishReject(
            tx.error ?? req.error ?? new Error(`IndexedDB transaction aborted on ${storeName}`),
          );
        };
      } else {
        req.onsuccess = () => finishResolve(req.result);
        req.onerror = () => {
          finishReject(
            req.error ?? tx.error ?? new Error(`IndexedDB request failed on ${storeName}`),
          );
        };
        tx.onerror = () => {
          finishReject(
            tx.error ?? req.error ?? new Error(`IndexedDB transaction failed on ${storeName}`),
          );
        };
        tx.onabort = () => {
          finishReject(
            tx.error ?? req.error ?? new Error(`IndexedDB transaction aborted on ${storeName}`),
          );
        };
      }
    });
  }

  async listProjects(): Promise<ProjectSummary[]> {
    const all = await this.listProjectStates();
    return all
      .map(toProjectSummary)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async listProjectStates(): Promise<ProjectState[]> {
    const db = await this.tryOpenDb();
    if (!db) {
      return Array.from(this.memProjects.values())
        .map(cloneValue)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    const items = await this.runTxWithDb<ProjectState[]>(db, STORE_PROJECTS, "readonly", (store) =>
      store.getAll(),
    );
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async loadProject(projectId: string): Promise<ProjectState | null> {
    const db = await this.tryOpenDb();
    if (!db) {
      const found = this.memProjects.get(projectId);
      return found ? cloneValue(found) : null;
    }
    const found = await this.runTxWithDb<ProjectState | undefined>(
      db,
      STORE_PROJECTS,
      "readonly",
      (store) => store.get(projectId),
    );
    return found ?? null;
  }

  async saveProject(project: ProjectState): Promise<{ revision: number; updatedAt: string }> {
    const existing = await this.loadProject(project.id);
    const nextRevision = Math.max(project.revision, existing?.revision ?? 0) + 1;
    const updatedAt = new Date().toISOString();
    const record: ProjectState = {
      ...cloneValue(project),
      revision: nextRevision,
      updatedAt,
    };

    const db = await this.tryOpenDb();
    if (!db) {
      this.memProjects.set(record.id, record);
      return { revision: nextRevision, updatedAt };
    }

    await this.runTxWithDb(db, STORE_PROJECTS, "readwrite", (store) => store.put(record));
    return { revision: nextRevision, updatedAt };
  }

  async deleteProject(projectId: string): Promise<{ deleted: boolean }> {
    const db = await this.tryOpenDb();
    if (!db) {
      const deleted = this.memProjects.delete(projectId);
      return { deleted };
    }
    const existing = await this.loadProject(projectId);
    if (!existing) {
      return { deleted: false };
    }
    await this.runTxWithDb(db, STORE_PROJECTS, "readwrite", (store) => store.delete(projectId));
    return { deleted: true };
  }

  async listBrandKits(): Promise<BrandKit[]> {
    const db = await this.tryOpenDb();
    if (!db) {
      return Array.from(this.memBrandKits.values()).map(cloneValue);
    }
    return this.runTxWithDb<BrandKit[]>(db, STORE_BRAND_KITS, "readonly", (store) =>
      store.getAll(),
    );
  }

  async saveBrandKit(brandKit: BrandKit): Promise<BrandKit> {
    const copy = cloneValue(brandKit);
    const db = await this.tryOpenDb();
    if (!db) {
      this.memBrandKits.set(copy.id, copy);
      return cloneValue(copy);
    }
    await this.runTxWithDb(db, STORE_BRAND_KITS, "readwrite", (store) => store.put(copy));
    return copy;
  }

  async deleteBrandKit(brandKitId: string): Promise<{ deleted: boolean }> {
    const db = await this.tryOpenDb();
    if (!db) {
      return { deleted: this.memBrandKits.delete(brandKitId) };
    }
    const kits = await this.listBrandKits();
    if (!kits.some((k) => k.id === brandKitId)) {
      return { deleted: false };
    }
    await this.runTxWithDb(db, STORE_BRAND_KITS, "readwrite", (store) =>
      store.delete(brandKitId),
    );
    return { deleted: true };
  }

  async getCachedTts(cacheKey: string): Promise<VoiceSynthesisResult | null> {
    const db = await this.tryOpenDb();
    if (!db) {
      const found = this.memTtsCache.get(cacheKey);
      return found ? cloneValue(found.result) : null;
    }
    const found = await this.runTxWithDb<TtsCacheRecord | undefined>(
      db,
      STORE_TTS_CACHE,
      "readonly",
      (store) => store.get(cacheKey),
    );
    return found?.result ?? null;
  }

  async setCachedTts(cacheKey: string, result: VoiceSynthesisResult): Promise<void> {
    const record: TtsCacheRecord = {
      cacheKey,
      result: cloneValue(result),
      cachedAt: new Date().toISOString(),
    };
    const db = await this.tryOpenDb();
    if (!db) {
      this.memTtsCache.set(cacheKey, record);
      return;
    }
    await this.runTxWithDb(db, STORE_TTS_CACHE, "readwrite", (store) => store.put(record));
  }

  async putMediaBlob(key: string, blob: Blob): Promise<void> {
    const db = await this.tryOpenDb();
    if (!db) {
      this.memMediaBlobs.set(key, blob);
      return;
    }
    const record: MediaBlobRecord = {
      key,
      blob,
      storedAt: new Date().toISOString(),
    };
    await this.runTxWithDb(db, STORE_MEDIA_BLOBS, "readwrite", (store) => store.put(record));
  }

  async getMediaBlob(key: string): Promise<Blob | null> {
    const db = await this.tryOpenDb();
    if (!db) {
      return this.memMediaBlobs.get(key) ?? null;
    }
    const found = await this.runTxWithDb<MediaBlobRecord | undefined>(
      db,
      STORE_MEDIA_BLOBS,
      "readonly",
      (store) => store.get(key),
    );
    return found?.blob ?? null;
  }

  async deleteMediaBlob(key: string): Promise<void> {
    const db = await this.tryOpenDb();
    if (!db) {
      this.memMediaBlobs.delete(key);
      return;
    }
    await this.runTxWithDb(db, STORE_MEDIA_BLOBS, "readwrite", (store) => store.delete(key));
  }

  async clearAll(): Promise<void> {
    const db = await this.tryOpenDb();
    if (!db) {
      this.memProjects.clear();
      this.memBrandKits.clear();
      this.memTtsCache.clear();
      this.memMediaBlobs.clear();
      return;
    }
    await Promise.all([
      this.runTxWithDb(db, STORE_PROJECTS, "readwrite", (store) => store.clear()),
      this.runTxWithDb(db, STORE_BRAND_KITS, "readwrite", (store) => store.clear()),
      this.runTxWithDb(db, STORE_TTS_CACHE, "readwrite", (store) => store.clear()),
      this.runTxWithDb(db, STORE_MEDIA_BLOBS, "readwrite", (store) => store.clear()),
    ]);
  }
}
