// The row model. A row is one band of the mat: grass, road, river, pond, rail or blanket.
//
// Moving rows are rhythms (§7a): one direction, one fixed speed, uniform spacing, nothing
// overtakes. Positions are a pure function of the row's own clock, so the sim, the renderer
// and the autoplayer that proves crossability all read the same answer.
//
// Lane coordinates: `u` increases along the direction of travel. For a rightward row u = x;
// for a leftward one u = COLS - x (the mat mirrored about its centre). A mover's left edge in
// u is `umin + (offset + speed·τ) mod span`, so it wraps out at both ends behind the walls.

import { COLS, HIT_SHRINK, HOG_HALF, LAND_SLACK, APPROACH } from './constants.js';

export type RowKind = 'grass' | 'road' | 'river' | 'pond' | 'rail' | 'blanket';

/** Toy types on roads. Logs and trains are their own row kinds. */
export const TOY_CAR = 0;
export const TOY_BUS = 1;
export const TOY_TRACTOR = 2;
export const TOY_DUCK = 3;
export const TOY_LEN = [1.3, 2.4, 1.5, 1.0] as const;

/** Grass decor codes in `cells`; any nonzero code blocks a hop. */
export const CELL_FREE = 0;
export const CELL_TREE = 1;
export const CELL_BUSH = 2;
export const CELL_SPOOL = 3;
/** Pond `cells`: 1 = lily pad. */
export const CELL_PAD = 1;

export interface Mover {
  offset: number;
  len: number;
  /** Toy type (roads) or 0. */
  type: number;
  /** Palette index, painted through instanceColor. */
  tint: number;
}

export interface Berry {
  /** Static rows: the column. River rows: the slot along the log. */
  col: number;
  /** River rows: the log's mover index; -1 elsewhere. */
  mover: number;
  taken: boolean;
}

export const MAX_MOVERS = 24;
export const MAX_BERRIES = 3;

export interface RowSpec {
  index: number;
  kind: RowKind;
  /** Band id for road/river/pond/rail rows; -1 for grass and blankets. */
  band: number;
  /** Last row of this row's band (or the row itself). */
  bandEnd: number;
  /** Grass/blanket: decor code per column. Pond: CELL_PAD per column. */
  cells: Uint8Array;
  dir: 1 | -1;
  /** Tiles per second of row-time. */
  speed: number;
  /** Where the lane loop starts, in u. Always behind the left wall. */
  umin: number;
  span: number;
  movers: Mover[];
  moverCount: number;
  /** Rail: seconds of row-time the lamp shows before the train reaches the approach. */
  warn: number;
  berries: Berry[];
  berryCount: number;
  /** The row's own clock in seconds (§D gentle traffic and band slow-downs warp it). */
  clock: number;
}

export function makeRow(): RowSpec {
  const movers: Mover[] = [];
  for (let i = 0; i < MAX_MOVERS; i++) movers.push({ offset: 0, len: 1, type: 0, tint: 0 });
  const berries: Berry[] = [];
  for (let i = 0; i < MAX_BERRIES; i++) berries.push({ col: 0, mover: -1, taken: false });
  return {
    index: 0,
    kind: 'grass',
    band: -1,
    bandEnd: 0,
    cells: new Uint8Array(COLS),
    dir: 1,
    speed: 0,
    umin: -16,
    span: 1,
    movers,
    moverCount: 0,
    warn: 0,
    berries,
    berryCount: 0,
    clock: 0,
  };
}

export function clearRow(r: RowSpec, index: number, kind: RowKind): void {
  r.index = index;
  r.kind = kind;
  r.band = -1;
  r.bandEnd = index;
  r.cells.fill(0);
  r.dir = 1;
  r.speed = 0;
  r.umin = -16;
  r.span = 1;
  r.moverCount = 0;
  r.warn = 0;
  r.berryCount = 0;
  r.clock = 0;
}

