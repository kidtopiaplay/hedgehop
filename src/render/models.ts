// Toy-box geometry, built from primitives and merged with vertex colours (§9, §12). Painted
// parts are white so instanceColor tints them; wheels and details carry their own darker
// colour. Toys have no faces and no headlights, so nothing stares at you.

import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  BoxGeometry,
  OctahedronGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const m4 = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const v = new Vector3();
const s = new Vector3();

export interface Part {
  g: BufferGeometry;
  color: string | number;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  /** Per-vertex colour by height: [colour at the top, threshold in local y]. */
  tip?: [string | number, number];
}

function prep(p: Part): BufferGeometry {
  const g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  const base = new Color(p.color);
  const tip = p.tip ? new Color(p.tip[0]) : null;
  const cols: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const c = tip && pos.getY(i) > p.tip![1] ? tip : base;
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(cols, 3));
  e.set(...(p.rot ?? [0, 0, 0]));
  q.setFromEuler(e);
  v.set(...(p.pos ?? [0, 0, 0]));
  s.set(...(p.scale ?? [1, 1, 1]));
  m4.compose(v, q, s);
  g.applyMatrix4(m4);
  return g;
}

export function merge(parts: Part[]): BufferGeometry {
  const g = mergeGeometries(parts.map(prep), false);
  if (!g) throw new Error('merge failed');
  g.computeBoundingSphere();
  return g;
}

const WHITE = '#ffffff';
const WHEEL = '#3b3330';
const HUB = '#e8e0d0';
const GLASS = '#fff4dc';

function wheel(x: number, z: number, r: number, w = 0.12): Part[] {
  return [
    { g: new CylinderGeometry(r, r, w, 16), color: WHEEL, pos: [x, r, z], rot: [Math.PI / 2, 0, 0] },
    { g: new CylinderGeometry(r * 0.45, r * 0.45, w + 0.02, 10), color: HUB, pos: [x, r, z], rot: [Math.PI / 2, 0, 0] },
  ];
}

/** Toys are modelled along +x, centred on x = 0, sitting on y = 0. Length matches TOY_LEN. */
export function carGeometry(): BufferGeometry {
  return merge([
    { g: new RoundedBoxGeometry(1.3, 0.34, 0.66, 3, 0.1), color: WHITE, pos: [0, 0.34, 0] },
    { g: new RoundedBoxGeometry(0.7, 0.3, 0.58, 3, 0.1), color: GLASS, pos: [-0.08, 0.6, 0] },
    { g: new RoundedBoxGeometry(0.74, 0.08, 0.62, 2, 0.03), color: WHITE, pos: [-0.08, 0.76, 0] },
    ...wheel(0.4, 0.33, 0.19),
    ...wheel(0.4, -0.33, 0.19),
    ...wheel(-0.4, 0.33, 0.19),
    ...wheel(-0.4, -0.33, 0.19),
  ]);
}

export function busGeometry(): BufferGeometry {
  const parts: Part[] = [
    { g: new RoundedBoxGeometry(2.4, 0.62, 0.72, 3, 0.12), color: WHITE, pos: [0, 0.52, 0] },
    { g: new RoundedBoxGeometry(2.2, 0.18, 0.74, 2, 0.06), color: GLASS, pos: [0, 0.66, 0] },
    { g: new RoundedBoxGeometry(2.3, 0.08, 0.66, 2, 0.03), color: WHITE, pos: [0, 0.86, 0] },
  ];
  for (const x of [0.8, -0.8]) parts.push(...wheel(x, 0.36, 0.2), ...wheel(x, -0.36, 0.2));
  return merge(parts);
}

export function tractorGeometry(): BufferGeometry {
  return merge([
    { g: new RoundedBoxGeometry(0.9, 0.34, 0.5, 3, 0.08), color: WHITE, pos: [0.25, 0.42, 0] },
    { g: new RoundedBoxGeometry(0.5, 0.5, 0.56, 3, 0.08), color: WHITE, pos: [-0.35, 0.62, 0] },
    { g: new RoundedBoxGeometry(0.42, 0.22, 0.6, 2, 0.06), color: GLASS, pos: [-0.35, 0.74, 0] },
    { g: new CylinderGeometry(0.05, 0.05, 0.3, 8), color: WHEEL, pos: [0.5, 0.72, 0] },
    ...wheel(-0.4, 0.34, 0.32, 0.16),
    ...wheel(-0.4, -0.34, 0.32, 0.16),
    ...wheel(0.48, 0.3, 0.17),
    ...wheel(0.48, -0.3, 0.17),
  ]);
}

