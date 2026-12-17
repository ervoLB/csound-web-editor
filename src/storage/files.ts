/**
 * Saved CSD files in browser localStorage. Explicit save/load only: there is no
 * autosave and no version history. Storage failures are reported to the caller.
 */

export interface SavedFile {
  id: string;
  name: string;
  code: string;
  createdAt: number;
  updatedAt: number;
}

export interface FileStore {
  readonly namespace: string;
  readonly key: string;
  list(): SavedFile[];
  get(id: string): SavedFile | undefined;
  save(input: { id?: string; name: string; code: string }): SavedFile;
  remove(id: string): void;
}

interface Envelope {
  version: 1;
  files: SavedFile[];
}

const STORAGE_VERSION = 1;
export const DEFAULT_FILES_NAMESPACE = 'cswe';

export function filesStorageKey(namespace: string): string {
  return `${namespace}:files:v1`;
}

function newId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `file-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isSavedFile(value: unknown): value is SavedFile {
  if (!value || typeof value !== 'object') return false;
  const f = value as Partial<SavedFile>;
  return (
    typeof f.id === 'string' &&
    typeof f.name === 'string' &&
    typeof f.code === 'string' &&
    typeof f.createdAt === 'number' &&
    typeof f.updatedAt === 'number'
  );
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Create a file store for one namespace. Each host app (portfolio, standalone
 * editor, embeds) picks its own namespace so localStorage on a shared origin
 * does not collide.
 */
export function createFileStore(namespace = DEFAULT_FILES_NAMESPACE, storage?: Storage): FileStore {
  const key = filesStorageKey(namespace);

  const read = (): SavedFile[] => {
    const store = resolveStorage(storage);
    if (!store) return [];
    try {
      const raw = store.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as Partial<Envelope> | null;
      if (!parsed || parsed.version !== STORAGE_VERSION || !Array.isArray(parsed.files)) return [];
      return parsed.files.filter(isSavedFile);
    } catch {
      // Corrupt JSON or blocked storage: behave as if nothing was saved.
      return [];
    }
  };

  const write = (files: SavedFile[]): void => {
    const store = resolveStorage(storage);
    if (!store) throw new Error('Browser storage is not available, so the file could not be saved.');
    const envelope: Envelope = { version: STORAGE_VERSION, files };
    try {
      store.setItem(key, JSON.stringify(envelope));
    } catch {
      throw new Error('The browser storage is full or blocked, so the file could not be saved.');
    }
  };

  const sorted = (files: SavedFile[]) => [...files].sort((a, b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name));

  return {
    namespace,
    key,
    list() {
      return sorted(read());
    },
    get(id) {
      return read().find((f) => f.id === id);
    },
    save({ id, name, code }) {
      const cleanName = name.trim();
      if (!cleanName) throw new Error('Enter a file name.');
      const files = read();
      const now = Date.now();
      const duplicate = files.find((f) => f.name === cleanName && f.id !== id);
      if (duplicate) throw new Error(`A saved file named "${cleanName}" already exists.`);
      const existingIndex = id ? files.findIndex((f) => f.id === id) : -1;
      let saved: SavedFile;
      if (existingIndex >= 0) {
        const existing = files[existingIndex];
        saved = { ...existing, name: cleanName, code, updatedAt: now };
        files[existingIndex] = saved;
      } else {
        saved = { id: id || newId(), name: cleanName, code, createdAt: now, updatedAt: now };
        files.push(saved);
      }
      write(files);
      return saved;
    },
    remove(id) {
      const files = read();
      const next = files.filter((f) => f.id !== id);
      if (next.length !== files.length) write(next);
    },
  };
}
