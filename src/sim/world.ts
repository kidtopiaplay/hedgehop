// The world: a ring of rows, their clocks, and one hedgehog. No DOM (§12).
//
// `stepHog` is the whole rule book for the hedgehog, written as a function of (state, view,
// input) so the autoplayer can run the very same rules forward on a copy — the crossability
// proof then tests the game, not a model of it.

import {
  BACK_LIMIT,
  BAND_SLOW_MUL,
  BERRIES_PER_CURL,
  BONK_SECONDS,
  COLS,
  DT,
  FREEZE_SECONDS,
  GENTLE_MUL,
  GRACE_SECONDS,
  HOP_RATE,
  MAX_CURLS,
  RING,
  ROWS_AHEAD,
  ROWS_BEHIND,
  SPLASH_SECONDS,
  WINDMILL_SECONDS,
} from './constants.js';
import { Generator, START_COL } from './gen.js';
import {
  CELL_PAD,
  isSafeGround,
  logAt,
  makeRow,
  moverU,
  slotX,
  toU,
  toyHit,
  type RowSpec,
} from './rows.js';

export const UP = 0;
export const DOWN = 1;
export const LEFT = 2;
export const RIGHT = 3;
export const NONE = -1;

export type HogMode = 'idle' | 'hop' | 'freeze' | 'bonk' | 'splash' | 'nap';

// Event bits returned by stepHog / collected per tick by World.
export const EV_HOP = 1;
export const EV_BUMP = 2;
export const EV_LAND = 4;
export const EV_ADVANCE = 8;
export const EV_BERRY = 16;
export const EV_REFILL = 32;
export const EV_BONK = 64;
export const EV_SPLASH = 128;
export const EV_RECOVER = 256;
export const EV_NAP = 512;
export const EV_WINDMILL = 1024;
export const EV_QUEUED = 2048;
export const EV_OOPS = EV_BONK | EV_SPLASH;

export interface HogState {
  mode: HogMode;
  /** Logical row for collisions (switches to the target row half-way through a hop). */
  row: number;
  x: number;
  /** Column when on a static or lane row; -1 while riding a log. */
  col: number;
  /** Mover index of the log being ridden, or -1. */
  log: number;
  /** Slot along that log, in lane order (u). */
  slot: number;
  hopT: number;
  hopDir: number;
  fromRow: number;
  toRow: number;
  fromX: number;
  toX: number;
  /** A sideways hop along the log being ridden: interpolate slots, stay aboard. */
  hopOnLog: boolean;
  fromSlot: number;
  toSlot: number;
  /** One hop may be saved mid-air (§7a); the rest are dropped. */
  queued: number;
  timer: number;
  windmill: number;
  grace: number;
  safeRow: number;
  safeCol: number;
  furthest: number;
  curls: number;
  /** Berries toward the next curl-up (§8: the berries on the spines). */
  meter: number;
  berries: number;
  /** Where the last oops happened, for the return arc. */
  oopsRow: number;
  oopsX: number;
}

export function newHog(): HogState {
  return {
    mode: 'idle',
    row: 0,
    x: START_COL + 0.5,
    col: START_COL,
    log: -1,
    slot: 0,
    hopT: 0,
    hopDir: UP,
    fromRow: 0,
    toRow: 0,
    fromX: START_COL + 0.5,
    toX: START_COL + 0.5,
    hopOnLog: false,
    fromSlot: 0,
    toSlot: 0,
    queued: NONE,
    timer: 0,
    windmill: 0,
    grace: 0,
    safeRow: 0,
    safeCol: START_COL,
    furthest: 0,
    curls: MAX_CURLS,
    meter: 0,
    berries: 0,
    oopsRow: 0,
    oopsX: START_COL + 0.5,
  };
}

export function copyHog(src: HogState, dst: HogState): HogState {
  return Object.assign(dst, src);
}

/** What stepHog needs to know about the world. */
export interface View {
  row(i: number): RowSpec;
  time(i: number): number;
  /** Extra hedgehog width for hit tests (the planner's safety slack). */
  margin: number;
}

