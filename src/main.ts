// Hedgehop — the game loop and the glue between sim, renderer, sound and menus.
//
// The sim steps at a fixed 60 Hz; the renderer draws whatever the display rate is and
// interpolates the remainder (§12). Nothing pushes the hedgehog: the camera only follows it,
// and the only clock that matters is each row's own (§7a, §14).

import './style.css';
import { DT, BLANKET_EVERY, MAX_CURLS } from './sim/constants.js';
import { freshSeed } from './sim/rng.js';
import {
  DOWN,
  EV_ADVANCE,
  EV_BERRY,
  EV_BONK,
  EV_BUMP,
  EV_HOP,
  EV_LAND,
  EV_NAP,
  EV_REFILL,
  EV_SPLASH,
  EV_WINDMILL,
  LEFT,
  NONE,
  RIGHT,
  UP,
  World,
} from './sim/world.js';
import { Scene3D, type FrameInfo, type FrameState } from './render/scene.js';
import { Sound } from './audio/sound.js';
import { Ui } from './ui/ui.js';
import { detectLang, getLang, setBlank, setLang } from './i18n/index.js';
import { loadSave, loadSettings, reachRow, storeSave, storeSettings } from './save.js';

type Phase = 'title' | 'play' | 'paused' | 'over';

const params = new URLSearchParams(location.search);
setLang(detectLang());
if (params.get('blank') === '1') setBlank(true);
document.documentElement.lang = getLang() === 'no' ? 'nb' : getLang() === 'zh' ? 'zh-Hans' : getLang();

const app = document.getElementById('app')!;
const canvas = document.getElementById('view') as HTMLCanvasElement;

const save = loadSave();
const settings = loadSettings();
const sound = new Sound();
sound.setMuted(settings.muted);

const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
let reduced = motionQuery?.matches ?? false;
motionQuery?.addEventListener?.('change', (e) => {
  reduced = e.matches;
  ui.reduced = reduced;
});

const seedParam = params.get('seed');
const world = new World(seedParam ? Number(seedParam) >>> 0 : freshSeed(), { gentle: settings.gentle });
const scene = new Scene3D(canvas);

let phase: Phase = 'title';
let acc = 0;
let last = performance.now();
let elapsed = 0;
const pending: number[] = [];
let sinceLand = 9;
let sinceBump = 9;
let tockStep = 0;
let sinceForward = 9;
let bellTimer = 0;
let newLooks: number[] = [];
let napDelay = -1;
/** Hops the sim accepted or bumped — read by the smoke harness. */
let moves = 0;
const startBest = { value: save.best };

const ui = new Ui(
  app,
  {
    pause: () => pause(),
    resume: () => resume(),
    restart: () => newRun(true),
    home: () => goHome(),
    toggleMute: () => toggleMute(),
    setSetting: (k) => {
      if (k === 'sound') return toggleMute();
      settings[k] = !settings[k];
      storeSettings(settings);
      if (k === 'music') sound.setMusic(settings.music);
      if (k === 'pad') setPad(settings.pad && phase !== 'over');
      if (k === 'gentle') world.gentle = settings.gentle;
    },
    chooseLook: (i) => {
      save.look = i;
      storeSave(save);
    },
    hop: (d) => hop(d),
    overlayClosed: () => {},
  },
  () => ({ muted: settings.muted, music: settings.music, pad: settings.pad, gentle: settings.gentle }),
  () => ({ unlocked: save.looks, current: save.look }),
);
ui.reduced = reduced;
ui.setMuted(settings.muted);
setPad(settings.pad);
ui.setCurls(MAX_CURLS);
ui.setMeter(0);
ui.setRows(0);
// Focus the game so keys reach it — but not inside a frame: there the host page focuses us
// (the site's /play does), and a frame may not take focus without a user gesture.
let framed = true;
try {
  framed = window.self !== window.top;
} catch {
  framed = true;
}
if (!framed) ui.touch.focus({ preventScroll: true });

/** The arrow pad (§10) and the camera agree: with it on, the hedgehog stands above it. */
function setPad(on: boolean): void {
  ui.setPad(on);
  scene.setBottomInset(on ? 100 : 0);
}

function resize(): void {
  scene.resize(app.clientWidth, app.clientHeight);
}
window.addEventListener('resize', resize);
resize();
scene.snap(world);

// ---- run lifecycle -------------------------------------------------------------------------