/** A pull-along duck on wheels. */
export function duckGeometry(): BufferGeometry {
  return merge([
    { g: new SphereGeometry(0.34, 16, 12), color: WHITE, pos: [-0.05, 0.4, 0], scale: [1.3, 0.85, 1] },
    { g: new SphereGeometry(0.2, 14, 10), color: WHITE, pos: [0.3, 0.72, 0] },
    { g: new ConeGeometry(0.09, 0.2, 10), color: '#ff9a3c', pos: [0.52, 0.7, 0], rot: [0, 0, -Math.PI / 2] },
    { g: new ConeGeometry(0.12, 0.22, 8), color: WHITE, pos: [-0.45, 0.55, 0], rot: [0, 0, Math.PI / 3] },
    { g: new BoxGeometry(0.8, 0.06, 0.4), color: '#c98a4b', pos: [0, 0.16, 0] },
    ...wheel(0.25, 0.24, 0.1, 0.06),
    ...wheel(0.25, -0.24, 0.1, 0.06),
    ...wheel(-0.25, 0.24, 0.1, 0.06),
    ...wheel(-0.25, -0.24, 0.1, 0.06),
  ]);
}

/** Train engine, 2.6 long, nose towards +x. */
export function engineGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.3, 0.3, 1.5, 16), color: WHITE, pos: [0.35, 0.56, 0], rot: [0, 0, Math.PI / 2] },
    { g: new RoundedBoxGeometry(0.9, 0.8, 0.72, 3, 0.1), color: WHITE, pos: [-0.75, 0.66, 0] },
    { g: new RoundedBoxGeometry(1.05, 0.08, 0.82, 2, 0.03), color: '#3b3330', pos: [-0.75, 1.08, 0] },
    { g: new CylinderGeometry(0.12, 0.09, 0.4, 10), color: '#3b3330', pos: [0.75, 0.95, 0] },
    { g: new BoxGeometry(2.5, 0.14, 0.7), color: '#3b3330', pos: [0, 0.24, 0] },
    ...wheel(0.75, 0.33, 0.18),
    ...wheel(0.75, -0.33, 0.18),
    ...wheel(0.05, 0.33, 0.18),
    ...wheel(0.05, -0.33, 0.18),
    ...wheel(-0.85, 0.33, 0.22),
    ...wheel(-0.85, -0.33, 0.22),
  ]);
}

/** A carriage, 2.4 long. */
export function carriageGeometry(): BufferGeometry {
  return merge([
    { g: new RoundedBoxGeometry(2.3, 0.6, 0.74, 3, 0.1), color: WHITE, pos: [0, 0.6, 0] },
    { g: new RoundedBoxGeometry(2.4, 0.08, 0.8, 2, 0.03), color: GLASS, pos: [0, 0.94, 0] },
    { g: new BoxGeometry(2.3, 0.12, 0.66), color: '#3b3330', pos: [0, 0.24, 0] },
    ...wheel(0.75, 0.33, 0.18),
    ...wheel(0.75, -0.33, 0.18),
    ...wheel(-0.75, 0.33, 0.18),
    ...wheel(-0.75, -0.33, 0.18),
  ]);
}

/** A log one tile long along x; scaled to its length per instance. */
export function logGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.32, 0.32, 0.96, 14, 1), color: '#a8743e', pos: [0, 0.12, 0], rot: [0, 0, Math.PI / 2] },
    { g: new CylinderGeometry(0.26, 0.26, 0.98, 14, 1), color: '#e8c08a', pos: [0, 0.12, 0], rot: [0, 0, Math.PI / 2] },
  ]);
}

export function padGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.4, 0.42, 0.05, 20, 1, false, 0.35, Math.PI * 2 - 0.7), color: '#61be5f', pos: [0, 0.03, 0] },
    { g: new CylinderGeometry(0.06, 0.06, 0.06, 6), color: '#8fd884', pos: [0, 0.05, 0] },
  ]);
}

export function lollipopGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.06, 0.07, 0.6, 8), color: '#f4ead2', pos: [0, 0.3, 0] },
    { g: new SphereGeometry(0.32, 16, 12), color: WHITE, pos: [0, 0.82, 0] },
    { g: new TorusGeometry(0.2, 0.045, 6, 18), color: '#ffffff', pos: [0, 0.82, 0.24], scale: [1, 1, 0.6] },
  ]);
}

export function bushGeometry(): BufferGeometry {
  return merge([
    { g: new SphereGeometry(0.3, 12, 10), color: WHITE, pos: [0, 0.28, 0] },
    { g: new SphereGeometry(0.24, 12, 10), color: WHITE, pos: [0.24, 0.22, 0.08] },
    { g: new SphereGeometry(0.22, 12, 10), color: WHITE, pos: [-0.22, 0.2, -0.06] },
    { g: new SphereGeometry(0.06, 8, 6), color: '#ff7aa8', pos: [0.05, 0.56, 0.12] },
    { g: new SphereGeometry(0.05, 8, 6), color: '#fff27a', pos: [-0.2, 0.4, 0.18] },
  ]);
}