export function isMoving(kind: RowKind): boolean {
  return kind === 'road' || kind === 'river' || kind === 'rail';
}

/** Rows a hedgehog can stand on indefinitely. */
export function isSafeGround(kind: RowKind): boolean {
  return kind === 'grass' || kind === 'blanket';
}

export function isStatic(kind: RowKind): boolean {
  return kind === 'grass' || kind === 'blanket' || kind === 'pond';
}

function mod(a: number, n: number): number {
  const r = a % n;
  return r < 0 ? r + n : r;
}

export function toU(r: RowSpec, x: number): number {
  return r.dir === 1 ? x : COLS - x;
}

export function fromU(r: RowSpec, u: number): number {
  return r.dir === 1 ? u : COLS - u;
}

/** Left edge of mover i in lane coordinates at row-time τ. */
export function moverU(r: RowSpec, i: number, tau: number): number {
  const m = r.movers[i]!;
  return r.umin + mod(m.offset + r.speed * tau, r.span);
}

/** Left edge of mover i in world x (the end with the smaller x). */
export function moverX(r: RowSpec, i: number, tau: number): number {
  const u = moverU(r, i, tau);
  return r.dir === 1 ? u : COLS - u - r.movers[i]!.len;
}

/**
 * Does a toy (or train) overlap a hedgehog centred at x? Toy boxes are shrunk by HIT_SHRINK;
 * `margin` grows the hedgehog — the autoplayer plans with a hair of slack so float rounding
 * can never decide a crossing.
 */
export function toyHit(r: RowSpec, x: number, tau: number, margin = 0): boolean {
  const u = toU(r, x);
  const lo = u - HOG_HALF - margin;
  const hi = u + HOG_HALF + margin;
  for (let i = 0; i < r.moverCount; i++) {
    const len = r.movers[i]!.len;
    const inset = (len * HIT_SHRINK) / 2;
    const left = moverU(r, i, tau) + inset;
    if (hi > left && lo < left + len - 2 * inset) return true;
  }
  return false;
}

/** Which log is under a hedgehog centred at x? -1 for water. */
export function logAt(r: RowSpec, x: number, tau: number, margin = 0): number {
  const u = toU(r, x);
  const slack = LAND_SLACK - margin;
  for (let i = 0; i < r.moverCount; i++) {
    const left = moverU(r, i, tau);
    if (u >= left - slack && u <= left + r.movers[i]!.len + slack) return i;
  }
  return -1;
}

/** World x of slot `slot` (0-based, in u order) on log i. */
export function slotX(r: RowSpec, i: number, slot: number, tau: number): number {
  return fromU(r, moverU(r, i, tau) + slot + 0.5);
}

/**
 * Rail: is the crossing lamp on? From `warn` seconds before the train's nose reaches the
 * approach edge until its tail has cleared the far one (§7a: nothing reaches the hedgehog
 * without first being seen or heard).
 */
export function lampOn(r: RowSpec, tau: number): boolean {
  if (r.kind !== 'rail' || r.moverCount === 0) return false;
  const len = r.movers[0]!.len;
  const p = mod(r.movers[0]!.offset + r.speed * tau, r.span);
  const enter = -APPROACH - len - r.umin; // p at which the nose reaches u = -APPROACH
  const exit = COLS + APPROACH - r.umin; // p at which the tail clears u = COLS + APPROACH
  const start = enter - r.speed * r.warn;
  return mod(p - start, r.span) <= exit - start;
}

/** Seconds of row-time until the train's nose reaches the approach edge (0 if it is past). */
export function trainEta(r: RowSpec, tau: number): number {
  if (r.kind !== 'rail' || r.moverCount === 0) return Infinity;
  const len = r.movers[0]!.len;
  const p = mod(r.movers[0]!.offset + r.speed * tau, r.span);
  const enter = -APPROACH - len - r.umin;
  return mod(enter - p, r.span) / r.speed;
}
