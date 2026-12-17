import { describe, expect, it } from 'vitest';
import { createFileStore, filesStorageKey } from '../../src/storage/files';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    clear: () => map.clear(),
    key: (index: number) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
}

describe('file store', () => {
  it('saves, lists, updates and removes files', () => {
    const storage = memoryStorage();
    const store = createFileStore('test-ns', storage);
    const first = store.save({ name: 'Synth', code: 'code 1' });
    expect(first.name).toBe('Synth');
    expect(first.id).toBeTruthy();
    expect(store.list().map((f) => f.name)).toEqual(['Synth']);

    const updated = store.save({ id: first.id, name: 'Synth 2', code: 'code 2' });
    expect(updated.id).toBe(first.id);
    expect(updated.createdAt).toBe(first.createdAt);
    expect(updated.code).toBe('code 2');
    expect(store.list()).toHaveLength(1);
    expect(store.get(first.id)?.name).toBe('Synth 2');

    const second = store.save({ name: 'Other', code: 'code 3' });
    expect(store.list()).toHaveLength(2);
    store.remove(second.id);
    expect(store.list().map((f) => f.id)).toEqual([first.id]);
  });

  it('rejects duplicate file names and allows updating the same file', () => {
    const storage = memoryStorage();
    const store = createFileStore('dupes', storage);
    const first = store.save({ name: 'dup.csd', code: 'one' });
    expect(() => store.save({ name: 'dup.csd', code: 'two' })).toThrow(/already exists/i);
    const updated = store.save({ id: first.id, name: 'dup.csd', code: 'three' });
    expect(updated.id).toBe(first.id);
    expect(store.list()).toHaveLength(1);
    expect(store.get(first.id)?.code).toBe('three');
  });

  it('uses a versioned key inside its own namespace', () => {
    const storage = memoryStorage();
    const store = createFileStore('embed-a', storage);
    store.save({ name: 'A', code: 'x' });
    expect(storage.getItem(filesStorageKey('embed-a'))).toContain('"version":1');
    expect(createFileStore('embed-b', storage).list()).toEqual([]);
  });

  it('rejects blank names and ignores corrupt stored JSON', () => {
    const storage = memoryStorage();
    const store = createFileStore('test-corrupt', storage);
    expect(() => store.save({ name: '   ', code: 'x' })).toThrow(/file name/i);
    storage.setItem(store.key, '{not json');
    expect(store.list()).toEqual([]);
    storage.setItem(store.key, JSON.stringify({ version: 99, files: [{ id: 'x' }] }));
    expect(store.list()).toEqual([]);
  });

  it('reports write failures', () => {
    const failing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    } as unknown as Storage;
    const store = createFileStore('failing', failing);
    expect(() => store.save({ name: 'x', code: 'y' })).toThrow(/full or blocked/i);
  });
});
