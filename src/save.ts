// Persistence (§5): only the best row, the unlocked looks and settings, in localStorage under
// `hedgehop:*`. Every access is wrapped — a sandboxed frame can throw on the getter itself —
// and an unreadable save starts fresh rather than breaking the game.

import { LOOK_ROWS } from './sim/constants.js';

export const SAVE_KEY = 'hedgehop:save';
export const SETTINGS_KEY = 'hedgehop:settings';
export const SAVE_VERSION = 1;

export interface Save {
  version: 1;
  best: number;
  /** Indices into LOOK_ROWS that are unlocked. */
  looks: number[];
  /** The look being worn, or -1 for none. */
  look: number;
}

export interface Settings {
  version: 1;
  muted: boolean;
  music: boolean;
  pad: boolean;
  gentle: boolean;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function freshSave(): Save {
  return { version: 1, best: 0, looks: [], look: -1 };
}

export function freshSettings(): Settings {
  return { version: 1, muted: false, music: true, pad: false, gentle: false };
}

function storage(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readJson(store: Store | null, key: string): unknown {
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

function writeJson(store: Store | null, key: string, value: unknown): void {
  if (!store) return;
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or a sandbox: the game plays on without remembering.
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Looks every best row has earned, so a save can never hold less than its best implies. */
export function looksFor(best: number): number[] {
  const out: number[] = [];
  LOOK_ROWS.forEach((row, i) => {
    if (best >= row) out.push(i);
  });
  return out;
}

/**
 * Read any save shape this game has ever written. Version 0 was a bare `{ best }` (and a bare
 * number is accepted too); anything newer than we know, or unreadable, starts fresh.
 */
export function migrateSave(data: unknown): Save {
  let best = 0;
  let look = -1;
  if (typeof data === 'number') {
    best = data;
  } else if (isRecord(data)) {
    const version = typeof data.version === 'number' ? data.version : 0;
    if (version > SAVE_VERSION) return freshSave();
    best = typeof data.best === 'number' ? data.best : 0;
    if (typeof data.look === 'number') look = data.look;
  } else {
    return freshSave();
  }
  best = Number.isFinite(best) ? Math.max(0, Math.floor(best)) : 0;
  // Looks are derived from the best: distance is the only key (§A).
  const looks = looksFor(best);
  if (!Number.isInteger(look) || !looks.includes(look)) look = -1;
  return { version: 1, best, looks, look };
}

export function migrateSettings(data: unknown): Settings {
  const s = freshSettings();
  if (!isRecord(data)) return s;
  if (typeof data.muted === 'boolean') s.muted = data.muted;
  if (typeof data.music === 'boolean') s.music = data.music;
  if (typeof data.pad === 'boolean') s.pad = data.pad;
  if (typeof data.gentle === 'boolean') s.gentle = data.gentle;
  return s;
}

export function loadSave(store: Store | null = storage()): Save {
  return migrateSave(readJson(store, SAVE_KEY));
}

export function storeSave(save: Save, store: Store | null = storage()): void {
  writeJson(store, SAVE_KEY, save);
}

export function loadSettings(store: Store | null = storage()): Settings {
  return migrateSettings(readJson(store, SETTINGS_KEY));
}

export function storeSettings(settings: Settings, store: Store | null = storage()): void {
  writeJson(store, SETTINGS_KEY, settings);
}

/**
 * Record a row reached. Returns the look indices newly unlocked by it (usually none). The
 * best is saved the moment it is beaten (§5: quitting mid-run loses nothing).
 */
export function reachRow(save: Save, row: number, store: Store | null = storage()): number[] {
  if (row <= save.best) return [];
  const before = save.looks.length;
  save.best = row;
  save.looks = looksFor(row);
  storeSave(save, store);
  return save.looks.slice(before);
}
