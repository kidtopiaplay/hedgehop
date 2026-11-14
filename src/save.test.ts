import { describe, expect, it } from 'vitest';
import {
  SAVE_KEY,
  SETTINGS_KEY,
  freshSave,
  loadSave,
  loadSettings,
  looksFor,
  migrateSave,
  reachRow,
  storeSettings,
} from './save.js';

class MemStore {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

const throwing = {
  getItem(): string | null {
    throw new Error('SecurityError: sandboxed');
  },
  setItem(): void {
    throw new Error('QuotaExceededError');
  },
};

describe('save', () => {
  it('starts fresh with nothing, garbage, a wrong shape or a version from the future', () => {
    const s = new MemStore();
    expect(loadSave(s)).toEqual(freshSave());
    s.setItem(SAVE_KEY, '{not json');
    expect(loadSave(s)).toEqual(freshSave());
    s.setItem(SAVE_KEY, '["a"]');
    expect(loadSave(s)).toEqual(freshSave());
    s.setItem(SAVE_KEY, JSON.stringify({ version: 99, best: 500 }));
    expect(loadSave(s)).toEqual(freshSave());
  });

  it('migrates version 0 (a bare best) and derives the looks it earned', () => {
    expect(migrateSave({ best: 120 })).toEqual({ version: 1, best: 120, looks: [0, 1, 2], look: -1 });
    expect(migrateSave(60)).toEqual({ version: 1, best: 60, looks: [0, 1], look: -1 });
  });

  it('repairs a save whose looks or worn look disagree with its best', () => {
    const m = migrateSave({ version: 1, best: 30, looks: [0, 1, 2, 3, 4, 5], look: 4 });
    expect(m.looks).toEqual([0]);
    expect(m.look).toBe(-1);
    expect(migrateSave({ version: 1, best: 210, looks: [], look: 4 }).look).toBe(4);
    expect(migrateSave({ version: 1, best: -5.5 }).best).toBe(0);
    expect(migrateSave({ version: 1, best: Number.NaN }).best).toBe(0);
  });

  it('saves the best the moment it is beaten and reports newly unlocked looks', () => {
    const s = new MemStore();
    const save = loadSave(s);
    expect(reachRow(save, 10, s)).toEqual([]);
    expect(JSON.parse(s.getItem(SAVE_KEY)!).best).toBe(10);
    expect(reachRow(save, 25, s)).toEqual([0]);
    expect(reachRow(save, 24, s)).toEqual([]);
    expect(reachRow(save, 301, s)).toEqual([1, 2, 3, 4, 5]);
    expect(loadSave(s)).toEqual({ version: 1, best: 301, looks: [0, 1, 2, 3, 4, 5], look: -1 });
  });

  it('unlocks looks on blankets 25, 50, 100, 150, 200 and 300', () => {
    expect(looksFor(24)).toEqual([]);
    expect(looksFor(25)).toEqual([0]);
    expect(looksFor(299)).toEqual([0, 1, 2, 3, 4]);
    expect(looksFor(300)).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('survives storage that throws (a sandboxed frame) without breaking the game', () => {
    expect(loadSave(throwing)).toEqual(freshSave());
    const save = freshSave();
    expect(() => reachRow(save, 50, throwing)).not.toThrow();
    expect(save.best).toBe(50);
    expect(() => storeSettings(loadSettings(throwing), throwing)).not.toThrow();
  });

  it('round-trips settings and ignores junk fields', () => {
    const s = new MemStore();
    s.setItem(SETTINGS_KEY, JSON.stringify({ muted: true, pad: 'yes', gentle: true }));
    const st = loadSettings(s);
    expect(st).toEqual({ version: 1, muted: true, music: true, pad: false, gentle: true });
    st.pad = true;
    storeSettings(st, s);
    expect(loadSettings(s).pad).toBe(true);
  });
});
