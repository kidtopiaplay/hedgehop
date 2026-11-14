// The seeded mat generator (§12). Rows are produced strictly in order into recycled slots.
//
// Rows 0–20 are the authored opening (§3), the same every run: one hazard at a time. From
// row 21 the mat is generated: bands of road, river, pond or rail, always separated by grass
// (§7a), with a gingham blanket on every 25th row (§4). Difficulty ramps from row 20 to 250
// and then levels off.
//
// Static rows carry a reachability mask so trees and lily pads can never wall a kid in:
// every grass row and pond row keeps at least one column reachable from where the kid could
// have come from. The autoplayer test (crossability) then proves the moving bands too.

import { Rng } from './rng.js';
import {
  BLANKET_EVERY,
  COLS,
  OPENING_TRAIN_WARN,
  TRAIN_WARN,
  WALL_LEFT,
  WALL_RIGHT,
  APPROACH,
} from './constants.js';
import {
  CELL_BUSH,
  CELL_PAD,
  CELL_SPOOL,
  CELL_TREE,
  TOY_BUS,
  TOY_CAR,
  TOY_DUCK,
  TOY_LEN,
  TOY_TRACTOR,
  clearRow,
  type RowKind,
  type RowSpec,
} from './rows.js';

const ALL = (1 << COLS) - 1;

