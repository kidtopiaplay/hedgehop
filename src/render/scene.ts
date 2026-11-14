// The renderer (§9, §12): a quilted play mat on a sunny table, seen straight up the board.
//
// Everything that repeats is one InstancedMesh per type, painted through instanceColor, so a
// busy mat stays around 40 draw calls. Nothing allocates per frame: every pool, matrix and
// colour is made once here and rewritten each frame. Positions come from the rows' clocks —
// the same functions the sim collides with — plus the fraction of a tick not yet simulated.

import {
  AmbientLight,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  BoxGeometry,
  type Texture,
} from 'three';
import {
  BONK_SECONDS,
  COLS,
  FREEZE_SECONDS,
  HOP_SECONDS,
  HOG_HALF,
  HIT_SHRINK,
  SPLASH_SECONDS,
  WALL_LEFT,
  WALL_RIGHT,
} from '../sim/constants.js';
import {
  CELL_BUSH,
  CELL_PAD,
  CELL_SPOOL,
  CELL_TREE,
  TOY_BUS,
  TOY_CAR,
  TOY_DUCK,
  TOY_TRACTOR,
  lampOn,
  moverX,
  slotX,
  trainEta,
  type RowKind,
  type RowSpec,
} from '../sim/rows.js';
import { DOWN, LEFT, RIGHT, type World } from '../sim/world.js';
import * as M from './models.js';
import * as T from './textures.js';

const MAT_CX = COLS / 2;
const STRIP_W = WALL_RIGHT - WALL_LEFT;
/** §7a: the camera always shows 1.5 tiles of approach beyond each side of the mat. */
const APPROACH_FIT = 1.6;

const TOY_TINTS = ['#ff6b4a', '#ffc928', '#5ab4f0', '#6cc24a'].map((c) => new Color(c));
const DUCK_TINT = new Color('#ffd23c');
const LOLLIPOP_TINTS = ['#ff7aa8', '#ffa94d', '#b48cf2', '#7fd1ae'].map((c) => new Color(c));
const BUSH_TINT = new Color('#4fae4f');
const SPOOL_TINTS = ['#ef6f8a', '#5ab4f0', '#ffd23c'].map((c) => new Color(c));
const GRASS_A = new Color('#86c96f');
const GRASS_B = new Color('#73b95e');
const WHITE = new Color('#ffffff');
const LOG_TINTS = ['#ffffff', '#f1e2cc', '#e6d2b5'].map((c) => new Color(c));
const BERRY_RED = new Color('#e8344e');
const LAMP_ON = new Color('#ff3b30');
const LAMP_OFF = new Color('#5a2420');
const CARRIAGE_TINTS = ['#5ab4f0', '#ffc928', '#6cc24a'].map((c) => new Color(c));
const ENGINE_TINT = new Color('#ff6b4a');
const SKY = new Color('#fdf0d5');

const dummy = new Object3D();
const tmpColor = new Color();

