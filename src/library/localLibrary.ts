/**
 * Patches kept in the browser (IndexedDB), independent of the pedal's 100 memories.
 */
export interface LibraryEntry {
  id: string;
  name: string;
  device: string;
  savedAt: string;
  /** 8-bit patch data. */
  data: Uint8Array;
  /** e.g. "auto-backup before restore" */
  note?: string;
}

const DB_NAME = 'zoom-stomp-editor';
const STORE = 'library';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE))
        req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listLibrary(): Promise<LibraryEntry[]> {
  const all = await tx<LibraryEntry[]>('readonly', (s) => s.getAll() as IDBRequest<LibraryEntry[]>);
  return all.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function saveToLibrary(entry: Omit<LibraryEntry, 'id' | 'savedAt'>): Promise<LibraryEntry> {
  const full: LibraryEntry = {
    ...entry,
    id: newId(),
    savedAt: new Date().toISOString(),
    data: entry.data.slice(),
  };
  await tx('readwrite', (s) => s.put(full));
  return full;
}

export async function deleteFromLibrary(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id));
}
