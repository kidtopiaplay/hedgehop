import { describe, expect, it } from 'vitest';
import {
  BACK_LIMIT,
  BAND_SLOW_MUL,
  COLS,
  DT,
  FREEZE_SECONDS,
  GENTLE_MUL,
  GRACE_SECONDS,
  HIT_SHRINK,
  HOG_HALF,
  MAX_CURLS,
  WINDMILL_SECONDS,
} from './constants.js';
import { CELL_PAD, CELL_TREE, clearRow, makeRow, moverU, toyHit, type RowSpec } from './rows.js';
import {
  DOWN,
  EV_BONK,
  EV_BUMP,
  EV_HOP,
  EV_NAP,
  EV_QUEUED,
  EV_REFILL,
  EV_SPLASH,
  LEFT,
  NONE,
  RIGHT,
  UP,
  World,
  newHog,
  stepHog,
  type HogState,
  type View,
} from './world.js';

/** A hand-built mat for rule tests: rows by index, each with its own clock. */
class TestView implements View {
  rows = new Map<number, RowSpec>();
  margin = 0;
  row(i: number): RowSpec {
    let r = this.rows.get(i);
    if (!r) {
      r = makeRow();
      clearRow(r, i, 'grass');
      this.rows.set(i, r);
    }
    return r;
  }
  time(i: number): number {
    return this.row(i).clock;
  }
  /** Advance every moving row by one tick, like World.tick does. */
  tick(h: HogState, input = NONE): number {
    if (h.mode !== 'freeze') for (const r of this.rows.values()) r.clock += DT;
    return stepHog(h, this, input);
  }
  run(h: HogState, ticks: number): number {
    let ev = 0;
    for (let i = 0; i < ticks; i++) ev |= this.tick(h);
    return ev;
  }
}

function road(v: TestView, i: number, speed: number, offsets: number[], len = 1.3): RowSpec {
  const r = v.row(i);
  r.kind = 'road';
  r.dir = 1;
  r.speed = speed;
  r.umin = -20;
  r.span = 100;
  r.moverCount = offsets.length;
  offsets.forEach((o, k) => {
    r.movers[k]!.offset = o;
    r.movers[k]!.len = len;
  });
  return r;
}

function river(v: TestView, i: number, speed: number, dir: 1 | -1, left: number, len = 3): RowSpec {
  const r = v.row(i);
  r.kind = 'river';
  r.dir = dir;
  r.speed = speed;
  r.umin = -20;
  r.span = 100;
  r.moverCount = 1;
  r.movers[0]!.offset = left - r.umin;
  r.movers[0]!.len = len;
  return r;
}

describe('hops', () => {
  it('start on the input tick and land on the ninth (140 ms at 60 Hz)', () => {
    const v = new TestView();
    const h = newHog();
    expect(v.tick(h, UP) & EV_HOP).toBeTruthy();
    expect(h.mode).toBe('hop');
    expect(h.hopT).toBeGreaterThan(0);
    v.run(h, 7);
    expect(h.mode).toBe('hop');
    v.tick(h);
    expect(h.mode).toBe('idle');
    expect(h.row).toBe(1);
    expect(h.furthest).toBe(1);
  });

  it('save one hop mid-air and drop the rest, so mashing never fires you into a road', () => {
    const v = new TestView();
    const h = newHog();
    v.tick(h, UP);
    expect(v.tick(h, UP) & EV_QUEUED).toBeTruthy();
    expect(v.tick(h, UP) & EV_QUEUED).toBe(0);
    v.tick(h, UP);
    v.run(h, 40);
    expect(h.row).toBe(2);
  });

  it('a queued hop fires straight off the landing', () => {
    const v = new TestView();
    const h = newHog();
    v.tick(h, UP);
    v.tick(h, RIGHT);
    v.run(h, 7);
    expect(h.row).toBe(1);
    expect(h.mode).toBe('hop');
    v.run(h, 12);
    expect(h.col).toBe(5);
  });

  it('blocked hops bump and cost nothing: trees, the mat edge, row 0, and 4 rows back', () => {
    const v = new TestView();
    const h = newHog();
    v.row(1).cells[4] = CELL_TREE;
    expect(v.tick(h, UP) & EV_BUMP).toBeTruthy();
    expect(v.tick(h, DOWN) & EV_BUMP).toBeTruthy(); // below row 0
    h.col = 0;
    h.x = 0.5;
    expect(v.tick(h, LEFT) & EV_BUMP).toBeTruthy();
    h.col = COLS - 1;
    h.x = COLS - 0.5;
    expect(v.tick(h, RIGHT) & EV_BUMP).toBeTruthy();
    h.row = 10;
    h.furthest = 10 + BACK_LIMIT - 1;
    v.tick(h, DOWN);
    v.run(h, 9);
    expect(h.row).toBe(9);
    expect(v.tick(h, DOWN) & EV_BUMP).toBeTruthy();
    expect(h.curls).toBe(MAX_CURLS);
    expect(h.mode).toBe('idle');
  });
});