export function difficulty(row: number): number {
  return Math.min(1, Math.max(0, (row - 20) / 230));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// ---- the authored opening -------------------------------------------------------------

interface LaneDef {
  dir: 1 | -1;
  speed: number;
  /** Road: toy type; river: log length in tiles; rail: train length. */
  size: number;
  /** Free tiles between movers (road/river) or seconds between trains (rail). */
  gap: number;
  phase: number;
  tint?: number;
}

export interface OpeningRow {
  kind: RowKind;
  /** Grass: [column, decor code] pairs. Pond: pad columns. */
  cells?: readonly (readonly [number, number])[];
  pads?: readonly number[];
  lane?: LaneDef;
  berry?: number;
}

/**
 * §3, rows 0–20: two berries straight ahead, the first road at row 5 (one slow lane, wide
 * gaps), a two-lane road, a still pond, a slow log river, and a train at row 17 that rings
 * for two full seconds first. Typed and under test.
 */
export const OPENING: readonly OpeningRow[] = [
  /* 0 */ { kind: 'grass', cells: [[0, CELL_TREE], [8, CELL_TREE]] },
  /* 1 */ { kind: 'grass', cells: [[1, CELL_BUSH]] },
  /* 2 */ { kind: 'grass', berry: 4, cells: [[7, CELL_SPOOL]] },
  /* 3 */ { kind: 'grass', cells: [[0, CELL_TREE]] },
  /* 4 */ { kind: 'grass', berry: 4, cells: [[8, CELL_BUSH]] },
  /* 5 */ { kind: 'road', lane: { dir: 1, speed: 0.9, size: TOY_CAR, gap: 6.5, phase: 2, tint: 0 } },
  /* 6 */ { kind: 'grass', cells: [[0, CELL_BUSH], [8, CELL_TREE]] },
  /* 7 */ { kind: 'road', lane: { dir: -1, speed: 1.0, size: TOY_CAR, gap: 5.5, phase: 1, tint: 2 } },
  /* 8 */ { kind: 'road', lane: { dir: 1, speed: 1.15, size: TOY_TRACTOR, gap: 5.5, phase: 4, tint: 3 } },
  /* 9 */ { kind: 'grass', cells: [[1, CELL_TREE]] },
  /* 10 */ { kind: 'pond', pads: [2, 3, 4, 5, 6] },
  /* 11 */ { kind: 'pond', pads: [1, 3, 5, 7] },
  /* 12 */ { kind: 'grass', cells: [[8, CELL_SPOOL]] },
  /* 13 */ { kind: 'river', lane: { dir: 1, speed: 0.55, size: 4, gap: 2, phase: 3 } },
  /* 14 */ { kind: 'grass', cells: [[0, CELL_TREE]] },
  /* 15 */ { kind: 'grass', berry: 6, cells: [[2, CELL_BUSH]] },
  /* 16 */ { kind: 'grass', cells: [[8, CELL_TREE]] },
  /* 17 */ { kind: 'rail', lane: { dir: -1, speed: 14, size: 10, gap: 11, phase: 0.3 } },
  /* 18 */ { kind: 'grass', cells: [[1, CELL_SPOOL]] },
  /* 19 */ { kind: 'grass', cells: [[7, CELL_TREE]] },
  /* 20 */ { kind: 'grass', cells: [[1, CELL_BUSH], [7, CELL_BUSH]] },
];

export const START_COL = 4;

// ---- lane builders (shared by the opening and the generator) --------------------------

function road(r: RowSpec, l: LaneDef): void {
  const len = TOY_LEN[l.size]!;
  r.kind = 'road';
  r.dir = l.dir;
  r.speed = l.speed;
  r.umin = WALL_LEFT - 1 - len;
  const s = len + l.gap;
  const n = Math.ceil((WALL_RIGHT + 1 - r.umin) / s);
  r.span = n * s;
  r.moverCount = n;
  for (let k = 0; k < n; k++) {
    const m = r.movers[k]!;
    m.offset = l.phase + k * s;
    m.len = len;
    m.type = l.size;
    m.tint = l.tint ?? 0;
  }
}

function river(r: RowSpec, l: LaneDef): void {
  const len = l.size;
  r.kind = 'river';
  r.dir = l.dir;
  r.speed = l.speed;
  r.umin = WALL_LEFT - 1 - len;
  const s = len + l.gap;
  const n = Math.ceil((WALL_RIGHT + 1 - r.umin) / s);
  r.span = n * s;
  r.moverCount = n;
  for (let k = 0; k < n; k++) {
    const m = r.movers[k]!;
    m.offset = l.phase + k * s;
    m.len = len;
    m.type = 0;
    m.tint = k % 3;
  }
}

function rail(r: RowSpec, l: LaneDef, warn: number): void {
  const len = l.size;
  r.kind = 'rail';
  r.dir = l.dir;
  r.speed = l.speed;
  r.warn = warn;
  r.umin = WALL_LEFT - 1 - len;
  // The lamp window, plus at least four quiet seconds, plus room to wrap out of sight.
  const window = COLS + 2 * APPROACH + len + l.speed * warn;
  const span = Math.max(l.speed * l.gap, window + l.speed * 4, WALL_RIGHT + 1 - r.umin + len);
  r.span = span;
  r.moverCount = 1;
  const m = r.movers[0]!;
  m.offset = l.phase * span;
  m.len = len;
  m.type = 0;
  m.tint = 0;
}

function addBerry(r: RowSpec, col: number, mover = -1): void {
  if (r.berryCount >= r.berries.length) return;
  const b = r.berries[r.berryCount++]!;
  b.col = col;
  b.mover = mover;
  b.taken = false;
}

function freeMask(r: RowSpec): number {
  let m = 0;
  for (let c = 0; c < COLS; c++) if (r.cells[c] === 0) m |= 1 << c;
  return m;
}

function padMask(r: RowSpec): number {
  let m = 0;
  for (let c = 0; c < COLS; c++) if (r.cells[c] === CELL_PAD) m |= 1 << c;
  return m;
}

/** Flood `seed` sideways through the columns of `open`. */
export function expand(seed: number, open: number): number {
  let m = seed & open;
  for (;;) {
    const next = (m | ((m << 1) & ALL) | (m >> 1)) & open;
    if (next === m) return m;
    m = next;
  }
}

/** Split a column mask into its contiguous stretches. */
export function segments(mask: number): number[] {
  const out: number[] = [];
  let cur = 0;
  for (let c = 0; c <= COLS; c++) {
    if (c < COLS && mask & (1 << c)) cur |= 1 << c;
    else if (cur) {
      out.push(cur);
      cur = 0;
    }
  }
  return out;
}

function pickBit(rng: Rng, mask: number): number {
  const cols: number[] = [];
  for (let c = 0; c < COLS; c++) if (mask & (1 << c)) cols.push(c);
  return cols[rng.int(0, cols.length - 1)]!;
}

// ---- the generator ----------------------------------------------------------------------

type Prev = 'static' | 'straight' | 'any';

export class Generator {
  #rng: Rng;
  #next: number;
  #band = 0;
  #segKind: RowKind = 'grass';
  #segLeft = 0;
  #segEnd = 0;
  #lastWasBand = false;
  /** Columns reachable on the last static row. */
  #reach = ALL;
  /** Reach on the static row just before the current band (roads/rails are crossed straight). */
  #reachBefore = ALL;
  /** How the row after the band may be entered. */
  #prev: Prev = 'static';
  #riverDir: 1 | -1 = 1;

  constructor(seed: number, firstRow: number) {
    this.#rng = new Rng(seed ^ 0x9e3779b9);
    this.#next = firstRow;
  }

  get nextRow(): number {
    return this.#next;
  }

  fill(r: RowSpec, index: number): void {
    if (index !== this.#next) throw new Error(`rows must be generated in order (${index} ≠ ${this.#next})`);
    this.#next++;
    clearRow(r, index, 'grass');
    if (index < 0) return this.#garden(r);
    if (index < OPENING.length) return this.#opening(r, index);
    if (index % BLANKET_EVERY === 0) {
      r.kind = 'blanket';
      this.#segLeft = 0;
      this.#lastWasBand = false;
      this.#reach = ALL;
      this.#prev = 'static';
      return;
    }
    if (this.#segLeft === 0) this.#segment(index);
    this.#segLeft--;
    const d = difficulty(index);
    switch (this.#segKind) {
      case 'grass':
        return this.#grass(r, d);
      case 'road':
        this.#mark(r);
        road(r, this.#roadLane(d));
        this.#prev = this.#prev === 'any' ? 'any' : 'straight';
        return;
      case 'rail':
        this.#mark(r);
        rail(r, this.#railLane(d), TRAIN_WARN);
        this.#prev = this.#prev === 'any' ? 'any' : 'straight';
        return;
      case 'river':
        this.#mark(r);
        river(r, this.#riverLane(d));
        if (this.#rng.chance(0.18)) addBerry(r, this.#rng.int(0, r.movers[0]!.len - 1), this.#rng.int(0, r.moverCount - 1));
        this.#prev = 'any';
        return;
      case 'pond':
        this.#mark(r);
        return this.#pond(r, d);
      default:
        return this.#grass(r, d);
    }
  }

  #mark(r: RowSpec): void {
    r.band = this.#band;
    r.bandEnd = this.#segEnd;
  }

  #garden(r: RowSpec): void {
    // Behind the start: a hedge of decor, never reachable (hops below row 0 are blocked).
    for (let c = 0; c < COLS; c++) {
      if (this.#rng.chance(0.45)) r.cells[c] = this.#rng.int(1, 3);
    }
  }

  #opening(r: RowSpec, index: number): void {
    const o = OPENING[index]!;
    r.kind = o.kind;
    for (const [c, code] of o.cells ?? []) r.cells[c] = code;
    for (const c of o.pads ?? []) r.cells[c] = CELL_PAD;
    if (o.lane) {
      r.band = 1000 + index;
      r.bandEnd = index === 7 ? 8 : index;
      if (index === 8) r.band = 1007;
      if (o.kind === 'road') road(r, o.lane);
      else if (o.kind === 'river') river(r, o.lane);
      else if (o.kind === 'rail') rail(r, { ...o.lane, phase: o.lane.phase }, OPENING_TRAIN_WARN);
    }
    if (o.kind === 'pond') {
      r.band = 1010;
      r.bandEnd = 11;
    }
    if (o.berry !== undefined) addBerry(r, o.berry);
    // The opening is open everywhere, but its decor still decides where a kid can stand.
    if (o.kind === 'grass') this.#reach = expand(ALL, freeMask(r));
    this.#reachBefore = this.#reach;
    this.#prev = 'static';
  }

  #segment(index: number): void {
    const d = difficulty(index);
    const rng = this.#rng;
    if (this.#lastWasBand) {
      this.#segKind = 'grass';
      this.#segLeft = rng.int(1, d < 0.5 ? 3 : 2);
      this.#lastWasBand = false;
      return;
    }
    const roll = rng.next();
    const railW = d < 0.05 ? 0.08 : 0.17;
    const pondW = 0.12;
    const riverW = 0.26;
    let kind: RowKind;
    let n: number;
    if (roll < railW) {
      kind = 'rail';
      n = d > 0.4 ? rng.int(1, 2) : 1;
    } else if (roll < railW + pondW) {
      kind = 'pond';
      n = rng.int(1, 2);
    } else if (roll < railW + pondW + riverW) {
      kind = 'river';
      n = rng.int(1, 1 + Math.round(2 * d));
    } else {
      kind = 'road';
      const max = 1 + Math.round(4 * d);
      n = rng.int(Math.max(1, max - 2), max);
    }
    const nextBlanket = Math.ceil(index / BLANKET_EVERY) * BLANKET_EVERY;
    n = Math.min(n, nextBlanket - index);
    this.#segKind = kind;
    this.#segLeft = n;
    this.#segEnd = index + n - 1;
    this.#lastWasBand = true;
    this.#band++;
    this.#reachBefore = this.#reach;
    this.#prev = 'static';
    if (kind === 'river') this.#riverDir = rng.chance(0.5) ? 1 : -1;
  }

  #reachIn(): number {
    return this.#prev === 'static' ? this.#reach : this.#prev === 'straight' ? this.#reachBefore : ALL;
  }

  #grass(r: RowSpec, d: number): void {
    const rng = this.#rng;
    const reachIn = this.#reachIn();
    const trees = rng.int(0, Math.round(lerp(1, 3, d)));
    for (let i = 0; i < trees; i++) {
      const c = rng.int(0, COLS - 1);
      r.cells[c] = rng.int(1, 3);
    }
    // Never a dead end: every stretch a kid can stand on below keeps a way forward, so the
    // 4-rows-back limit can never trap anyone (§8: edges block a hop but never trap you).
    for (const seg of segments(reachIn)) {
      while ((seg & freeMask(r)) === 0) {
        for (let c = 0; c < COLS; c++) {
          if (r.cells[c] && seg & (1 << c)) {
            r.cells[c] = 0;
            break;
          }
        }
      }
    }
    this.#reach = expand(reachIn, freeMask(r));
    this.#prev = 'static';
    if (rng.chance(0.3)) addBerry(r, pickBit(rng, this.#reach));
  }

  #pond(r: RowSpec, d: number): void {
    const rng = this.#rng;
    const reachIn = this.#reachIn();
    r.kind = 'pond';
    // A pad every stretch below can reach, then a few more — some of them decoys.
    for (const seg of segments(reachIn)) r.cells[pickBit(rng, seg)] = CELL_PAD;
    const extra = rng.int(1, d < 0.5 ? 3 : 2);
    for (let i = 0; i < extra; i++) r.cells[rng.int(0, COLS - 1)] = CELL_PAD;
    this.#reach = expand(reachIn, padMask(r));
    this.#prev = 'static';
    if (rng.chance(0.25)) addBerry(r, pickBit(rng, this.#reach));
  }

  #roadLane(d: number): LaneDef {
    const rng = this.#rng;
    const roll = rng.next();
    const size =
      d > 0.3 && roll < 0.14 ? TOY_BUS : roll < 0.3 ? TOY_TRACTOR : roll < 0.45 ? TOY_DUCK : TOY_CAR;
    const slow = size === TOY_BUS || size === TOY_TRACTOR ? 0.85 : 1;
    return {
      dir: rng.chance(0.5) ? 1 : -1,
      speed: (lerp(0.9, 1.7, d) + rng.range(0, lerp(0.3, 1.2, d))) * slow,
      size,
      gap: lerp(5.0, 2.9, d) + rng.range(0, lerp(2.5, 1.6, d)),
      phase: rng.range(0, 8),
      tint: rng.int(0, 3),
    };
  }

  #riverLane(d: number): LaneDef {
    const rng = this.#rng;
    const dir = this.#riverDir;
    this.#riverDir = dir === 1 ? -1 : 1; // §7a: neighbouring rivers always drift apart
    const size = d < 0.3 ? rng.int(3, 4) : d < 0.7 ? rng.int(2, 4) : rng.int(2, 3);
    return {
      dir,
      speed: lerp(0.6, 1.0, d) + rng.range(0, lerp(0.3, 0.6, d)),
      size,
      gap: lerp(1.2, 2.0, d) + rng.range(0, lerp(0.8, 1.2, d)),
      phase: rng.range(0, 8),
    };
  }

  #railLane(d: number): LaneDef {
    const rng = this.#rng;
    return {
      dir: rng.chance(0.5) ? 1 : -1,
      speed: lerp(14, 19, d) + rng.range(0, 2),
      size: rng.int(8, 13),
      gap: lerp(11, 7, d) + rng.range(0, 3),
      phase: rng.next(),
    };
  }
}
