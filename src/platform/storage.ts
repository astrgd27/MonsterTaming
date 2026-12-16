/**
 * Browser save storage. IndexedDB is the primary store (large, async); localStorage is
 * the fallback when IndexedDB is unavailable (some private browsing modes).
 */
export interface SaveStore {
  load(slot: string): Promise<string | null>;
  save(slot: string, data: string): Promise<void>;
  remove(slot: string): Promise<void>;
}

const DB_NAME = "monster-taming";
const STORE = "saves";

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class IndexedDbStore implements SaveStore {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory = indexedDB) {}

  private db(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        const req = this.factory.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return this.dbPromise;
  }

  private async tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.db()).transaction(STORE, mode).objectStore(STORE);
  }

  async load(slot: string): Promise<string | null> {
    const value = await promisify((await this.tx("readonly")).get(slot));
    return typeof value === "string" ? value : null;
  }

  async save(slot: string, data: string): Promise<void> {
    await promisify((await this.tx("readwrite")).put(data, slot));
  }

  async remove(slot: string): Promise<void> {
    await promisify((await this.tx("readwrite")).delete(slot));
  }
}

export class LocalStorageStore implements SaveStore {
  constructor(private readonly storage: Storage = localStorage) {}
  async load(slot: string) {
    return this.storage.getItem(`${DB_NAME}:${slot}`);
  }
  async save(slot: string, data: string) {
    this.storage.setItem(`${DB_NAME}:${slot}`, data);
  }
  async remove(slot: string) {
    this.storage.removeItem(`${DB_NAME}:${slot}`);
  }
}

export function createDefaultStore(): SaveStore {
  if (typeof indexedDB !== "undefined") return new IndexedDbStore();
  return new LocalStorageStore();
}