export function spoolGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.3, 0.3, 0.1, 18), color: '#d9a35c', pos: [0, 0.05, 0] },
    { g: new CylinderGeometry(0.24, 0.24, 0.42, 18), color: WHITE, pos: [0, 0.31, 0] },
    { g: new CylinderGeometry(0.3, 0.3, 0.1, 18), color: '#d9a35c', pos: [0, 0.57, 0] },
  ]);
}

export function berryGeometry(): BufferGeometry {
  const parts: Part[] = [{ g: new SphereGeometry(0.11, 10, 8), color: WHITE, pos: [0, 0.18, 0] }];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    parts.push({ g: new SphereGeometry(0.065, 8, 6), color: WHITE, pos: [Math.cos(a) * 0.08, 0.2, Math.sin(a) * 0.08] });
  }
  parts.push({ g: new ConeGeometry(0.05, 0.08, 5), color: '#4f9c3a', pos: [0, 0.31, 0] });
  return merge(parts);
}

export function postGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.05, 0.06, 1.3, 8), color: '#f2f2f2', pos: [0, 0.65, 0] },
    { g: new BoxGeometry(0.6, 0.1, 0.04), color: '#ffffff', pos: [0, 1.25, 0], rot: [0, 0, Math.PI / 4] },
    { g: new BoxGeometry(0.6, 0.1, 0.04), color: '#ffffff', pos: [0, 1.25, 0], rot: [0, 0, -Math.PI / 4] },
    { g: new RoundedBoxGeometry(0.5, 0.2, 0.12, 2, 0.04), color: '#2d2d33', pos: [0, 0.95, 0] },
    { g: new CylinderGeometry(0.16, 0.2, 0.08, 12), color: '#2d2d33', pos: [0, 0.04, 0] },
  ]);
}

/** The barrier arm: pivot at the origin, extends along +x. Striped. */
export function armGeometry(): BufferGeometry {
  const parts: Part[] = [];
  for (let i = 0; i < 6; i++) {
    parts.push({ g: new BoxGeometry(0.5, 0.07, 0.07), color: i % 2 ? '#e8434f' : '#ffffff', pos: [0.25 + i * 0.5, 0, 0] });
  }
  return merge(parts);
}

export function starGeometry(): BufferGeometry {
  return merge([{ g: new OctahedronGeometry(0.11, 0), color: '#ffd84a', scale: [1, 1, 0.5] }]);
}

export function dropletGeometry(): BufferGeometry {
  return merge([{ g: new SphereGeometry(0.06, 8, 6), color: '#bfe9fb' }]);
}

// ---- the hedgehog ------------------------------------------------------------------------

const FACE = '#f6e3c3';
const SPINE = '#8b5a3c';
const SPINE_TIP = '#f3dfc1';
const GOLD_TIP = '#ffcf3d';

/**
 * The spiny shell: cones on the back hemisphere, chestnut with pale tips (or gold). The
 * hedgehog faces -z (up the board). Cone tips are coloured by height in each cone's own
 * frame before it is rotated into place.
 */
export function spinesGeometry(golden: boolean): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const n = 90;
  const sweep = new Vector3(0, 0.25, 1);
  for (let i = 0; i < n; i++) {
    // Fibonacci sphere, keeping the back and top (away from the face at -z, above the belly).
    const y = 1 - (i / (n - 1)) * 1.4;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = i * 2.399963;
    const dir = new Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
    if (dir.z < -0.3 || dir.y < -0.25) continue;
    const g = new ConeGeometry(0.06, 0.2, 5);
    g.translate(0, 0.1, 0);
    const prepped = prep({ g, color: SPINE, tip: [golden ? GOLD_TIP : SPINE_TIP, 0.13] });
    // Spines lie back along the body, the way a calm hedgehog wears them.
    const lean = dir.clone().addScaledVector(sweep, 0.9).normalize();
    const quat = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), lean);
    const mat = new Matrix4().compose(
      new Vector3(dir.x * 0.26, 0.33 + dir.y * 0.24, 0.03 + dir.z * 0.28),
      quat,
      new Vector3(1, 1, 1),
    );
    prepped.applyMatrix4(mat);
    parts.push(prepped);
  }
  const g = mergeGeometries(parts, false)!;
  g.computeBoundingSphere();
  return g;
}

