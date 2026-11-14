import { describe, expect, it } from 'vitest';
import { APPROACH, BLANKET_EVERY, COLS, GENTLE_MUL, HOG_HALF, TRAIN_WARN } from './constants.js';
import { Generator, OPENING, START_COL, difficulty, expand, segments } from './gen.js';
import { CELL_PAD, TOY_LEN, isMoving, lampOn, makeRow, moverU, trainEta, type RowSpec } from './rows.js';

function rows(seed: number, upTo: number): RowSpec[] {
  const g = new Generator(seed, 0);
  const out: RowSpec[] = [];
  for (let i = 0; i <= upTo; i++) {
    const r = makeRow();
    g.fill(r, i);
    out.push(r);
  }
  return out;
}

describe('the authored opening (§3)', () => {
  const r = rows(1, 20);

  it('is the same every run', () => {
    const other = rows(987654, 20);
    for (let i = 0; i <= 20; i++) {
      expect(other[i]!.kind).toBe(r[i]!.kind);
      expect(Array.from(other[i]!.cells)).toEqual(Array.from(r[i]!.cells));
      expect(other[i]!.speed).toBe(r[i]!.speed);
    }
  });

  it('puts two berries straight ahead on rows 1–4 and nothing coming before row 5', () => {
    const berries = r.slice(1, 5).flatMap((row) => row.berries.slice(0, row.berryCount));
    expect(berries).toHaveLength(2);
    expect(berries.every((b) => b.col === START_COL)).toBe(true);
    for (let i = 0; i < 5; i++) expect(isMoving(r[i]!.kind)).toBe(false);
    for (let i = 0; i < 5; i++) expect(r[i]!.cells[START_COL]).toBe(0);
  });

  it('starts with one slow lane and wide gaps at row 5', () => {
    const road = r[5]!;
    expect(road.kind).toBe('road');
    expect(road.speed).toBeLessThanOrEqual(1);
    const gap = road.span / road.moverCount - road.movers[0]!.len;
    expect(gap / road.speed).toBeGreaterThan(5); // seconds between cars at any point
  });

  it('introduces one hazard at a time: two-lane road, pond, log river, then a train at row 17', () => {
    expect([r[7]!.kind, r[8]!.kind]).toEqual(['road', 'road']);
    expect([r[10]!.kind, r[11]!.kind]).toEqual(['pond', 'pond']);
    expect(r[13]!.kind).toBe('river');
    expect(r[17]!.kind).toBe('rail');
    expect(OPENING).toHaveLength(21);
  });

  it('rings the first train for two full seconds', () => {
    const rail = r[17]!;
    expect(rail.warn).toBeGreaterThanOrEqual(2);
    // Walk the clock: whenever the nose reaches the approach, the lamp has been on ≥ 2 s.
    let onFor = 0;
    for (let t = 0; t < 40; t += 1 / 60) {
      onFor = lampOn(rail, t) ? onFor + 1 / 60 : 0;
      if (trainEta(rail, t) < 1 / 60 && trainEta(rail, t + 1 / 60) > 1) expect(onFor).toBeGreaterThan(1.98);
    }
  });
});