class Pool {
  readonly mesh: InstancedMesh;
  n = 0;
  constructor(scene: Scene, geom: BufferGeometry, mat: Material, readonly cap: number) {
    this.mesh = new InstancedMesh(geom, mat, cap);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Allocate instanceColor once.
    this.mesh.setColorAt(0, WHITE);
    scene.add(this.mesh);
  }
  reset(): void {
    this.n = 0;
  }
  push(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1, color: Color = WHITE, rz = 0, rx = 0): void {
    if (this.n >= this.cap) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    this.mesh.setMatrixAt(this.n, dummy.matrix);
    this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  done(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface FrameInfo {
  /** Distance from the hedgehog to the nearest toy in its row or the next (tiles). */
  nearDist: number;
  nearPan: number;
  /** A toy just brushed past (a near miss). */
  nearMiss: boolean;
  /** A crossing lamp is on somewhere in view. */
  bell: boolean;
}

export interface FrameState {
  /** Seconds since the last sim tick (0..DT): the interpolation remainder. */
  alpha: number;
  /** Wall-clock seconds, for idle animation. */
  time: number;
  dt: number;
  reduced: boolean;
  title: boolean;
  look: number;
  best: number;
  /** Seconds since the hedgehog last landed (for the settle bounce). */
  sinceLand: number;
  sinceBump: number;
}

export class Scene3D {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(45, 1, 0.1, 200);
  #camOffset = new Vector3(0, 9, 7);
  #lookAhead = 2.5;
  #camZ = 0;
  #scale = 1;
  #slowTime = 0;
  #fastTime = 0;
  #frameAvg = 16;
  #dpr = 1;
  #width = 1;
  #height = 1;
  /** CSS px at the bottom covered by the arrow pad; the hedgehog sits above it. */
  #inset = 0;

  #ground = new Map<RowKind, Pool>();
  #textures: Texture[] = [];
  #river!: Texture;
  #trees!: Pool;
  #bushes!: Pool;
  #spools!: Pool;
  #pads!: Pool;
  #toys!: Pool[];
  #logs!: Pool;
  #engines!: Pool;
  #carriages!: Pool;
  #posts!: Pool;
  #lamps!: Pool;
  #arms!: Pool;
  #berries!: Pool;
  #shadows!: Pool;
  #stars!: Pool;
  #drops!: Pool;
  #fixed = new Group();
  #hog = new Group();
  #hogBody!: Mesh;
  #hogBall!: Mesh;
  #hogSpines!: Mesh;
  #spinesNormal!: BufferGeometry;
  #spinesGold!: BufferGeometry;
  #looks: (Mesh | null)[] = [];
  #hogBerries!: InstancedMesh;
  #padHat!: Mesh;
  #graceRing!: Mesh;
  #pennant!: Mesh;
  #paw!: Mesh;
  #zs: Sprite[] = [];
  #facing = 0;
  #shownMeter = -1;
  #ruffle = 0;
  #lastNear = Infinity;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'default', alpha: false });
    this.renderer.setClearColor(SKY);
    this.scene.background = SKY;
    this.scene.fog = new Fog(SKY, 20, 40);

    const hemi = new HemisphereLight('#fff8e6', '#9a7a58', 1.5);
    this.scene.add(hemi);
    this.scene.add(new AmbientLight('#ffffff', 0.35));
    const sun = new DirectionalLight('#fff0d2', 1.9);
    sun.position.set(-4, 10, 6);
    this.scene.add(sun);
    this.scene.add(sun.target);

    this.#build();
  }

  #lambert(map?: Texture, vertexColors = true): MeshLambertMaterial {
    const m = new MeshLambertMaterial({ vertexColors });
    if (map) m.map = map;
    return m;
  }

  #build(): void {
    const s = this.scene;
    const strip = new PlaneGeometry(STRIP_W, 1).rotateX(-Math.PI / 2);
    const kinds: [RowKind, Texture][] = [
      ['grass', T.grassTexture()],
      ['road', T.roadTexture()],
      ['river', T.riverTexture()],
      ['pond', T.pondTexture()],
      ['rail', T.railTexture()],
      ['blanket', T.blanketTexture()],
    ];
    for (const [k, tex] of kinds) {
      tex.repeat.set(STRIP_W / T.TEX_TILES, 1);
      this.#textures.push(tex);
      if (k === 'river') this.#river = tex;
      this.#ground.set(k, new Pool(s, strip, this.#lambert(tex, false), 44));
    }

    // The table, the toy-box walls, the dimmed approach beyond the mat and its stitched edge
    // all travel with the camera.
    const tableTex = T.woodTexture('#d6a873', 'rgba(140,90,40,0.18)');
    tableTex.repeat.set(30, 30);
    const table = new Mesh(new PlaneGeometry(240, 240).rotateX(-Math.PI / 2), this.#lambert(tableTex, false));
    table.position.set(MAT_CX, -0.03, 0);
    this.#fixed.add(table);
    const wallTex = T.woodTexture('#f3dcae', 'rgba(170,120,60,0.2)');
    wallTex.repeat.set(1, 20);
    const wallMat = this.#lambert(wallTex, false);
    for (const x of [WALL_LEFT - 0.7, WALL_RIGHT + 0.7]) {
      const wall = new Mesh(new BoxGeometry(1.4, 2.4, 90), wallMat);
      wall.position.set(x, 1.2, -30);
      this.#fixed.add(wall);
      const trim = new Mesh(new BoxGeometry(1.5, 0.25, 90), this.#lambert(undefined, false));
      (trim.material as MeshLambertMaterial).color.set('#7fc3e8');
      trim.position.set(x, 2.45, -30);
      this.#fixed.add(trim);
    }
    const shadeMat = new MeshBasicMaterial({ color: '#2b2016', transparent: true, opacity: 0.16, depthWrite: false });
    const leftW = 0 - WALL_LEFT;
    const shadeL = new Mesh(new PlaneGeometry(leftW, 90).rotateX(-Math.PI / 2), shadeMat);
    shadeL.position.set(WALL_LEFT + leftW / 2, 0.006, -30);
    const shadeR = new Mesh(new PlaneGeometry(leftW, 90).rotateX(-Math.PI / 2), shadeMat);
    shadeR.position.set(COLS + leftW / 2, 0.006, -30);
    this.#fixed.add(shadeL, shadeR);
    const borderTex = T.borderTexture();
    borderTex.repeat.set(1, 90);
    const borderMat = new MeshBasicMaterial({ map: borderTex, transparent: true, depthWrite: false });
    for (const x of [0, COLS]) {
      const b = new Mesh(new PlaneGeometry(0.12, 90).rotateX(-Math.PI / 2), borderMat);
      b.position.set(x, 0.012, -30);
      this.#fixed.add(b);
    }
    s.add(this.#fixed);

    const vc = this.#lambert();
    this.#trees = new Pool(s, M.lollipopGeometry(), vc, 500);
    this.#bushes = new Pool(s, M.bushGeometry(), vc, 500);
    this.#spools = new Pool(s, M.spoolGeometry(), vc, 500);
    this.#pads = new Pool(s, M.padGeometry(), vc, 300);
    this.#toys = [
      new Pool(s, M.carGeometry(), vc, 200),
      new Pool(s, M.busGeometry(), vc, 120),
      new Pool(s, M.tractorGeometry(), vc, 160),
      new Pool(s, M.duckGeometry(), vc, 160),
    ];
    this.#logs = new Pool(s, M.logGeometry(), vc, 300);
    this.#engines = new Pool(s, M.engineGeometry(), vc, 24);
    this.#carriages = new Pool(s, M.carriageGeometry(), vc, 120);
    this.#posts = new Pool(s, M.postGeometry(), vc, 48);
    this.#lamps = new Pool(s, new BoxGeometry(0.13, 0.13, 0.04), new MeshBasicMaterial(), 96);
    this.#arms = new Pool(s, M.armGeometry(), vc, 48);
    this.#berries = new Pool(s, M.berryGeometry(), vc, 80);
    const blob = T.blobTexture();
    this.#shadows = new Pool(
      s,
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }),
      900,
    );
    this.#stars = new Pool(s, M.starGeometry(), new MeshBasicMaterial({ vertexColors: true }), 4);
    this.#drops = new Pool(s, M.dropletGeometry(), vc, 14);