describe('hit boxes', () => {
  it('are 12% smaller than the toy looks, never larger', () => {
    const v = new TestView();
    const r = road(v, 1, 0, [0 - -20]); // a 1.3-long car with its left edge at x = 0
    const len = 1.3;
    const inset = (len * HIT_SHRINK) / 2;
    // Just outside the shrunk box: no hit, even though the painted car overlaps.
    expect(toyHit(r, len - inset + HOG_HALF + 0.001, 0)).toBe(false);
    expect(toyHit(r, len + HOG_HALF - 0.01, 0)).toBe(false);
    expect(toyHit(r, len - inset + HOG_HALF - 0.01, 0)).toBe(true);
    expect(toyHit(r, inset - HOG_HALF - 0.001, 0)).toBe(false);
  });
});

describe('oopses', () => {
  it('a bonk freezes the world 0.2 s, costs one curl-up, and returns you to the verge with grace', () => {
    const v = new TestView();
    const h = newHog();
    road(v, 1, 1, [4.0 - -20]); // car covering x ∈ [4, 5.3] — right where we land
    v.tick(h, UP);
    let ev = 0;
    for (let i = 0; i < 9 && !(ev & EV_BONK); i++) ev |= v.tick(h);
    expect(ev & EV_BONK).toBeTruthy();
    expect(h.curls).toBe(MAX_CURLS - 1);
    expect(h.mode).toBe('freeze');
    const clock = v.row(1).clock;
    v.run(h, Math.round(FREEZE_SECONDS / DT) - 1);
    expect(v.row(1).clock).toBe(clock); // the world held still
    v.run(h, 2);
    expect(h.mode).toBe('bonk');
    v.run(h, 200);
    expect(h.mode).toBe('idle');
    expect(h.row).toBe(0);
    expect(h.col).toBe(4);
    expect(h.grace).toBeGreaterThan(GRACE_SECONDS - 3);
  });

  it('a splash into a pond costs one curl-up; a pad is safe', () => {
    const v = new TestView();
    const h = newHog();
    const p = v.row(1);
    p.kind = 'pond';
    p.cells[3] = CELL_PAD;
    v.tick(h, UP);
    const ev = v.run(h, 9);
    expect(ev & EV_SPLASH).toBeTruthy();
    expect(h.curls).toBe(MAX_CURLS - 1);
    v.run(h, 200);
    expect(h.row).toBe(0);
    h.col = 3;
    h.x = 3.5;
    v.tick(h, UP);
    expect(v.run(h, 9) & EV_SPLASH).toBe(0);
    expect(h.row).toBe(1);
  });

  it('the third oops ends the run in a nap', () => {
    const v = new TestView();
    const h = newHog();
    v.row(1).kind = 'pond';
    let ev = 0;
    for (let k = 0; k < 3; k++) {
      v.tick(h, UP);
      ev |= v.run(h, 200);
    }
    expect(h.curls).toBe(0);
    expect(ev & EV_NAP).toBeTruthy();
    expect(h.mode).toBe('nap');
    expect(v.tick(h, UP)).toBe(0);
  });
});