describe('the generated mat', () => {
  it('is deterministic per seed and different across seeds', () => {
    const a = rows(42, 300).map((r) => `${r.kind}${r.speed.toFixed(3)}`).join();
    const b = rows(42, 300).map((r) => `${r.kind}${r.speed.toFixed(3)}`).join();
    const c = rows(43, 300).map((r) => `${r.kind}${r.speed.toFixed(3)}`).join();
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('lays a blanket every 25 rows and always separates two bands with grass', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const r = rows(seed, 420);
      for (let i = 21; i < r.length; i++) {
        if (i % BLANKET_EVERY === 0) expect(r[i]!.kind).toBe('blanket');
        const a = r[i - 1]!;
        const b = r[i]!;
        if (a.band >= 0 && b.band >= 0) expect(a.band).toBe(b.band);
      }
    }
  });

  it('ramps difficulty from row 20 to 250, then levels off', () => {
    expect(difficulty(20)).toBe(0);
    expect(difficulty(135)).toBeCloseTo(0.5, 5);
    expect(difficulty(250)).toBe(1);
    expect(difficulty(400)).toBe(1);
    const lanes = (from: number, to: number) => {
      let roads = 0;
      let sum = 0;
      for (let seed = 1; seed <= 40; seed++) {
        for (const r of rows(seed, to).slice(from)) {
          if (r.kind === 'road') {
            roads++;
            sum += r.speed;
          }
        }
      }
      return sum / roads;
    };
    expect(lanes(250, 400)).toBeGreaterThan(lanes(21, 80) * 1.4);
  });

  it('keeps bands within the design caps: roads ≤ 5 lanes, rivers ≤ 3', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const r = rows(seed, 420);
      let run = 0;
      for (let i = 21; i < r.length; i++) {
        run = r[i]!.kind === r[i - 1]!.kind && r[i]!.band === r[i - 1]!.band ? run + 1 : 1;
        if (r[i]!.kind === 'road') expect(run).toBeLessThanOrEqual(5);
        if (r[i]!.kind === 'river') expect(run).toBeLessThanOrEqual(3);
      }
    }
  });

  it('never walls a kid in: every stretch you can stand on keeps a way forward', () => {
    const ALL = (1 << COLS) - 1;
    for (let seed = 1; seed <= 300; seed++) {
      const r = rows(seed, 420);
      let reach = ALL;
      let before = ALL;
      let prevKind = 'grass';
      for (let i = 1; i < r.length; i++) {
        const row = r[i]!;
        let open = 0;
        for (let c = 0; c < COLS; c++) {
          if (row.kind === 'pond' ? row.cells[c] === CELL_PAD : row.cells[c] === 0) open |= 1 << c;
        }
        if (row.kind === 'grass' || row.kind === 'blanket' || row.kind === 'pond') {
          const reachIn = prevKind === 'river' ? ALL : prevKind === 'road' || prevKind === 'rail' ? before : reach;
          // Each stretch below must touch an open column here — no dead-end pockets.
          for (const seg of segments(reachIn)) expect(seg & open, `seed ${seed} row ${i}`).not.toBe(0);
          reach = expand(reachIn, open);
          before = reach;
        }
        prevKind = row.kind;
      }
    }
  });

  it('announces every train ≥ 1.6 s ahead, and ≥ 2.4 s under gentle traffic (§7a, §D)', () => {
    for (let seed = 1; seed <= 80; seed++) {
      for (const r of rows(seed, 420)) {
        if (r.kind !== 'rail') continue;
        expect(r.warn).toBeGreaterThanOrEqual(1.6);
        expect(r.warn / GENTLE_MUL).toBeGreaterThanOrEqual(1.6 * 1.5);
        // And the warning lamp really is on that long before the nose reaches the mat.
        const t0 = (r.movers[0]!.offset / r.speed) % (r.span / r.speed);
        void t0;
        const eta = trainEta(r, 0);
        const tArrive = eta;
        expect(lampOn(r, tArrive - TRAIN_WARN * 0.98)).toBe(r.warn >= TRAIN_WARN ? true : lampOn(r, tArrive - r.warn * 0.98));
      }
    }
  });

  it('wraps every lane out of sight behind the toy-box walls', () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const r of rows(seed, 300)) {
        if (!isMoving(r.kind)) continue;
        const maxLen = Math.max(...r.movers.slice(0, r.moverCount).map((m) => m.len));
        expect(r.umin + maxLen).toBeLessThan(-APPROACH - 9);
        expect(r.umin + r.span).toBeGreaterThan(COLS + 11);
        for (let m = 0; m < r.moverCount; m++) expect(moverU(r, m, 0)).toBeGreaterThanOrEqual(r.umin);
      }
    }
  });

  it('only uses toy lengths the renderer models', () => {
    for (const r of rows(5, 300)) {
      if (r.kind !== 'road') continue;
      expect(TOY_LEN).toContain(r.movers[0]!.len as (typeof TOY_LEN)[number]);
      expect(r.movers[0]!.len).toBeGreaterThan(HOG_HALF);
    }
  });
});