function colOf(x: number): number {
  return Math.min(COLS - 1, Math.max(0, Math.round(x - 0.5)));
}

/** Start a hop if the rules allow it. Returns event bits. */
function tryHop(h: HogState, v: View, dir: number): number {
  const vertical = dir === UP || dir === DOWN;
  if (vertical) {
    const to = h.row + (dir === UP ? 1 : -1);
    if (to < 0 || to < h.furthest - BACK_LIMIT) return EV_BUMP;
    const target = v.row(to);
    // Hopping off a windmilling log still lands on the mat.
    let tx = Math.min(COLS - 0.5, Math.max(0.5, h.x));
    if (target.kind !== 'river') {
      const c = colOf(tx);
      if ((target.kind === 'grass' || target.kind === 'blanket') && target.cells[c] !== 0) return EV_BUMP;
      tx = c + 0.5;
    }
    h.mode = 'hop';
    h.hopT = 0;
    h.hopDir = dir;
    h.fromRow = h.row;
    h.toRow = to;
    h.fromX = h.x;
    h.toX = tx;
    h.hopOnLog = false;
    h.log = -1;
    h.windmill = 0;
    return EV_HOP;
  }
  const dx = dir === LEFT ? -1 : 1;
  const here = v.row(h.row);
  const tx = h.x + dx;
  if (h.log >= 0) {
    if (tx < 0 || tx > COLS) return EV_BUMP;
    const du = here.dir === 1 ? dx : -dx;
    const slot = h.slot + du;
    h.mode = 'hop';
    h.hopT = 0;
    h.hopDir = dir;
    h.fromRow = h.row;
    h.toRow = h.row;
    h.fromX = h.x;
    h.toX = tx;
    h.windmill = 0;
    if (slot >= 0 && slot < here.movers[h.log]!.len) {
      h.hopOnLog = true;
      h.fromSlot = h.slot;
      h.toSlot = slot;
    } else {
      // Off the end of the log: wherever it lands decides (another log, or a splash).
      h.hopOnLog = false;
      h.log = -1;
    }
    return EV_HOP;
  }
  const c = h.col + dx;
  if (c < 0 || c >= COLS) return EV_BUMP;
  if ((here.kind === 'grass' || here.kind === 'blanket') && here.cells[c] !== 0) return EV_BUMP;
  h.mode = 'hop';
  h.hopT = 0;
  h.hopDir = dir;
  h.fromRow = h.row;
  h.toRow = h.row;
  h.fromX = h.x;
  h.toX = c + 0.5;
  h.hopOnLog = false;
  return EV_HOP;
}

function startSplash(h: HogState): number {
  h.mode = 'splash';
  h.timer = SPLASH_SECONDS;
  h.oopsRow = h.row;
  h.oopsX = h.x;
  h.log = -1;
  h.queued = NONE;
  h.windmill = 0;
  h.curls--;
  return EV_SPLASH;
}

function collectBerries(h: HogState, r: RowSpec): number {
  let ev = 0;
  for (let i = 0; i < r.berryCount; i++) {
    const b = r.berries[i]!;
    if (b.taken) continue;
    const hit = r.kind === 'river' ? b.mover === h.log && b.col === h.slot : b.mover < 0 && b.col === h.col;
    if (!hit) continue;
    b.taken = true;
    h.berries++;
    ev |= EV_BERRY;
    if (h.curls < MAX_CURLS) {
      h.meter++;
      if (h.meter >= BERRIES_PER_CURL) {
        h.meter = 0;
        h.curls++;
        ev |= EV_REFILL;
      }
    } else {
      // Full: the spines hold nine, and the tenth after an oops brings one back at once.
      h.meter = Math.min(h.meter + 1, BERRIES_PER_CURL - 1);
    }
  }
  return ev;
}

