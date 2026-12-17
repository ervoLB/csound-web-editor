/** localStorage wrappers that never throw (private mode, blocked storage, previews). */

export interface Prefs {
  readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T;
  readNumberPref(key: string, fallback: number, min: number, max: number): number;
  hasPref(key: string): boolean;
  writePref(key: string, value: string | number): void;
}

/**
 * Player preferences namespace. The portfolio uses the default `cp`; other hosts
 * (the standalone editor, embeds) can pass their own namespace so two apps on the
 * same origin do not share them.
 */
export function createPrefs(prefix = 'cp'): Prefs {
  const full = (key: string) => `${prefix}:${key}`;
  return {
    readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
      try {
        const value = globalThis.localStorage?.getItem(full(key));
        return value !== null && value !== undefined && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
      } catch {
        return fallback;
      }
    },
    readNumberPref(key: string, fallback: number, min: number, max: number): number {
      try {
        const raw = globalThis.localStorage?.getItem(full(key));
        if (raw === null || raw === undefined || raw.trim() === '') return fallback; // Number(null) would be 0
        const n = Number(raw);
        return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
      } catch {
        return fallback;
      }
    },
    hasPref(key: string): boolean {
      try {
        return globalThis.localStorage?.getItem(full(key)) != null;
      } catch {
        return false;
      }
    },
    writePref(key: string, value: string | number): void {
      try {
        globalThis.localStorage?.setItem(full(key), String(value));
      } catch {
        /* storage unavailable: the preference just isn't remembered */
      }
    },
  };
}

const defaultPrefs = createPrefs('cp');

export function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  return defaultPrefs.readPref(key, allowed, fallback);
}
export function readNumberPref(key: string, fallback: number, min: number, max: number): number {
  return defaultPrefs.readNumberPref(key, fallback, min, max);
}
export function hasPref(key: string): boolean {
  return defaultPrefs.hasPref(key);
}
export function writePref(key: string, value: string | number): void {
  defaultPrefs.writePref(key, value);
}