describe('logs', () => {
  it('carry the hedgehog at the log speed, and sideways hops stay aboard', () => {
    const v = new TestView();
    const h = newHog();
    river(v, 1, 1, 1, 3.0, 3); // log over x ∈ [3, 6]
    v.tick(h, UP);
    v.run(h, 8);
    expect(h.log).toBe(0);
    const x0 = h.x;
    v.run(h, 30);
    expect(h.x - x0).toBeCloseTo(30 * DT, 6);
    const slot = h.slot;
    v.tick(h, LEFT);
    v.run(h, 9);
    expect(h.log).toBe(0);
    expect(h.slot).toBe(slot - 1);
    expect(h.mode).toBe('idle');
  });

  it('a log at the mat edge windmills you 0.4 s, then plops', () => {
    const v = new TestView();
    const h = newHog();
    river(v, 1, 3, 1, 3.0, 3);
    v.tick(h, UP);
    v.run(h, 8);
    let ev = 0;
    let beyond = -1;
    for (let i = 0; i < 300 && !(ev & EV_SPLASH); i++) {
      ev |= v.tick(h);
      if (beyond < 0 && h.x > COLS) beyond = i;
    }
    expect(ev & EV_SPLASH).toBeTruthy();
    expect(h.curls).toBe(MAX_CURLS - 1);
    // The plop comes WINDMILL_SECONDS after the edge, give or take a tick.
    expect(h.oopsX).toBeGreaterThan(COLS + WINDMILL_SECONDS * 3 - 0.1);
  });

  it('missing the log is a splash', () => {
    const v = new TestView();
    const h = newHog();
    river(v, 1, 0, 1, 7, 2);
    v.tick(h, UP);
    expect(v.run(h, 9) & EV_SPLASH).toBeTruthy();
  });
});

describe('berries', () => {
  it('every 10 return a curl-up; with all three, the spines hold nine', () => {
    const v = new TestView();
    const h = newHog();
    h.curls = 2;
    let ev = 0;
    for (let i = 1; i <= 10; i++) {
      const r = v.row(i);
      r.berryCount = 1;
      r.berries[0]!.col = 4;
      r.berries[0]!.mover = -1;
      r.berries[0]!.taken = false;
    }
    for (let i = 0; i < 10; i++) {
      v.tick(h, UP);
      ev |= v.run(h, 9);
    }
    expect(h.berries).toBe(10);
    expect(ev & EV_REFILL).toBeTruthy();
    expect(h.curls).toBe(3);
    expect(h.meter).toBe(0);
    for (let i = 11; i <= 22; i++) {
      const r = v.row(i);
      r.berryCount = 1;
      r.berries[0]!.col = 4;
      r.berries[0]!.taken = false;
      v.tick(h, UP);
      v.run(h, 9);
    }
    expect(h.berries).toBe(22);
    expect(h.curls).toBe(3);
    expect(h.meter).toBe(9);
  });
});

describe('world clocks', () => {
  it('gentle traffic runs lanes at 70%; a band with two oopses slows 15% until you pass it', () => {
    const w = new World(3);
    const gentle = new World(3, { gentle: true });
    for (let i = 0; i < 60; i++) {
      w.tick();
      gentle.tick();
    }
    expect(gentle.row(5).clock / w.row(5).clock).toBeCloseTo(GENTLE_MUL, 6);

    // Two splashes in the opening pond (band of rows 10–11) slow it.
    const h = w.hog;
    h.row = 9;
    h.furthest = 9;
    h.safeRow = 9;
    h.safeCol = 0;
    h.col = 0; // row 10 has no pad at column 0
    h.x = 0.5;
    for (let k = 0; k < 2; k++) {
      w.tick(UP);
      for (let i = 0; i < 200; i++) w.tick();
    }
    expect(w.slowBand).toBe(w.row(10).band);
    expect(w.rate(w.row(10))).toBeCloseTo(BAND_SLOW_MUL, 6);
    expect(w.rate(w.row(13))).toBe(1);
  });

  it('positions are a pure function of the clock', () => {
    const w = new World(11);
    const r = w.row(5);
    const a = moverU(r, 0, 3.25);
    for (let i = 0; i < 500; i++) w.tick();
    expect(moverU(r, 0, 3.25)).toBe(a);
  });
});