function resetWorld(): void {
  world.reset(freshSeed());
  world.gentle = settings.gentle;
  acc = 0;
  pending.length = 0;
  startBest.value = save.best;
  newLooks = [];
  napDelay = -1;
  tockStep = 0;
  ui.setCurls(MAX_CURLS);
  ui.setMeter(0);
  ui.setRows(0);
  scene.snap(world);
}

/** Again/Restart: back to row 0 in well under a second, no reload (§8). */
function newRun(skipTitle: boolean): void {
  if (ui.overlay) ui.close();
  resetWorld();
  phase = skipTitle ? 'play' : 'title';
  ui.showTitle(!skipTitle);
  setPad(settings.pad);
  sound.resume();
}

function goHome(): void {
  newRun(false);
}

function start(): void {
  // §3: the first input hops, slides the title away, starts the music and shows the HUD.
  phase = 'play';
  ui.showTitle(false);
  sound.unlock();
  sound.startMusic();
}

function pause(): void {
  if (phase !== 'play') return;
  phase = 'paused';
  pending.length = 0;
  sound.rattle(0, 0);
  ui.openPause();
}

function resume(): void {
  if (phase !== 'paused') return;
  ui.close();
  phase = 'play';
  last = performance.now();
  sound.resume();
}

function toggleMute(): void {
  settings.muted = !settings.muted;
  storeSettings(settings);
  sound.unlock();
  sound.setMuted(settings.muted);
  ui.setMuted(settings.muted);
}

function hop(dir: number): void {
  sound.unlock();
  if (ui.overlay) return;
  if (phase === 'title') start();
  if (phase !== 'play') return;
  if (pending.length < 2) pending.push(dir);
}

// ---- input -----------------------------------------------------------------------------

const KEYS: Record<string, number> = {
  ArrowUp: UP,
  KeyW: UP,
  Space: UP,
  ArrowDown: DOWN,
  KeyS: DOWN,
  ArrowLeft: LEFT,
  KeyA: LEFT,
  ArrowRight: RIGHT,
  KeyD: RIGHT,
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') {
    toggleMute();
    return;
  }
  if (ui.overlay) {
    // Focus may have wandered off the card (a click on the scrim); bring Esc back to it.
    if (e.key === 'Escape') {
      e.preventDefault();
      ui.back();
    } else if (phase === 'over' && (e.code === 'KeyR')) {
      newRun(true);
    } else if (phase === 'paused' && (e.code === 'KeyP')) {
      resume();
    }
    return;
  }
  const dir = KEYS[e.code];
  if (dir !== undefined) {
    e.preventDefault();
    if (!e.repeat) hop(dir);
    return;
  }
  if (e.code === 'KeyP' || e.key === 'Escape') {
    e.preventDefault();
    pause();
  }
});

// §10: a tap anywhere hops forward; a swipe fires as soon as the finger has moved 24 px.
let ptr: { id: number; x: number; y: number; swiped: boolean } | null = null;
ui.touch.addEventListener('pointerdown', (e) => {
  sound.unlock();
  ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, swiped: false };
  try {
    ui.touch.setPointerCapture(e.pointerId);
  } catch {
    // Not all pointers can be captured; the move events still arrive.
  }
});
ui.touch.addEventListener('pointermove', (e) => {
  if (!ptr || ptr.id !== e.pointerId || ptr.swiped) return;
  const dx = e.clientX - ptr.x;
  const dy = e.clientY - ptr.y;
  if (Math.hypot(dx, dy) < 24) return;
  ptr.swiped = true;
  hop(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : dy > 0 ? DOWN : UP);
});
const endPointer = (e: PointerEvent) => {
  if (!ptr || ptr.id !== e.pointerId) return;
  if (!ptr.swiped && e.type === 'pointerup') hop(UP);
  ptr = null;
};
ui.touch.addEventListener('pointerup', endPointer);
ui.touch.addEventListener('pointercancel', endPointer);
ui.touch.addEventListener('contextmenu', (e) => e.preventDefault());

// Gamepad: the d-pad hops, A hops forward, Start pauses.
const padPrev: boolean[] = [];
function pollGamepad(): void {
  let pads: (Gamepad | null)[] = [];
  try {
    pads = navigator.getGamepads ? [...navigator.getGamepads()] : [];
  } catch {
    return;
  }
  const gp = pads.find((p) => p && p.connected);
  if (!gp) return;
  const map: [number, () => void][] = [
    [12, () => hop(UP)],
    [13, () => hop(DOWN)],
    [14, () => hop(LEFT)],
    [15, () => hop(RIGHT)],
    [0, () => (phase === 'over' ? newRun(true) : hop(UP))],
    [9, () => (phase === 'paused' ? resume() : pause())],
  ];
  for (const [b, fn] of map) {
    const down = !!gp.buttons[b]?.pressed;
    if (down && !padPrev[b]) fn();
    padPrev[b] = down;
  }
}