function land(h: HogState, v: View): number {
  h.row = h.toRow;
  h.x = h.toX;
  h.mode = 'idle';
  const r = v.row(h.row);
  let ev = EV_LAND;
  if (r.kind === 'river') {
    const tau = v.time(h.row);
    if (h.hopOnLog) {
      h.slot = h.toSlot;
      h.x = slotX(r, h.log, h.slot, tau);
    } else {
      const i = logAt(r, h.x, tau, v.margin);
      if (i < 0) return ev | startSplash(h);
      const len = r.movers[i]!.len;
      h.log = i;
      h.slot = Math.min(len - 1, Math.max(0, Math.floor(toU(r, h.x) - moverU(r, i, tau))));
      h.x = slotX(r, i, h.slot, tau);
    }
    h.col = -1;
  } else {
    h.log = -1;
    h.col = colOf(h.x);
    h.x = h.col + 0.5;
    if (r.kind === 'pond' && r.cells[h.col] !== CELL_PAD) return ev | startSplash(h);
    if (isSafeGround(r.kind) || r.kind === 'pond') {
      h.safeRow = h.row;
      h.safeCol = h.col;
    }
  }
  h.hopOnLog = false;
  if (h.row > h.furthest) {
    h.furthest = h.row;
    ev |= EV_ADVANCE;
  }
  return ev | collectBerries(h, r);
}

/**
 * One fixed tick of hedgehog rules. `input` is a direction or NONE. The view's clocks must
 * already be at this tick. Returns EV_* bits.
 */
export function stepHog(h: HogState, v: View, input: number): number {
  let ev = 0;
  switch (h.mode) {
    case 'nap':
      return 0;
    case 'freeze':
      h.timer -= DT;
      if (h.timer <= 0) {
        h.mode = 'bonk';
        h.timer = BONK_SECONDS;
      }
      return 0;
    case 'bonk':
    case 'splash':
      h.timer -= DT;
      if (h.timer <= 0) {
        h.row = h.safeRow;
        h.col = h.safeCol;
        h.x = h.safeCol + 0.5;
        h.log = -1;
        if (h.curls <= 0) {
          h.mode = 'nap';
          return EV_NAP;
        }
        h.mode = 'idle';
        h.grace = GRACE_SECONDS;
        return EV_RECOVER;
      }
      return 0;
    default:
      break;
  }

  if (input !== NONE) {
    if (h.mode === 'idle') ev |= tryHop(h, v, input);
    else if (h.mode === 'hop' && h.queued === NONE) {
      h.queued = input;
      ev |= EV_QUEUED;
    }
  }

  if (h.mode === 'hop') {
    h.hopT += HOP_RATE;
    const t = Math.min(1, h.hopT);
    if (h.hopOnLog) {
      const r = v.row(h.row);
      const tau = v.time(h.row);
      h.x = slotX(r, h.log, h.fromSlot + (h.toSlot - h.fromSlot) * t, tau);
    } else {
      h.x = h.fromX + (h.toX - h.fromX) * t;
    }
    if (h.hopT >= 0.5) h.row = h.toRow;
    if (h.hopT >= 1) {
      ev |= land(h, v);
      // land() may have changed the mode (a splash); TypeScript can't see through it.
      if ((h.mode as HogMode) === 'idle' && h.queued !== NONE) {
        const q = h.queued;
        h.queued = NONE;
        ev |= tryHop(h, v, q);
      } else if ((h.mode as HogMode) !== 'hop') {
        h.queued = NONE;
      }
    }
  } else if (h.mode === 'idle' && h.log >= 0) {
    const r = v.row(h.row);
    h.x = slotX(r, h.log, h.slot, v.time(h.row));
  }

  if ((h.mode as HogMode) === 'splash') return ev;

  // A log carried past the mat's edge: windmill, then plop (§7a).
  if (h.log >= 0 && (h.mode === 'idle' || h.hopOnLog)) {
    if (h.x < 0 || h.x > COLS) {
      if (h.windmill === 0) ev |= EV_WINDMILL;
      h.windmill += DT;
      if (h.windmill >= WINDMILL_SECONDS) return ev | startSplash(h);
    } else {
      h.windmill = 0;
    }
  }

  if (h.grace > 0) h.grace -= DT;
  const r = v.row(h.row);
  if ((r.kind === 'road' || r.kind === 'rail') && h.grace <= 0 && toyHit(r, h.x, v.time(h.row), v.margin)) {
    h.mode = 'freeze';
    h.timer = FREEZE_SECONDS;
    h.oopsRow = h.row;
    h.oopsX = h.x;
    h.queued = NONE;
    h.curls--;
    ev |= EV_BONK;
  }
  return ev;
}