export function bodyGeometry(): BufferGeometry {
  return merge([
    { g: new SphereGeometry(0.3, 18, 14), color: '#9a6a48', pos: [0, 0.34, 0.02], scale: [0.95, 0.85, 1.05] },
    { g: new SphereGeometry(0.2, 16, 12), color: FACE, pos: [0, 0.3, -0.2], scale: [0.95, 0.85, 1.05] },
    { g: new ConeGeometry(0.11, 0.2, 12), color: FACE, pos: [0, 0.27, -0.4], rot: [-Math.PI / 2, 0, 0] },
    { g: new SphereGeometry(0.045, 10, 8), color: '#2b1d16', pos: [0, 0.27, -0.5] },
    { g: new SphereGeometry(0.035, 8, 6), color: '#2b1d16', pos: [0.09, 0.38, -0.33] },
    { g: new SphereGeometry(0.035, 8, 6), color: '#2b1d16', pos: [-0.09, 0.38, -0.33] },
    { g: new SphereGeometry(0.045, 8, 6), color: '#ff9fae', pos: [0.14, 0.28, -0.3], scale: [1, 0.6, 0.5] },
    { g: new SphereGeometry(0.045, 8, 6), color: '#ff9fae', pos: [-0.14, 0.28, -0.3], scale: [1, 0.6, 0.5] },
    { g: new SphereGeometry(0.05, 8, 6), color: '#e9cfa8', pos: [0.13, 0.42, -0.18] },
    { g: new SphereGeometry(0.05, 8, 6), color: '#e9cfa8', pos: [-0.13, 0.42, -0.18] },
    { g: new SphereGeometry(0.06, 8, 6), color: '#d9b892', pos: [0.15, 0.06, -0.14] },
    { g: new SphereGeometry(0.06, 8, 6), color: '#d9b892', pos: [-0.15, 0.06, -0.14] },
    { g: new SphereGeometry(0.06, 8, 6), color: '#d9b892', pos: [0.15, 0.06, 0.16] },
    { g: new SphereGeometry(0.06, 8, 6), color: '#d9b892', pos: [-0.15, 0.06, 0.16] },
  ]);
}

/** Curled: a round prickly ball, no face showing. */
export function ballGeometry(): BufferGeometry {
  return merge([{ g: new SphereGeometry(0.3, 18, 14), color: '#9a6a48', pos: [0, 0.32, 0] }]);
}

/** §A looks, indexed like LOOK_ROWS: scarf, acorn cap, backpack, flower crown, explorer hat. */
export function lookGeometry(i: number): BufferGeometry | null {
  switch (i) {
    case 0:
      return merge([
        { g: new TorusGeometry(0.2, 0.055, 8, 20), color: '#e5383b', pos: [0, 0.27, -0.14], rot: [Math.PI / 2 - 0.3, 0, 0] },
        { g: new RoundedBoxGeometry(0.1, 0.24, 0.05, 2, 0.02), color: '#e5383b', pos: [0.14, 0.16, -0.24], rot: [0.2, 0, 0.3] },
      ]);
    case 1:
      return merge([
        { g: new SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: '#8a5a2b', pos: [0, 0.5, -0.2] },
        { g: new CylinderGeometry(0.18, 0.18, 0.04, 14), color: '#6e4420', pos: [0, 0.5, -0.2] },
        { g: new CylinderGeometry(0.02, 0.02, 0.08, 6), color: '#5a3a1a', pos: [0, 0.69, -0.2] },
      ]);
    case 2:
      return merge([
        { g: new RoundedBoxGeometry(0.3, 0.3, 0.16, 3, 0.06), color: '#3f88c5', pos: [0, 0.5, 0.28] },
        { g: new RoundedBoxGeometry(0.22, 0.12, 0.06, 2, 0.03), color: '#2e6a9e', pos: [0, 0.44, 0.37] },
      ]);
    case 3: {
      const parts: Part[] = [];
      const cols = ['#ff7aa8', '#ffffff', '#ffd84a'];
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        parts.push({ g: new SphereGeometry(0.05, 8, 6), color: cols[k % 3]!, pos: [Math.cos(a) * 0.16, 0.5, -0.12 + Math.sin(a) * 0.16] });
      }
      return merge(parts);
    }
    case 4:
      return merge([
        { g: new CylinderGeometry(0.3, 0.3, 0.03, 20), color: '#c9a66b', pos: [0, 0.52, -0.12] },
        { g: new SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), color: '#d8b77d', pos: [0, 0.52, -0.12] },
        { g: new CylinderGeometry(0.172, 0.172, 0.05, 16), color: '#6b4a2a', pos: [0, 0.56, -0.12] },
      ]);
    default:
      return null;
  }
}

/** The pennant at your best row (§5). */
export function pennantGeometry(): BufferGeometry {
  return merge([
    { g: new CylinderGeometry(0.035, 0.04, 1.4, 8), color: '#f4ead2', pos: [0, 0.7, 0] },
    { g: new SphereGeometry(0.06, 8, 6), color: '#ffd84a', pos: [0, 1.42, 0] },
    { g: new ConeGeometry(0.22, 0.6, 3), color: '#ff4081', pos: [0.3, 1.18, 0], rot: [0, 0, -Math.PI / 2], scale: [1, 1, 0.2] },
  ]);
}