// §5: the game pauses itself when the tab is hidden.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    sound.suspend();
  } else if (phase !== 'paused') {
    sound.resume();
    last = performance.now();
  }
});

// ---- events from the sim ---------------------------------------------------------------

function onEvents(ev: number): void {
  const h = world.hog;
  if (ev & (EV_HOP | EV_BUMP)) moves++;
  if (ev & EV_HOP) {
    if (h.hopDir === UP) {
      sound.tock(tockStep);
      tockStep = Math.min(tockStep + 1, 9);
    } else sound.tock(Math.max(0, tockStep - 1));
    sinceForward = 0;
  }
  if (ev & EV_BUMP) {
    sound.bwomp();
    sinceBump = 0;
  }
  if (ev & EV_LAND) sinceLand = 0;
  if (ev & EV_ADVANCE) {
    ui.setRows(h.furthest);
    const fresh = reachRow(save, h.furthest);
    if (fresh.length) newLooks.push(...fresh);
    if (h.furthest % BLANKET_EVERY === 0) {
      ui.celebrate();
      sound.refill();
    }
  }
  if (ev & EV_BERRY) {
    sound.plink();
    ui.setMeter(h.meter);
  }
  if (ev & EV_REFILL) {
    sound.refill();
    ui.setCurls(h.curls);
    ui.setMeter(h.meter);
  }
  if (ev & EV_BONK) {
    sound.boing();
    ui.setCurls(h.curls);
    tockStep = 0;
  }
  if (ev & EV_SPLASH) {
    sound.splash();
    ui.setCurls(h.curls);
    tockStep = 0;
  }
  if (ev & EV_WINDMILL) sound.windmill();
  if (ev & EV_NAP) {
    phase = 'over';
    napDelay = 1.1;
    sound.rattle(0, 0);
  }
}

function showEnd(): void {
  const h = world.hog;
  setPad(false);
  const isNewBest = h.furthest > startBest.value && h.furthest > 0;
  if (isNewBest) sound.newBest();
  ui.openEnd(
    { rows: h.furthest, berries: h.berries, best: save.best, newBest: isNewBest, newLooks },
    () => newRun(true),
    () => goHome(),
  );
}

// ---- the loop --------------------------------------------------------------------------

const info: FrameInfo = { nearDist: Infinity, nearPan: 0, nearMiss: false, bell: false };
const frame: FrameState = {
  alpha: 0,
  time: 0,
  dt: 0,
  reduced,
  title: true,
  look: save.look,
  best: save.best,
  sinceLand: 9,
  sinceBump: 9,
};

function loop(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  elapsed += dt;
  pollGamepad();

  if (phase === 'title' || phase === 'play' || phase === 'over') {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      const input = phase === 'play' && pending.length ? pending.shift()! : NONE;
      onEvents(world.tick(input));
    }
  }
  sinceLand += dt;
  sinceBump += dt;
  sinceForward += dt;
  if (sinceForward > 1.2) tockStep = 0;
  if (napDelay > 0) {
    napDelay -= dt;
    if (napDelay <= 0) showEnd();
  }

  frame.alpha = acc;
  frame.time = elapsed;
  frame.dt = dt;
  frame.reduced = reduced;
  frame.title = phase === 'title';
  frame.look = save.look;
  // The pennant marks the best this run is chasing, not a flag that walks along with you.
  frame.best = startBest.value;
  frame.sinceLand = sinceLand;
  frame.sinceBump = sinceBump;
  scene.update(world, frame, info);
  scene.render();

  if (phase === 'play') {
    const level = info.nearDist < 3 ? 1 - info.nearDist / 3 : 0;
    sound.rattle(level, info.nearPan);
    if (info.nearMiss) sound.ruffle();
    bellTimer -= dt;
    if (info.bell && bellTimer <= 0) {
      sound.bell();
      bellTimer = 0.5;
    }
  } else {
    sound.rattle(0, 0);
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// For the headless smoke harness: read-only state, no hooks into the rules.
(window as unknown as { __hedgehop: unknown }).__hedgehop = {
  get phase() {
    return phase;
  },
  get row() {
    return world.hog.row;
  },
  get furthest() {
    return world.hog.furthest;
  },
  get mode() {
    return world.hog.mode;
  },
  get curls() {
    return world.hog.curls;
  },
  get moves() {
    return moves;
  },
  get renderScale() {
    return scene.renderScale;
  },
};