export interface WorldOptions {
  gentle?: boolean;
}

/** The whole simulation: rows, clocks, hedgehog, and the rules for slowing a band. */
export class World implements View {
  readonly ring: RowSpec[] = [];
  hog: HogState = newHog();
  gentle = false;
  margin = 0;
  seed = 0;
  ticks = 0;
  /** EV_* bits accumulated since the consumer last cleared them. */
  events = 0;
  #gen!: Generator;
  #bandOops = new Map<number, number>();
  #slowBand = -1;
  #slowEnd = -1;

  constructor(seed: number, opts: WorldOptions = {}) {
    for (let i = 0; i < RING; i++) this.ring.push(makeRow());
    this.gentle = opts.gentle ?? false;
    this.reset(seed);
  }

  reset(seed: number): void {
    this.seed = seed;
    this.#gen = new Generator(seed, -ROWS_BEHIND);
    this.hog = newHog();
    this.ticks = 0;
    this.events = 0;
    this.#bandOops.clear();
    this.#slowBand = -1;
    this.#slowEnd = -1;
    this.#ensure();
  }

  row(i: number): RowSpec {
    const r = this.ring[((i % RING) + RING) % RING]!;
    if (r.index !== i) throw new Error(`row ${i} is not in the ring (slot holds ${r.index})`);
    return r;
  }

  has(i: number): boolean {
    const r = this.ring[((i % RING) + RING) % RING]!;
    return r.index === i && i < this.#gen.nextRow;
  }

  /** Lowest and highest rows currently held. */
  get firstRow(): number {
    return this.#gen.nextRow - RING;
  }
  get lastRow(): number {
    return this.#gen.nextRow - 1;
  }

  time(i: number): number {
    return this.row(i).clock;
  }

  /** Clock rate for a row: gentle traffic, and a band slowed after its second oops. */
  rate(r: RowSpec): number {
    let m = this.gentle ? GENTLE_MUL : 1;
    if (r.band >= 0 && r.band === this.#slowBand) m *= BAND_SLOW_MUL;
    return m;
  }

  get slowBand(): number {
    return this.#slowBand;
  }

  #ensure(): void {
    const want = this.hog.furthest + ROWS_AHEAD;
    while (this.#gen.nextRow <= want) {
      const i = this.#gen.nextRow;
      this.#gen.fill(this.ring[((i % RING) + RING) % RING]!, i);
    }
  }

  tick(input: number = NONE): number {
    const h = this.hog;
    if (h.mode !== 'freeze' && h.mode !== 'nap') {
      for (const r of this.ring) {
        if (r.kind === 'road' || r.kind === 'river' || r.kind === 'rail') r.clock += DT * this.rate(r);
      }
    }
    const ev = stepHog(h, this, input);
    if (ev & EV_OOPS) {
      const r = this.row(h.oopsRow);
      if (r.band >= 0) {
        const n = (this.#bandOops.get(r.band) ?? 0) + 1;
        this.#bandOops.set(r.band, n);
        if (n >= 2) {
          this.#slowBand = r.band;
          this.#slowEnd = r.bandEnd;
        }
      }
    }
    if (this.#slowBand >= 0 && h.furthest > this.#slowEnd) this.#slowBand = -1;
    if (ev & EV_ADVANCE) this.#ensure();
    this.ticks++;
    this.events |= ev;
    return ev;
  }
}

