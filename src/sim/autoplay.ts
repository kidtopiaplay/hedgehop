// The all-seeing autoplayer (§12). It is the crossability proof, not a game feature.
//
// From a safe row it searches forward in time — earliest arrival first — for a sequence of
// waits and hops that reaches the next safe row with no oops. Every candidate move is run
// through the game's own `stepHog` against the rows' future clocks, so it waits for gaps,
// rides logs and finds pond routes with exactly the rules a kid plays by. It then plays the
// plan through the real World and checks that reality agrees.

import { BACK_LIMIT, DT } from './constants.js';
import { isSafeGround } from './rows.js';
import {
  DOWN,
  EV_BUMP,
  EV_OOPS,
  LEFT,
  NONE,
  RIGHT,
  UP,
  copyHog,
  newHog,
  stepHog,
  type HogState,
  type View,
  type World,
} from './world.js';

/** Planner slack: the hedgehog is planned 0.03 tiles wider than it is. */
const MARGIN = 0.03;
const WAIT_TICKS = 3;

class FutureView implements View {
  k = 0;
  margin = MARGIN;
  constructor(readonly w: World) {}
  row(i: number) {
    return this.w.row(i);
  }
  time(i: number): number {
    const r = this.w.row(i);
    return r.clock + this.k * DT * this.w.rate(r);
  }
}

export interface Step {
  input: number;
  ticks: number;
}

interface Node {
  h: HogState;
  tick: number;
  parent: Node | null;
  step: Step | null;
}

const ACTIONS = [UP, LEFT, RIGHT, DOWN, NONE] as const;

function posKey(h: HogState, base: number): number {
  const p = h.log >= 0 ? 16 + h.log * 6 + h.slot : h.col;
  return (h.row - base) * 256 + p;
}

/** Earliest-arrival search to `target` (a safe row). Null if none within `maxTicks`. */
export function plan(w: World, target: number, maxTicks = 60 * 40): Step[] | null {
  const view = new FutureView(w);
  // Anywhere the rules allow: a kid boxed in by trees steps back and goes round.
  const base = Math.max(0, w.hog.furthest - BACK_LIMIT);
  const start: Node = { h: copyHog(w.hog, newHog()), tick: 0, parent: null, step: null };
  const buckets: Node[][] = [];
  buckets[0] = [start];
  const seen = new Set<number>();
  const stride = maxTicks + 64;

  for (let t = 0; t <= maxTicks; t++) {
    const bucket = buckets[t];
    if (!bucket) continue;
    for (const node of bucket) {
      const h0 = node.h;
      if (h0.mode === 'idle' && h0.row === target && h0.log < 0) {
        const steps: Step[] = [];
        for (let n: Node | null = node; n && n.step; n = n.parent) steps.push(n.step);
        return steps.reverse();
      }
      for (const a of ACTIONS) {
        const h = copyHog(h0, newHog());
        let k = t;
        let ok = true;
        let first = true;
        for (;;) {
          view.k = ++k;
          const ev = stepHog(h, view, first ? a : NONE);
          first = false;
          if (ev & (EV_OOPS | EV_BUMP) || h.windmill > 0) {
            ok = false;
            break;
          }
          if (a === NONE ? k - t >= WAIT_TICKS : h.mode === 'idle') break;
        }
        if (!ok || h.row < base || h.row > target || k > maxTicks) continue;
        const key = posKey(h, base) * stride + k;
        if (seen.has(key)) continue;
        seen.add(key);
        (buckets[k] ??= []).push({ h, tick: k, parent: node, step: { input: a, ticks: k - t } });
      }
    }
    buckets[t] = [];
  }
  return null;
}

export interface AutoplayResult {
  ok: boolean;
  oopses: number;
  furthest: number;
  /** Row the planner could not get past, if any. */
  stuckAt: number;
  ticks: number;
}

/** Play from the current state until `upTo` rows, planning band by band. */
export function autoplay(w: World, upTo: number): AutoplayResult {
  let oopses = 0;
  while (w.hog.furthest < upTo) {
    const h = w.hog;
    let target = h.row + 1;
    while (!isSafeGround(w.row(target).kind)) target++;
    const steps = plan(w, target);
    if (!steps) return { ok: false, oopses, furthest: h.furthest, stuckAt: h.row, ticks: w.ticks };
    for (const s of steps) {
      for (let i = 0; i < s.ticks; i++) {
        const ev = w.tick(i === 0 ? s.input : NONE);
        if (ev & EV_OOPS) oopses++;
      }
    }
    if (oopses > 0 || w.hog.row !== target || w.hog.mode !== 'idle') {
      return { ok: false, oopses, furthest: w.hog.furthest, stuckAt: w.hog.row, ticks: w.ticks };
    }
  }
  return { ok: true, oopses, furthest: w.hog.furthest, stuckAt: -1, ticks: w.ticks };
}

export { LEFT, RIGHT, UP, DOWN };