    // The hedgehog.
    this.#hogBody = new Mesh(M.bodyGeometry(), vc);
    this.#hogBall = new Mesh(M.ballGeometry(), vc);
    this.#spinesNormal = M.spinesGeometry(false);
    this.#spinesGold = M.spinesGeometry(true);
    this.#hogSpines = new Mesh(this.#spinesNormal, vc);
    this.#hog.add(this.#hogBody, this.#hogBall, this.#hogSpines);
    for (let i = 0; i < 5; i++) {
      const g = M.lookGeometry(i);
      const mesh = g ? new Mesh(g, vc) : null;
      if (mesh) {
        mesh.visible = false;
        this.#hog.add(mesh);
      }
      this.#looks.push(mesh);
    }
    this.#hogBerries = new InstancedMesh(M.berryGeometry(), vc, 9);
    this.#hogBerries.frustumCulled = false;
    for (let i = 0; i < 9; i++) {
      const a = -1.1 + (i % 5) * 0.55;
      const up = i < 5 ? 0.6 : 0.45;
      dummy.position.set(Math.sin(a) * 0.3, up, 0.08 + Math.cos(a) * 0.12 + (i < 5 ? 0 : 0.14));
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.55);
      dummy.updateMatrix();
      this.#hogBerries.setMatrixAt(i, dummy.matrix);
      this.#hogBerries.setColorAt(i, BERRY_RED);
    }
    this.#hogBerries.count = 0;
    this.#hog.add(this.#hogBerries);
    this.#padHat = new Mesh(M.padGeometry(), vc);
    this.#padHat.scale.setScalar(0.55);
    this.#padHat.position.set(0, 0.62, -0.05);
    this.#padHat.visible = false;
    this.#hog.add(this.#padHat);
    s.add(this.#hog);

    this.#graceRing = new Mesh(
      new RingGeometry(0.38, 0.48, 28).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide }),
    );
    s.add(this.#graceRing);
    this.#pennant = new Mesh(M.pennantGeometry(), vc);
    s.add(this.#pennant);
    this.#paw = new Mesh(
      new PlaneGeometry(0.6, 0.6).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ map: T.pawTexture(), transparent: true, depthWrite: false }),
    );
    s.add(this.#paw);
    const zMat = new SpriteMaterial({ map: T.zTexture(), transparent: true, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const sp = new Sprite(zMat);
      sp.visible = false;
      this.#zs.push(sp);
      s.add(sp);
    }
  }

  resize(width: number, height: number): void {
    this.#width = Math.max(1, width);
    this.#height = Math.max(1, height);
    this.#dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.#dpr * this.#scale);
    this.renderer.setSize(this.#width, this.#height, false);
    this.#solveCamera();
  }

  /**
   * §10: in portrait or landscape the camera fits the 9-column mat plus 1.5 tiles a side
   * and at least 7 rows ahead — no letterbox, no rotate prompt. Pull back along a fixed pitch
   * until every constraint holds.
   */
  #solveCamera(): void {
    const aspect = this.#width / this.#height;
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = aspect < 0.8 ? 46 : 36;
    cam.updateProjectionMatrix();
    const pitch = aspect < 0.8 ? 1.0 : 0.95;
    const p = new Vector3();
    const place = (d: number, look: number) => {
      cam.position.set(MAT_CX, Math.sin(pitch) * d, -look + Math.cos(pitch) * d);
      cam.lookAt(MAT_CX, 0, -look);
      cam.updateMatrixWorld(true);
    };
    const y = (z: number) => p.set(MAT_CX, 0, z).project(cam).y;
    let d = 6;
    let look = 2;
    for (; d < 90; d += 0.25) {
      // Keep the hedgehog low on the screen: a row and a half behind it sits at the bottom.
      let lo = -3;
      let hi = 20;
      for (let k = 0; k < 30; k++) {
        look = (lo + hi) / 2;
        place(d, look);
        if (y(1.7) > -0.9 + (2 * this.#inset) / this.#height) lo = look;
        else hi = look;
      }
      place(d, look);
      const left = p.set(-APPROACH_FIT, 0, 0).project(cam).x;
      const right = p.set(COLS + APPROACH_FIT, 0, 0).project(cam).x;
      // At least 7 rows ahead, below the HUD.
      if (left >= -0.98 && right <= 0.98 && y(-7.6) <= 0.74) break;
    }
    this.#lookAhead = look;
    this.#camOffset.set(0, Math.sin(pitch) * d, Math.cos(pitch) * d);
    // Fog hides the recycling seam (§12): clear to ~11 rows ahead, gone by ~25.
    const dist = (k: number) => Math.hypot(Math.sin(pitch) * d, Math.cos(pitch) * d - look + k);
    const fog = this.scene.fog as Fog;
    fog.near = dist(11);
    fog.far = dist(25);
    cam.far = dist(30) + 20;
    cam.updateProjectionMatrix();
  }

  setBottomInset(px: number): void {
    if (px === this.#inset) return;
    this.#inset = px;
    this.#solveCamera();
  }

  /** §12: the frame-time governor drops the render scale to 0.75 on slow devices. */
  #govern(dt: number): void {
    const ms = dt * 1000;
    if (ms <= 0 || ms > 250) return;
    this.#frameAvg += (ms - this.#frameAvg) * 0.05;
    if (this.#scale === 1) {
      this.#slowTime = this.#frameAvg > 24 ? this.#slowTime + dt : 0;
      if (this.#slowTime > 2) {
        this.#scale = 0.75;
        this.renderer.setPixelRatio(this.#dpr * this.#scale);
        this.renderer.setSize(this.#width, this.#height, false);
        this.#fastTime = 0;
      }
    } else {
      this.#fastTime = this.#frameAvg < 13 ? this.#fastTime + dt : 0;
      if (this.#fastTime > 6) {
        this.#scale = 1;
        this.renderer.setPixelRatio(this.#dpr);
        this.renderer.setSize(this.#width, this.#height, false);
        this.#slowTime = 0;
      }
    }
  }

  get renderScale(): number {
    return this.#scale;
  }

  /** Snap the camera to the hedgehog (new run, home). */
  snap(world: World): void {
    this.#camZ = -world.hog.row;
  }

  update(world: World, st: FrameState, info: FrameInfo): void {
    this.#govern(st.dt);
    const h = world.hog;
    const tvis = (r: RowSpec) => r.clock + (h.mode === 'freeze' || h.mode === 'nap' ? 0 : st.alpha * world.rate(r));

    // ---- hedgehog visual position ----
    let hx = h.x;
    let hrow = h.row;
    let hy = 0;
    let curled = false;
    let roll = 0;
    let wobble = 0;
    let stars = false;
    let starStatic = false;
    let drops = -1;
    let hat = false;
    let squash = 1;
    const surface = (row: number): number => {
      if (!world.has(row)) return 0;
      const k = world.row(row).kind;
      return k === 'river' ? 0.3 : k === 'pond' ? 0.05 : 0;
    };
    if (h.mode === 'hop') {
      const tv = Math.min(1, h.hopT + st.alpha / HOP_SECONDS);
      const r = world.row(h.row);
      hx = h.hopOnLog ? slotX(r, h.log, h.fromSlot + (h.toSlot - h.fromSlot) * tv, tvis(r)) : h.fromX + (h.toX - h.fromX) * tv;
      hrow = h.fromRow + (h.toRow - h.fromRow) * tv;
      hy = surface(h.fromRow) * (1 - tv) + surface(h.toRow) * tv + Math.sin(Math.PI * tv) * 0.42;
      squash = 1 + Math.sin(Math.PI * tv) * 0.08;
    } else if (h.mode === 'idle') {
      if (h.log >= 0) {
        const r = world.row(h.row);
        hx = slotX(r, h.log, h.slot, tvis(r));
      }
      hy = surface(h.row);
      if (st.sinceLand < 0.14) squash = 1 - Math.sin((st.sinceLand / 0.14) * Math.PI) * 0.14; // settle bounce
      if (h.windmill > 0) wobble = Math.sin(st.time * 32) * 0.35;
    } else if (h.mode === 'freeze') {
      hx = h.oopsX;
      hrow = h.oopsRow;
      curled = true;
      const f = 1 - h.timer / FREEZE_SECONDS;
      squash = 1 - f * 0.1;
    } else if (h.mode === 'bonk') {
      const p = 1 - (h.timer - st.alpha) / BONK_SECONDS;
      const sx = h.safeCol + 0.5;
      if (p < 0.12) {
        hx = h.oopsX;
        hrow = h.oopsRow;
        curled = true;
      } else if (p < 0.68) {
        const a = (p - 0.12) / 0.56;
        const e = a * a * (3 - 2 * a);
        hx = h.oopsX + (sx - h.oopsX) * e;
        hrow = h.oopsRow + (h.safeRow - h.oopsRow) * e;
        hy = Math.sin(Math.PI * a) * (1.2 + Math.abs(h.oopsRow - h.safeRow) * 0.25);
        curled = true;
        roll = a * Math.PI * 4;
      } else {
        hx = sx;
        hrow = h.safeRow;
        const a = (p - 0.68) / 0.32;
        curled = a < 0.35;
        wobble = a >= 0.35 ? Math.sin(a * 40) * 0.25 * (1 - a) : 0;
      }
      stars = p > 0.12;
      starStatic = st.reduced;
    } else if (h.mode === 'splash') {
      const p = 1 - (h.timer - st.alpha) / SPLASH_SECONDS;
      const sx = h.safeCol + 0.5;
      if (p < 0.3) {
        hx = h.oopsX;
        hrow = h.oopsRow;
        hy = -0.35 * Math.min(1, p / 0.12);
        drops = p / 0.3;
      } else if (p < 0.78) {
        const a = (p - 0.3) / 0.48;
        hx = h.oopsX + (sx - h.oopsX) * a;
        hrow = h.oopsRow + (h.safeRow - h.oopsRow) * a;
        hy = -0.12 + Math.sin(a * Math.PI * 6) * 0.04 + a * 0.12;
        hat = true;
      } else {
        hx = sx;
        hrow = h.safeRow;
        const a = (p - 0.78) / 0.22;
        wobble = Math.sin(a * 44) * 0.3 * (1 - a);
        hat = a < 0.5;
      }
    } else if (h.mode === 'nap') {
      curled = true;
      hy = 0;
    }

    // Facing follows the last hop (§9: up the screen is forward).
    if (h.mode === 'hop') {
      this.#facing = h.hopDir === DOWN ? Math.PI : h.hopDir === LEFT ? Math.PI / 2 : h.hopDir === RIGHT ? -Math.PI / 2 : 0;
    }
    const hz = -hrow;
    this.#hog.position.set(hx, hy, hz);
    this.#hog.rotation.set(curled ? roll : 0, curled ? 0 : this.#facing, wobble);
    const nap = h.mode === 'nap';
    const breathe = nap ? 1 + Math.sin(st.time * 2.2) * 0.04 : 1;
    const bumpNod = st.sinceBump < 0.18 ? Math.sin((st.sinceBump / 0.18) * Math.PI) * 0.12 : 0;
    const S = 1.3;
    this.#hog.scale.set(S * (curled ? 1.05 * breathe : 1), S * (curled ? 0.92 : squash) * breathe, S * (curled ? 1.05 : 1 + bumpNod));
    this.#hogBody.visible = !curled;
    this.#hogBall.visible = curled;
    this.#hogSpines.geometry = st.look === 5 ? this.#spinesGold : this.#spinesNormal;
    if (curled) this.#hogSpines.rotation.set(0.5, 0, 0);
    else this.#hogSpines.rotation.set(0, 0, 0);
    // §4: a near miss ruffles the spines.
    if (this.#ruffle > 0) {
      this.#ruffle -= st.dt;
      const k = 1 + Math.sin(st.time * 60) * 0.06 * (this.#ruffle / 0.3);
      this.#hogSpines.scale.set(k, 1 + (k - 1) * 1.5, k);
    } else this.#hogSpines.scale.set(1, 1, 1);
    for (let i = 0; i < this.#looks.length; i++) {
      const m = this.#looks[i];
      if (m) m.visible = !curled && st.look === i;
    }
    if (this.#shownMeter !== h.meter) {
      this.#shownMeter = h.meter;
      this.#hogBerries.count = Math.min(9, h.meter);
    }
    this.#padHat.visible = hat;
    this.#graceRing.visible = h.grace > 0 && h.mode === 'idle';
    if (this.#graceRing.visible) {
      this.#graceRing.position.set(hx, hy + 0.02, hz);
      (this.#graceRing.material as MeshBasicMaterial).opacity = 0.25 + 0.35 * (h.grace / 1.2);
    }

    // ---- camera: glides to the hedgehog, never moves on its own (§7a) ----
    const targetZ = -hrow;
    const k = st.reduced ? 22 : 7;
    this.#camZ += (targetZ - this.#camZ) * (1 - Math.exp(-st.dt * k));
    this.camera.position.set(MAT_CX + this.#camOffset.x, this.#camOffset.y, this.#camZ - this.#lookAhead + this.#camOffset.z);
    this.camera.lookAt(MAT_CX, 0, this.#camZ - this.#lookAhead);
    this.#fixed.position.z = this.#camZ;

    // ---- rows ----
    const camRow = Math.round(-this.#camZ);
    const lo = Math.max(world.firstRow, camRow - 5);
    const hi = Math.min(world.lastRow, camRow + 28);
    for (const p of this.#ground.values()) p.reset();
    for (const p of [this.#trees, this.#bushes, this.#spools, this.#pads, this.#logs, this.#engines, this.#carriages, this.#posts, this.#lamps, this.#arms, this.#berries, this.#shadows, this.#stars, this.#drops, ...this.#toys]) p.reset();

    info.nearDist = Infinity;
    info.nearPan = 0;
    info.nearMiss = false;
    info.bell = false;
    const waterT = st.reduced ? 0 : st.time;
    this.#river.offset.x = (waterT * 0.05) % 1;

    for (let i = lo; i <= hi; i++) {
      if (!world.has(i)) continue;
      const r = world.row(i);
      const z = -i;
      const tau = tvis(r);
      const ground = this.#ground.get(r.kind)!;
      ground.push(MAT_CX + (WALL_LEFT + WALL_RIGHT - COLS) / 2, 0, z, 0, 1, 1, 1, r.kind === 'grass' ? (i % 2 ? GRASS_A : GRASS_B) : WHITE);

      if (r.kind === 'grass' || r.kind === 'blanket') {
        for (let c = 0; c < COLS; c++) this.#decor(r.cells[c]!, c + 0.5, z, i, c);
        if (r.kind === 'grass' && i >= 0) {
          // Margin decor: only for looks, never on the mat.
          for (let k2 = 0; k2 < 4; k2++) {
            const hv = hash(i, k2);
            if (hv < 0.45) continue;
            const side = k2 < 2 ? -1 : 1;
            const x = side < 0 ? -1.2 - hash(i, k2 + 9) * 8.5 : COLS + 1.2 + hash(i, k2 + 9) * 8.5;
            this.#decor(1 + Math.floor(hash(i, k2 + 20) * 3), x, z, i, k2 + 30);
          }
        }
      } else if (r.kind === 'pond') {
        for (let c = 0; c < COLS; c++) {
          if (r.cells[c] === CELL_PAD) this.#pads.push(c + 0.5, 0, z, hash(i, c) * 6.28);
        }
      } else if (r.kind === 'road') {
        for (let m = 0; m < r.moverCount; m++) {
          const mv = r.movers[m]!;
          const x0 = moverX(r, m, tau);
          if (x0 > WALL_RIGHT + 0.5 || x0 + mv.len < WALL_LEFT - 0.5) continue;
          const cx = x0 + mv.len / 2;
          const bob = Math.abs(Math.sin(st.time * 9 + m * 1.7 + i)) * 0.035;
          const tint = mv.type === TOY_DUCK ? DUCK_TINT : TOY_TINTS[mv.tint % 4]!;
          const pool = this.#toys[mv.type === TOY_CAR ? 0 : mv.type === TOY_BUS ? 1 : mv.type === TOY_TRACTOR ? 2 : 3]!;
          // Rocking: a toy that just bonked the hedgehog rocks and rolls on.
          const rock = h.mode !== 'idle' && h.mode !== 'hop' && i === h.oopsRow ? Math.sin(st.time * 18) * 0.06 : 0;
          pool.push(cx, bob, z, r.dir === 1 ? 0 : Math.PI, 1, 1, 1, tint, rock);
          this.#shadows.push(cx, 0.01, z + 0.05, 0, mv.len * 1.05, 1, 0.95);
          // Near-miss and rattle bookkeeping.
          if (Math.abs(i - h.row) <= 1) {
            const inset = (mv.len * HIT_SHRINK) / 2;
            const gap = Math.max(x0 + inset - (hx + HOG_HALF), hx - HOG_HALF - (x0 + mv.len - inset));
            const dist = Math.max(0, gap);
            if (dist < info.nearDist) {
              info.nearDist = dist + Math.abs(i - h.row) * 0.8;
              info.nearPan = Math.max(-1, Math.min(1, (cx - hx) / 5));
            }
            if (i === h.row && gap > 0 && gap < 0.3 && (h.mode === 'idle' || h.mode === 'hop')) info.nearMiss = true;
          }
        }
      } else if (r.kind === 'river') {
        for (let m = 0; m < r.moverCount; m++) {
          const mv = r.movers[m]!;
          const x0 = moverX(r, m, tau);
          if (x0 > WALL_RIGHT + 0.5 || x0 + mv.len < WALL_LEFT - 0.5) continue;
          const bob = st.reduced ? 0 : Math.sin(st.time * 2 + m + i) * 0.02;
          this.#logs.push(x0 + mv.len / 2, bob, z, 0, mv.len, 1, 1, LOG_TINTS[mv.tint % 3]!);
        }
        for (let b = 0; b < r.berryCount; b++) {
          const be = r.berries[b]!;
          if (be.taken) continue;
          const x = slotX(r, be.mover, be.col, tau);
          if (x < WALL_LEFT || x > WALL_RIGHT) continue;
          this.#berries.push(x, 0.32 + Math.sin(st.time * 3 + b) * 0.03, z, st.time, 1, 1, 1, BERRY_RED);
        }
      } else if (r.kind === 'rail') {
        this.#rail(r, i, z, tau, st, info);
      }
      if (r.kind !== 'river') {
        for (let b = 0; b < r.berryCount; b++) {
          const be = r.berries[b]!;
          if (be.taken) continue;
          this.#berries.push(be.col + 0.5, (r.kind === 'pond' ? 0.06 : 0) + Math.sin(st.time * 3 + b) * 0.03, z, st.time, 1, 1, 1, BERRY_RED);
        }
      }
    }

    // Hedgehog shadow, stars, droplets.
    const shadowScale = Math.max(0.4, 0.75 - hy * 0.25);
    if (hy > -0.1) this.#shadows.push(hx, (h.log >= 0 ? 0.3 : 0) + 0.015, hz, 0, shadowScale, 1, shadowScale);
    if (stars) {
      if (starStatic) this.#stars.push(hx, hy + 0.9, hz, 0, 1.4, 1.4, 1.4);
      else {
        for (let k3 = 0; k3 < 3; k3++) {
          const a = st.time * 6 + (k3 * Math.PI * 2) / 3;
          this.#stars.push(hx + Math.cos(a) * 0.35, hy + 0.8, hz + Math.sin(a) * 0.35, a);
        }
      }
    }
    if (drops >= 0) {
      for (let k3 = 0; k3 < 12; k3++) {
        const a = (k3 / 12) * Math.PI * 2;
        const rr = 0.15 + drops * 0.6;
        this.#drops.push(h.oopsX + Math.cos(a) * rr, Math.sin(drops * Math.PI) * (0.5 + (k3 % 3) * 0.15), -h.oopsRow + Math.sin(a) * rr * 0.7);
      }
    }

    for (const p of this.#ground.values()) p.done();
    for (const p of [this.#trees, this.#bushes, this.#spools, this.#pads, this.#logs, this.#engines, this.#carriages, this.#posts, this.#lamps, this.#arms, this.#berries, this.#shadows, this.#stars, this.#drops, ...this.#toys]) p.done();

    if (info.nearMiss && this.#lastNear >= 0.3) this.#ruffle = 0.3;
    this.#lastNear = info.nearMiss ? 0 : 1;

    // Pennant at the best row (§5: "far" needs no number).
    const showPennant = st.best > 0 && st.best >= lo && st.best <= hi;
    this.#pennant.visible = showPennant;
    if (showPennant) this.#pennant.position.set(-0.75, 0, -st.best);

    // The pulsing paw print on the tile ahead (§3), title only.
    this.#paw.visible = st.title && h.mode === 'idle';
    if (this.#paw.visible) {
      this.#paw.position.set(h.col + 0.5, 0.02, -(h.row + 1));
      const pulse = st.reduced ? 0.8 : 0.45 + 0.45 * (0.5 + 0.5 * Math.sin(st.time * 4));
      (this.#paw.material as MeshBasicMaterial).opacity = pulse;
    }

    // z bubbles for the nap (§8).
    for (let k4 = 0; k4 < this.#zs.length; k4++) {
      const sp = this.#zs[k4]!;
      sp.visible = nap;
      if (!nap) continue;
      const ph = ((st.time * 0.5 + k4 / 3) % 1 + 1) % 1;
      sp.position.set(hx + 0.25 + ph * 0.4, 0.7 + ph * 1.2, hz);
      const sc = 0.18 + ph * 0.22;
      sp.scale.set(sc, sc, sc);
      sp.material.opacity = 1 - ph;
    }
  }

  #decor(code: number, x: number, z: number, row: number, c: number): void {
    if (code === 0) return;
    const rot = hash(row, c + 50) * 6.28;
    if (code === CELL_TREE) {
      this.#trees.push(x, 0, z, rot * 0.2, 1, 1, 1, LOLLIPOP_TINTS[Math.floor(hash(row, c) * 4)]!);
      this.#shadows.push(x, 0.01, z, 0, 0.75, 1, 0.75);
    } else if (code === CELL_BUSH) {
      tmpColor.copy(BUSH_TINT).offsetHSL(hash(row, c) * 0.06 - 0.03, 0, 0);
      this.#bushes.push(x, 0, z, rot, 1, 1, 1, tmpColor);
      this.#shadows.push(x, 0.01, z, 0, 0.95, 1, 0.8);
    } else if (code === CELL_SPOOL) {
      this.#spools.push(x, 0, z, rot, 1, 1, 1, SPOOL_TINTS[Math.floor(hash(row, c) * 3)]!);
      this.#shadows.push(x, 0.01, z, 0, 0.7, 1, 0.7);
    }
  }

  #rail(r: RowSpec, i: number, z: number, tau: number, st: FrameState, info: FrameInfo): void {
    const on = lampOn(r, tau);
    if (on) info.bell = true;
    // Barrier arms drop over the first half-second of the warning.
    const eta = trainEta(r, tau);
    const sinceOn = on ? Math.max(0, r.warn - eta) : 0;
    const drop = on ? (eta > r.warn + 0.01 ? 1 : Math.min(1, sinceOn / 0.5)) : 0;
    const blink = Math.floor(st.time * 5) % 2 === 0;
    for (const side of [-1, 1]) {
      const px = side < 0 ? -0.8 : COLS + 0.8;
      const pz = z + 0.4;
      this.#posts.push(px, 0, pz, 0);
      this.#shadows.push(px, 0.01, pz, 0, 0.45, 1, 0.45);
      this.#lamps.push(px - 0.13, 0.95, pz + 0.07, 0, 1, 1, 1, on && blink ? LAMP_ON : LAMP_OFF);
      this.#lamps.push(px + 0.13, 0.95, pz + 0.07, 0, 1, 1, 1, on && !blink ? LAMP_ON : LAMP_OFF);
      const angle = (Math.PI / 2) * (1 - drop);
      // Left arm reaches right across the mat's edge, right arm reaches left.
      this.#arms.push(px, 0.7, pz + 0.1, side < 0 ? 0 : Math.PI, 1, 1, 1, WHITE, angle);
    }
    const mv = r.movers[0]!;
    const x0 = moverX(r, 0, tau);
    if (x0 > WALL_RIGHT + 1 || x0 + mv.len < WALL_LEFT - 1) return;
    const front = r.dir === 1 ? x0 + mv.len : x0;
    const back = r.dir === 1 ? -1 : 1;
    const ry = r.dir === 1 ? 0 : Math.PI;
    this.#engines.push(front + back * 1.3, 0, z, ry, 1, 1, 1, ENGINE_TINT);
    const n = Math.floor((mv.len - 2.6) / 2.45);
    for (let k = 0; k < n; k++) {
      const cx = front + back * (2.6 + 0.05 + 1.2 + k * 2.45);
      this.#carriages.push(cx, 0, z, ry, 1, 1, 1, CARRIAGE_TINTS[(k + i) % 3]!);
    }
    this.#shadows.push(x0 + mv.len / 2, 0.01, z, 0, mv.len, 1, 0.95);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
